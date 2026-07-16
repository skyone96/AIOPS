"""运维模式右侧面板 API —— 值班排班、服务请求、开网工单、用户认证、当日变更"""
from __future__ import annotations
import re, uuid, json, logging
from datetime import datetime, date, timedelta
from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, HTTPException, Header
from pydantic import BaseModel

logger = logging.getLogger(__name__)

# ── 外部 API 配置 ──────────────────────────────────────────────────────────────
# 值班排班/当日变更 API 的地址与 Token 不再内置默认值，
# 必须在「系统设置 → 值班配置」中填写（持久化于 DutyApiConfig）。

def _duty_api() -> Tuple[str, str]:
    """取值班 API 地址/Token（来自系统设置）。未配置时抛 400 提示用户先配置。"""
    from ..core.config import get_config
    c = get_config().duty_api
    if not c.duty_api_url:
        raise HTTPException(status_code=400, detail="未配置值班排班 API，请在 系统设置 → 值班配置 中填写 API 地址和 Token")
    return (c.duty_api_url, c.duty_api_token)


def _change_api() -> Tuple[str, str]:
    """取当日变更 API 地址/Token（来自系统设置）。未配置时抛 400 提示用户先配置。"""
    from ..core.config import get_config
    c = get_config().duty_api
    if not c.change_api_url:
        raise HTTPException(status_code=400, detail="未配置当日变更 API，请在 系统设置 → 值班配置 中填写 API 地址和 Token")
    return (c.change_api_url, c.change_api_token)


def _norm_date(s: Any) -> str:
    """把 WorkStartDateWithOffset 等归一为 YYYY-MM-DD（兼容 'T'/空格分隔、时区偏移）。"""
    s = str(s or "").strip()
    if not s:
        return ""
    token = re.split(r"[ T]", s)[0]   # 取日期部分
    return token[:10]


router = APIRouter()

# ── 简易用户认证（内存 Session） ─────────────────────────────────────────────
_sessions: Dict[str, Dict[str, Any]] = {}  # token → user_info

# Mock 用户库（后期替换为 LDAP/AD 认证）
_MOCK_USERS = {
    "admin": {"password": "admin123", "display_name": "管理员", "role": "admin"},
    "wangyun": {"password": "wy2026", "display_name": "王云", "role": "engineer"},
    "zhangsan": {"password": "zs2026", "display_name": "张三", "role": "engineer"},
    "ops": {"password": "ops123", "display_name": "运维值班员", "role": "duty_officer"},
}


class LoginRequest(BaseModel):
    username: str
    password: str


def _get_current_user(authorization: Optional[str]) -> Optional[Dict[str, Any]]:
    """从 Authorization header 提取用户信息"""
    if not authorization:
        return None
    token = authorization.replace("Bearer ", "")
    return _sessions.get(token)


@router.post("/api/auth/login")
async def login(req: LoginRequest):
    user = _MOCK_USERS.get(req.username)
    if not user or user["password"] != req.password:
        raise HTTPException(status_code=401, detail="用户名或密码错误")
    token = str(uuid.uuid4())
    user_info = {
        "username": req.username,
        "displayName": user["display_name"],
        "role": user["role"],
    }
    _sessions[token] = user_info
    return {"status": "ok", "token": token, "user": user_info}


@router.post("/api/auth/logout")
async def logout(authorization: Optional[str] = Header(None)):
    if authorization:
        token = authorization.replace("Bearer ", "")
        _sessions.pop(token, None)
    return {"status": "ok"}


@router.get("/api/auth/me")
async def get_current_user(authorization: Optional[str] = Header(None)):
    user = _get_current_user(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="未登录或登录已过期")
    return {"status": "ok", "user": user}


# ── 值班排班 API ──────────────────────────────────────────────────────────────

def _generate_mock_duty_schedule(username: str) -> List[Dict[str, Any]]:
    """
    生成 Mock 值班排班数据。
    后期对接外部排班系统时，替换此函数为实际 API 调用。
    接口预留：
      - GET {排班系统URL}/api/schedules?user={username}&from={date}&to={date}
    """
    today = datetime.now().date()
    schedule = []
    # 生成未来 14 天的排班
    for i in range(14):
        day = today + timedelta(days=i)
        # 模拟隔天值班
        if (day.toordinal() + hash(username)) % 3 == 0:
            schedule.append({
                "id": f"duty_{day.isoformat()}_{username}",
                "date": day.isoformat(),
                "startTime": "09:00",
                "endTime": "18:00",
                "type": "primary",
                "notes": "日常运维值班",
            })
        elif (day.toordinal() + hash(username)) % 5 == 0:
            schedule.append({
                "id": f"duty_{day.isoformat()}_{username}_backup",
                "date": day.isoformat(),
                "startTime": "18:00",
                "endTime": "09:00",
                "type": "backup",
                "notes": "夜间备班",
            })
    return schedule


async def sync_duty_schedule_to_db():
    """从远端 API 拉取排班数据并同步到本地 SQLite"""
    import requests as _req
    today = date.today()
    start_date = today - timedelta(days=1)
    end_date = today + timedelta(days=30)

    duty_url, duty_token = _duty_api()
    logger.info(f"Syncing duty schedule from remote API for range {start_date} to {end_date}...")
    resp = _req.get(
        url=duty_url,
        headers={"token": duty_token},
        params={"startDate": str(start_date), "endDate": str(end_date), "size": 200},
        timeout=8,
    )
    resp.raise_for_status()
    records = resp.json().get("data", {}).get("records", [])

    records_by_date: Dict[str, List[str]] = {}
    for rec in records:
        worker_name = rec.get("UserName", "")
        date_part = _norm_date(rec.get("WorkStartDateWithOffset", ""))
        if worker_name and date_part:
            records_by_date.setdefault(date_part, []).append(worker_name)

    from ..core.database import get_db_connection
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        for date_str, workers in records_by_date.items():
            # 删除该日期的所有现有记录
            cursor.execute("DELETE FROM eccworker WHERE workdate = ?", (date_str,))
            # 创建新记录
            for worker_name in workers:
                cursor.execute("INSERT INTO eccworker (eccworker, workdate) VALUES (?, ?)", (worker_name, date_str))
        conn.commit()
        logger.info(f"Successfully synced schedules to SQLite. Dates count: {len(records_by_date)}.")
    except Exception as e:
        logger.error(f"Failed to save synced schedule to SQLite: {e}")
        raise e
    finally:
        conn.close()


@router.get("/api/ops/duty-schedule")
async def get_duty_schedule(authorization: Optional[str] = Header(None)):
    user = _get_current_user(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="请先登录")

    try:
        from ..core.database import get_db_connection
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT workdate, eccworker FROM eccworker")
        rows = cursor.fetchall()

        # 如果数据库没有记录，自动调用远端同步
        if not rows:
            conn.close()
            try:
                await sync_duty_schedule_to_db()
                conn = get_db_connection()
                cursor = conn.cursor()
                cursor.execute("SELECT workdate, eccworker FROM eccworker")
                rows = cursor.fetchall()
            except Exception as sync_err:
                logger.warning(f"Auto sync failed: {sync_err}. Falling back to mock schedule.")
                schedule = _generate_mock_duty_schedule(user["username"])
                return {"status": "ok", "schedule": schedule, "warning": f"自动同步排班失败：{str(sync_err)}"}

        records_by_date: Dict[str, List[str]] = {}
        for workdate, worker in rows:
            records_by_date.setdefault(workdate, []).append(worker)
        conn.close()

        schedule = []
        for date_str, workers in records_by_date.items():
            schedule.append({
                "id": f"duty_{date_str}",
                "date": date_str,
                "startTime": "09:00",
                "endTime": "18:00",
                "type": "primary",
                "notes": "、".join(workers),
                "workers": workers,
            })
        return {"status": "ok", "schedule": schedule}

    except Exception as e:
        logger.error(f"Error querying SQLite duty-schedule: {e}", exc_info=True)
        # 降级到 Mock 数据
        schedule = _generate_mock_duty_schedule(user["username"])
        return {"status": "ok", "schedule": schedule, "warning": f"查询本地值班失败，使用演示数据：{str(e)}"}


# ── 兼容老项目值班与变更 API ──────────────────────────────────────────────────

@router.get("/load_eccworker/{check_key}")
@router.get("/load_eccworker")
@router.get("/api/ops/load-eccworker")
async def load_eccworker_endpoint(check_key: Optional[str] = None):
    """手动触发拉取远端排班数据同步到本地 SQLite"""
    try:
        await sync_duty_schedule_to_db()
        return {"result": "更新完成", "status": "ok"}
    except Exception as e:
        return {"result": f"更新失败: {str(e)}", "status": "fail"}


@router.get("/get_schedule")
@router.get("/api/ops/get-schedule")
async def get_schedule_old_api():
    """获取所有值班信息 (格式兼容原 FullCalendar)"""
    try:
        from ..core.database import get_db_connection
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT eccworker, workdate FROM eccworker")
        rows = cursor.fetchall()
        conn.close()

        # 数据库为空则自动拉取
        if not rows:
            try:
                await sync_duty_schedule_to_db()
                conn = get_db_connection()
                cursor = conn.cursor()
                cursor.execute("SELECT eccworker, workdate FROM eccworker")
                rows = cursor.fetchall()
                conn.close()
            except Exception:
                pass

        result = [{"eccworker": r[0], "workdate": r[1]} for r in rows]
        return {"result": result}
    except Exception as e:
        logger.error(f"Failed to get_schedule: {e}")
        return {"result": "fail", "detail": str(e)}


@router.get("/get_brinfo/")
@router.get("/get_brinfo")
@router.get("/api/ops/get-brinfo")
async def get_brinfo_old_api():
    """获取今天的值班简报信息 (今日值班人、当日变更数、巡检简报)"""
    try:
        from ..core.database import get_db_connection
        today_str = date.today().isoformat()
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT eccworker FROM eccworker WHERE workdate = ?", (today_str,))
        rows = cursor.fetchall()
        conn.close()

        workers = [r[0] for r in rows]
        ecc_list = "、".join(workers) if workers else "暂无"

        # 获取当日变更数
        changes_count = 0
        try:
            changes_res = await get_daily_changes()
            changes_count = changes_res.get("total", 0)
        except Exception:
            changes_count = len(_mock_daily_changes())

        xj_brief = f"系统运行状态良好，今日值班人员：{ecc_list}。今日待实施变更数：{changes_count}。"

        return {
            "result": {
                "ecc_list": ecc_list,
                "alter_counts": changes_count,
                "xj_brief": xj_brief
            }
        }
    except Exception as e:
        logger.error(f"Failed to get_brinfo: {e}")
        return {
            "result": {
                "ecc_list": "获取失败",
                "alter_counts": 0,
                "xj_brief": f"获取摘要失败: {str(e)}"
            }
        }


@router.get("/get_alters/")
@router.get("/get_alters")
@router.get("/api/ops/get-alters")
async def get_alters_old_api():
    """获取当日及近期变更列表 (格式兼容原 DataTable)"""
    try:
        res = await get_daily_changes()
        changes = res.get("changes", [])

        result = []
        for chg in changes:
            result.append({
                "TicketID": chg.get("ticketId", ""),
                "Description": chg.get("description", ""),
                "StatusDescription": chg.get("statusDescription", ""),
                "Last_Name": chg.get("lastName", ""),
                "ChangeType": chg.get("changeType", ""),
                "Schedule_Start_Date": chg.get("scheduleStartDate", ""),
                "Schedule_End_Date": chg.get("scheduleEndDate", ""),
                "RequestType": chg.get("requestType", "")
            })
        return {"result": result}
    except Exception as e:
        logger.error(f"Failed to get_alters: {e}")
        return {"result": "fail", "detail": str(e)}


# ── 服务请求 API ──────────────────────────────────────────────────────────────

def _generate_mock_service_requests(username: str) -> List[Dict[str, Any]]:
    """
    生成 Mock 服务请求数据。
    后期对接服务请求平台时，替换此函数为实际 API 调用。
    接口预留：
      - GET {服务请求平台URL}/api/requests?assignee={username}&status=pending
    """
    return [
        {
            "id": "SR-20260418-001",
            "title": "申请开通 10.20.30.0/24 段 VLAN 端口",
            "type": "port_allocation",
            "status": "pending",
            "priority": "high",
            "requester": "李明 (研发部)",
            "description": "新增研发测试环境，需要在核心交换机上分配 VLAN 100 的接入端口，共 24 个端口。",
            "createdAt": int((datetime.now() - timedelta(hours=3)).timestamp() * 1000),
            "details": {
                "vlan": 100,
                "switchName": "Core-SW-01",
                "portRange": "Gi0/1-24",
                "ipSegment": "10.20.30.0/24",
            },
        },
        {
            "id": "SR-20260418-002",
            "title": "IDC B2 机房到 A3 机房专线连接",
            "type": "line_connection",
            "status": "processing",
            "priority": "medium",
            "requester": "王华 (基础架构部)",
            "description": "业务扩展需要在 B2 与 A3 机房之间新增一条 10G 专线，用于数据库同步复制。",
            "createdAt": int((datetime.now() - timedelta(days=1)).timestamp() * 1000),
            "details": {
                "bandwidth": "10Gbps",
                "sourceRoom": "IDC-B2",
                "targetRoom": "IDC-A3",
                "purpose": "数据库同步复制",
            },
        },
        {
            "id": "SR-20260417-003",
            "title": "生产环境负载均衡 VIP 变更",
            "type": "resource_change",
            "status": "pending",
            "priority": "high",
            "requester": "赵刚 (应用运维组)",
            "description": "将 prod-web 集群的 VIP 从 10.10.1.100 变更为 10.10.2.100，配合网络割接。",
            "createdAt": int((datetime.now() - timedelta(days=2)).timestamp() * 1000),
            "details": {
                "oldVip": "10.10.1.100",
                "newVip": "10.10.2.100",
                "cluster": "prod-web",
            },
        },
    ]


@router.get("/api/ops/service-requests")
async def get_service_requests(authorization: Optional[str] = Header(None)):
    user = _get_current_user(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="请先登录")
    requests = _generate_mock_service_requests(user["username"])
    return {"status": "ok", "requests": requests}


# ── 开网工单 API ──────────────────────────────────────────────────────────────

def _generate_mock_network_tickets(username: str) -> List[Dict[str, Any]]:
    """
    生成 Mock 开网工单数据（五元组格式）。
    后期对接开网工单平台时，替换此函数为实际 API 调用。
    接口预留：
      - GET {开网平台URL}/api/firewall-tickets?assignee={username}&status=pending
    对接 SSH 后，可读取防火墙当前策略，自动生成开网脚本。
    """
    return [
        {
            "id": "FW-20260418-001",
            "title": "研发访问测试数据库开网",
            "status": "pending",
            "priority": "high",
            "sourceIp": "10.20.30.0/24",
            "destIp": "172.16.5.10",
            "sourcePort": "ANY",
            "destPort": "3306",
            "protocol": "TCP",
            "firewallDevice": "FW-Core-01 (Palo Alto)",
            "requester": "李明 (研发部)",
            "createdAt": int((datetime.now() - timedelta(hours=2)).timestamp() * 1000),
            "notes": "研发测试环境到测试 MySQL 数据库的访问权限",
        },
        {
            "id": "FW-20260418-002",
            "title": "监控系统 SNMP 采集开网",
            "status": "approved",
            "priority": "medium",
            "sourceIp": "10.10.1.50",
            "destIp": "10.0.0.0/8",
            "sourcePort": "ANY",
            "destPort": "161",
            "protocol": "UDP",
            "firewallDevice": "FW-Edge-02 (Fortinet)",
            "requester": "运维监控组",
            "createdAt": int((datetime.now() - timedelta(hours=5)).timestamp() * 1000),
            "notes": "Zabbix 服务器需要通过 SNMP 协议采集全网设备信息",
        },
        {
            "id": "FW-20260417-003",
            "title": "外部合作伙伴 VPN 互通",
            "status": "pending",
            "priority": "high",
            "sourceIp": "192.168.100.0/24",
            "destIp": "10.30.1.0/24",
            "sourcePort": "ANY",
            "destPort": "443,8443",
            "protocol": "TCP",
            "firewallDevice": "FW-DMZ-01 (Palo Alto)",
            "requester": "张三 (安全部)",
            "createdAt": int((datetime.now() - timedelta(days=1)).timestamp() * 1000),
            "notes": "合作伙伴通过 IPSec VPN 接入后访问内部 API 网关",
        },
        {
            "id": "FW-20260416-004",
            "title": "容器平台节点间通信",
            "status": "approved",
            "priority": "medium",
            "sourceIp": "10.50.0.0/16",
            "destIp": "10.50.0.0/16",
            "sourcePort": "ANY",
            "destPort": "6443,10250,2379-2380",
            "protocol": "TCP",
            "firewallDevice": "FW-Core-01 (Palo Alto)",
            "requester": "王华 (容器平台组)",
            "createdAt": int((datetime.now() - timedelta(days=2)).timestamp() * 1000),
            "notes": "K8s 集群 Master 与 Worker 节点间的 API Server、Kubelet、ETCD 通信",
        },
    ]


@router.get("/api/ops/network-tickets")
async def get_network_tickets(authorization: Optional[str] = Header(None)):
    user = _get_current_user(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="请先登录")
    tickets = _generate_mock_network_tickets(user["username"])
    return {"status": "ok", "tickets": tickets}


# ── 当日变更 API ──────────────────────────────────────────────────────────────

def _mock_daily_changes() -> List[Dict[str, Any]]:
    """Mock 当日变更数据，真实 API 不可达时降级使用"""
    today = date.today().isoformat()
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    return [
        {
            "ticketId": "CHG-20260424-001",
            "description": "生产数据库主备切换演练",
            "statusDescription": "实施中",
            "lastName": "张三",
            "changeType": "Standard",
            "scheduleStartDate": today,
            "scheduleEndDate": today,
            "requestType": "数据库变更",
        },
        {
            "ticketId": "CHG-20260424-002",
            "description": "核心路由器软件升级至 v15.8",
            "statusDescription": "待实施",
            "lastName": "李四",
            "changeType": "Emergency",
            "scheduleStartDate": today,
            "scheduleEndDate": tomorrow,
            "requestType": "网络变更",
        },
    ]


@router.get("/api/ops/daily-changes")
async def get_daily_changes():
    """
    获取当日（及近期）变更单列表。
    优先从真实变更平台获取，失败时降级到 Mock 数据。
    """
    try:
        import requests as _req
        today = date.today()
        start_time = today - timedelta(days=7)
        end_time = today + timedelta(days=7)

        change_url, change_token = _change_api()
        resp = _req.get(
            url=change_url,
            headers={"token": change_token},
            params={"startTime": str(start_time), "endTime": str(end_time), "size": 100},
            timeout=8,
        )
        resp.raise_for_status()
        records = resp.json().get("data", {}).get("records", [])

        today_str = str(today)
        changes = []
        for rec in records:
            scheduled_start = str(rec.get("Scheduled_Start_Date", ""))
            # 只返回今日及未来的变更
            if scheduled_start >= today_str:
                changes.append({
                    "ticketId": rec.get("TicketID", ""),
                    "description": rec.get("Description", ""),
                    "statusDescription": rec.get("StatusDescription") or "实施中或未关闭",
                    "lastName": rec.get("Last_Name", ""),
                    "changeType": rec.get("ChangeType", ""),
                    "scheduleStartDate": scheduled_start,
                    "scheduleEndDate": str(rec.get("Scheduled_End_Date", "")),
                    "requestType": rec.get("RequestType", ""),
                })

        return {"status": "ok", "changes": changes, "total": len(changes)}

    except Exception as e:
        mock = _mock_daily_changes()
        return {
            "status": "ok",
            "changes": mock,
            "total": len(mock),
            "warning": f"无法获取实际变更数据，使用演示数据：{str(e)}",
        }
