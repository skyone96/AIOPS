"""FastAPI 主应用入口"""
from __future__ import annotations
import asyncio, json, uuid
from typing import Any, Dict, List, Optional
from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sse_starlette.sse import EventSourceResponse
from pydantic import BaseModel

from .core.config import (get_config, update_llm_config, update_email_configs,
                           update_ticket_config, update_alert_config, update_skills_config,
                           update_ops_order_config, load_ops_order_config,
                           update_duty_api_config, load_duty_api_config)
from .core.skills import get_dynamic_skill_tools
from .agents.base_agent import run_agent_stream, resolve_approval
from .agents.multi_agent_orchestrator import run_orchestrated_agents
from .tools.email_tools import read_emails, analyze_email, send_email_reply
from .tools.richmail_web_tools import RICHMAIL_WEB_TOOLS
from .tools.ops_ticket_tools import OPS_ORDER_TOOLS
from .tools.duty_tools import DUTY_QUERY_TOOLS
from .tools.ticket_tools import get_tickets, update_ticket, submit_change_request
from .tools.alert_tools import get_alerts, get_alert_detail, acknowledge_alert
from .tools.ssh_tools import ssh_exec, check_system_resources, check_service_status, get_recent_logs, ping_host
from .tools.report_tools import generate_ops_report, generate_duty_report
from .tools.wps_tools import generate_wps_excel
from .tools.cmdb_tools import cmdb_query_device, cmdb_get_topology, cmdb_search_by_ip, cmdb_get_business_impact

app = FastAPI(title="AIOps Agent Backend", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.on_event("startup")
async def startup_event():
    from .core.database import init_db
    init_db()
    load_ops_order_config()  # 从磁盘恢复开网工单配置（含合肥网段）
    load_duty_api_config()   # 从磁盘恢复值班/变更外部 API 配置

# 注册运维面板路由（认证、值班排班、服务请求、开网工单、当日变更）
from .api.ops_panel_api import router as ops_panel_router
app.include_router(ops_panel_router)

# 注册报表生成路由
from .api.report_api import router as report_router
app.include_router(report_router)

# 注册企业微信路由
from .api.wechat import router as wechat_router
app.include_router(wechat_router)

# ── Session / Stream 管理 ──────────────────────────────────────────────────────
_session_queues: Dict[str, asyncio.Queue] = {}
_session_mode: Dict[str, str] = {}

OPS_TOOLS = [read_emails, analyze_email, send_email_reply, get_tickets, update_ticket, submit_change_request, ping_host, generate_ops_report, generate_wps_excel] + RICHMAIL_WEB_TOOLS + OPS_ORDER_TOOLS + DUTY_QUERY_TOOLS
# CMDB 工具集（链路分析专用）
CMDB_TOOLS = [cmdb_query_device, cmdb_get_topology, cmdb_search_by_ip, cmdb_get_business_impact]
# 值班模式工具集（含 CMDB + 值班查询）
DUTY_TOOLS = [get_alerts, get_alert_detail, acknowledge_alert, ssh_exec, check_system_resources, check_service_status, get_recent_logs, ping_host, generate_duty_report, generate_wps_excel] + CMDB_TOOLS + DUTY_QUERY_TOOLS

# ── Health ────────────────────────────────────────────────────────────────────
@app.get("/health")
async def health():
    return {"status": "ok", "version": "1.0.0"}

# ── Settings API ──────────────────────────────────────────────────────────────
@app.post("/api/settings/llm")
async def set_llm(data: Dict[str, Any]):
    update_llm_config(data)
    return {"status": "ok"}

@app.post("/api/settings/llm/test")
async def test_llm():
    from .core.llm import get_llm
    try:
        llm = get_llm()
        resp = await llm.ainvoke("Reply 'ok' in one word.")
        return {"status": "ok", "message": f"连接成功，模型响应：{str(resp.content)[:50]}"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/settings/email")
async def set_email(data: Dict[str, Any]):
    update_email_configs(data.get("configs", []))
    return {"status": "ok"}

@app.post("/api/settings/email/test")
async def test_email(data: Dict[str, Any]):
    import imaplib
    try:
        if data.get("protocol") == "imap_smtp":
            m = imaplib.IMAP4_SSL(data["imapHost"], int(data.get("imapPort", 993)))
            m.login(data["username"], data.get("password", ""))
            m.logout()
            return {"status": "ok"}
        if data.get("protocol") == "richmail_web":
            from .core.config import EmailConfig
            from .tools.richmail_web_tools import RichMailClient
            cfg = EmailConfig(
                protocol="richmail_web",
                username=data.get("username", ""),
                password=data.get("password", ""),
                webmail_url=data.get("webmailUrl") or data.get("webmail_url", ""),
                webmail_verify_ssl=bool(data.get("webmailVerifySsl", False)),
                webmail_extra=data.get("webmailExtra") or data.get("webmail_extra"),
            )
            client = RichMailClient(cfg)
            await asyncio.to_thread(client.login)
            return {"status": "ok", "message": "网页登录成功"}
        return {"status": "ok", "message": "协议类型暂不支持自动测试"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/settings/ticket")
async def set_ticket(data: Dict[str, Any]):
    update_ticket_config(data)
    return {"status": "ok"}

@app.post("/api/settings/ticket/test")
async def test_ticket(data: Dict[str, Any]):
    if data.get("type") == "mock":
        return {"status": "ok", "message": "演示模式，无需测试"}
    try:
        import requests
        resp = requests.get(f"{data.get('baseUrl', '')}/rest/api/2/myself",
                            auth=(data.get("username",""), data.get("apiToken","")), timeout=10)
        if resp.status_code == 200:
            return {"status": "ok"}
        raise HTTPException(status_code=400, detail=f"HTTP {resp.status_code}")
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/settings/ops-order")
async def set_ops_order(data: Dict[str, Any]):
    update_ops_order_config(data)
    return {"status": "ok"}

@app.post("/api/settings/ops-order/test")
async def test_ops_order(data: Dict[str, Any]):
    """明文登录探活：能否拿到 JWT token。"""
    try:
        import requests
        resp = requests.post(
            f"{data.get('baseUrl') or data.get('base_url','')}/api/InterfaceTool/user_manager/auth/obtain_jwt_token/",
            data={"username": data.get("username", ""), "password": data.get("password", "")},
            verify=bool(data.get("verifySsl", False)), timeout=15)
        if resp.status_code == 200 and resp.json().get("token"):
            return {"status": "ok", "message": "登录成功，已获取 token"}
        raise HTTPException(status_code=400, detail=f"HTTP {resp.status_code}: {resp.text[:120]}")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/settings/alert")
async def set_alert(data: Dict[str, Any]):
    update_alert_config(data)
    return {"status": "ok"}

@app.post("/api/settings/alert/test")
async def test_alert(data: Dict[str, Any]):
    if data.get("type") == "mock":
        return {"status": "ok", "message": "演示模式"}
    try:
        import requests
        url = data.get("baseUrl", "")
        resp = requests.get(f"{url}/api/v2/status" if "alertmanager" in url else url, timeout=10)
        return {"status": "ok"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/settings/ssh/test")
async def test_ssh(data: Dict[str, Any]):
    import paramiko
    try:
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        client.connect(hostname=data["host"], port=int(data.get("port", 22)),
                       username=data["username"], password=data.get("password"),
                       key_filename=data.get("privateKeyPath"), timeout=10)
        client.close()
        return {"status": "ok"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/settings/ssh")
async def save_ssh(data: Dict[str, Any]):
    from .core.config import get_config, SSHProfile
    profiles = [SSHProfile(**p) for p in data.get("profiles", [])]
    get_config().ssh_profiles = profiles
    return {"status": "ok"}

@app.post("/api/settings/duty")
async def save_duty(data: Dict[str, Any]):
    from .core.config import update_duty_config
    update_duty_config(data)
    return {"status": "ok"}

@app.post("/api/settings/duty-api")
async def save_duty_api(data: Dict[str, Any]):
    """保存值班/变更外部 API 地址与 Token（落盘持久化，覆盖内置默认）。"""
    update_duty_api_config(data)
    return {"status": "ok"}

@app.post("/api/settings/skills")
async def save_skills(data: Dict[str, Any]):
    update_skills_config(data.get("skills", []))
    return {"status": "ok"}

@app.get("/api/settings/wechat")
async def get_wechat():
    from .core.config import get_config
    return get_config().wechat.model_dump()

@app.post("/api/wechat/config")
async def save_wechat(data: Dict[str, Any]):
    from .core.config import update_wechat_config
    update_wechat_config(data)
    return {"status": "ok"}

# ── Chat API ──────────────────────────────────────────────────────────────────
class ChatRequest(BaseModel):
    session_id: str
    message: str
    mode: str

@app.post("/api/chat/message")
async def chat_message(req: ChatRequest):
    """接收用户消息，通过多 Agent 调度器决策并启动 Agent，将结果推入 SSE 队列"""
    q: asyncio.Queue = asyncio.Queue()
    _session_queues[req.session_id] = q
    _session_mode[req.session_id] = req.mode
    base_tools = OPS_TOOLS if req.mode == "ops" else DUTY_TOOLS
    tools = base_tools + get_dynamic_skill_tools()

    async def _run():
        # 使用多 Agent 调度器（内部决策单/多 Agent 策略）
        async for chunk in run_orchestrated_agents(
            session_id=req.session_id,
            user_message=req.message,
            mode=req.mode,
            all_tools=tools,
            context={},
        ):
            await q.put(chunk)
        await q.put(None)  # 结束信号

    asyncio.create_task(_run())
    return {"status": "started", "session_id": req.session_id}

@app.get("/api/chat/stream/{session_id}")
async def chat_stream(session_id: str, request: Request):
    """SSE 端点：推送 Agent 运行事件流"""
    async def event_generator():
        q = _session_queues.get(session_id)
        if not q:
            yield f"data: {json.dumps({'type':'error','data':{'message':'Session not found'}})}\n\n"
            return
        while True:
            if await request.is_disconnected():
                break
            try:
                chunk = await asyncio.wait_for(q.get(), timeout=120.0)
            except asyncio.TimeoutError:
                yield f"data: {json.dumps({'type':'done','data':{}})}\n\n"
                break
            if chunk is None:
                break
            yield chunk
        _session_queues.pop(session_id, None)

    return StreamingResponse(event_generator(), media_type="text/event-stream",
                              headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

@app.post("/api/chat/stop")
async def stop_agent(data: Dict[str, Any]):
    sid = data.get("session_id", "")
    q = _session_queues.get(sid)
    if q:
        await q.put(None)
    return {"status": "stopped"}

# ── Approvals API ─────────────────────────────────────────────────────────────
class ApprovalRequest(BaseModel):
    approval_id: str
    approved: bool
    modified_data: Optional[Dict[str, Any]] = None

@app.post("/api/approvals/resolve")
async def resolve_approval_api(req: ApprovalRequest):
    resolve_approval(req.approval_id, req.approved, req.modified_data)
    return {"status": "ok"}

# ── Ops API ───────────────────────────────────────────────────────────────────
@app.get("/api/ops/emails")
async def api_emails(limit: int = 10, unread_only: bool = True):
    result = read_emails.invoke({"limit": limit, "unread_only": unread_only})
    return json.loads(result)

@app.get("/api/ops/tickets")
async def api_tickets(status: str = "open", limit: int = 10):
    result = get_tickets.invoke({"status": status, "limit": limit})
    return json.loads(result)

# ── Duty API ──────────────────────────────────────────────────────────────────
@app.get("/api/duty/alerts")
async def api_alerts(status: str = "firing", severity: str = "", limit: int = 20):
    result = get_alerts.invoke({"status": status, "severity": severity, "limit": limit})
    return json.loads(result)

@app.post("/api/duty/diagnose")
async def api_diagnose(data: Dict[str, Any]):
    """直接触发告警诊断流程 - 默认启动多 Agent 并行（CMDB链路分析 + 根因分析）"""
    alert_id = data.get("alertId", "")
    session_id = data.get("sessionId", str(uuid.uuid4()))
    alert_detail_str = get_alert_detail.invoke({"alert_id": alert_id})
    try:
        alert_detail = json.loads(alert_detail_str)
    except Exception:
        alert_detail = {}
    message = f"请分析以下告警并给出处理建议：\n{alert_detail_str}"
    q: asyncio.Queue = asyncio.Queue()
    _session_queues[session_id] = q
    tools = DUTY_TOOLS + get_dynamic_skill_tools()
    # 告警诊断强制使用多 Agent 并行模式
    context = {
        "alert_id": alert_id,
        "alert_data": alert_detail,
        "alert_count": 1,
    }
    async def _run():
        async for chunk in run_orchestrated_agents(
            session_id=session_id,
            user_message=message,
            mode="duty",
            all_tools=tools,
            context=context,
        ):
            await q.put(chunk)
        await q.put(None)
    asyncio.create_task(_run())
    return {"status": "started", "session_id": session_id}
