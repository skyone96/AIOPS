"""工单与变更系统工具集"""
from __future__ import annotations
import json, time
from typing import Optional, Dict, Any
from langchain_core.tools import tool
from langchain_core.runnables import RunnableConfig
from ..core.config import get_config


def _mock_tickets(limit: int = 5):
    t = int(time.time())
    return [
        {"id": "T001", "key": "OPS-1234", "title": "生产数据库服务器磁盘空间不足", "description": "/data 分区使用率达到 92%，需要清理或扩容", "status": "open", "priority": "high", "assignee": "ops-team", "reporter": "monitor", "created_at": t - 7200, "updated_at": t - 3600},
        {"id": "T002", "key": "OPS-1235", "title": "Web 服务器 Nginx 配置优化", "description": "需要优化 Nginx worker_processes 和 keepalive 参数以提升性能", "status": "in_progress", "priority": "medium", "assignee": "ops-team", "reporter": "dev-team", "created_at": t - 86400, "updated_at": t - 43200},
        {"id": "T003", "key": "OPS-1236", "title": "防火墙规则变更申请", "description": "需要开放 192.168.10.0/24 到 DMZ 区 443 端口访问", "status": "open", "priority": "medium", "assignee": "ops-team", "reporter": "app-team", "created_at": t - 172800, "updated_at": t - 86400},
    ][:limit]


@tool
def get_tickets(status: str = "open", assignee: str = "", limit: int = 10) -> str:
    """获取工单系统中的工单列表。
    Args:
        status: 工单状态过滤 (open/in_progress/resolved/closed)
        assignee: 处理人过滤（空则获取所有）
        limit: 最多返回数量
    Returns:
        工单列表 JSON
    """
    cfg = get_config().ticket
    if cfg.type == "mock" or not cfg.enabled:
        tickets = _mock_tickets(limit)
        if status:
            tickets = [t for t in tickets if t["status"] == status or status == "open"]
        return json.dumps({"tickets": tickets, "total": len(tickets), "source": "mock"}, ensure_ascii=False)
    # Jira REST API
    if cfg.type == "jira":
        try:
            import requests
            jql = f"assignee = currentUser() AND status in (Open, 'In Progress') ORDER BY priority DESC"
            if assignee:
                jql = f"assignee = '{assignee}' AND status in (Open, 'In Progress')"
            resp = requests.get(
                f"{cfg.base_url}/rest/api/2/search",
                params={"jql": jql, "maxResults": limit},
                auth=(cfg.username or "", cfg.api_token or ""),
                headers={"Content-Type": "application/json"},
                timeout=15,
            )
            data = resp.json()
            tickets = [{"id": i["id"], "key": i["key"], "title": i["fields"]["summary"],
                        "description": (i["fields"].get("description") or "")[:500],
                        "status": i["fields"]["status"]["name"],
                        "priority": i["fields"]["priority"]["name"],
                        "assignee": (i["fields"].get("assignee") or {}).get("displayName", ""),
                        "created_at": int(time.time()), "updated_at": int(time.time())}
                       for i in data.get("issues", [])]
            return json.dumps({"tickets": tickets, "source": "jira"}, ensure_ascii=False)
        except Exception as e:
            return json.dumps({"error": str(e), "tickets": _mock_tickets(limit)}, ensure_ascii=False)
    return json.dumps({"tickets": _mock_tickets(limit), "source": "mock"}, ensure_ascii=False)


@tool
async def update_ticket(ticket_id: str, status: str = "", comment: str = "", resolution: str = "", config: Optional[RunnableConfig] = None) -> str:
    """更新工单状态或添加处理意见。
    Args:
        ticket_id: 工单ID
        status: 新状态 (in_progress/resolved/closed)
        comment: 处理备注
        resolution: 解决方案描述
    Returns:
        更新结果
    """
    from ..agents.base_agent import check_and_request_approval
    approved = await check_and_request_approval("update_ticket", {
        "ticket_id": ticket_id,
        "status": status,
        "comment": comment,
        "resolution": resolution
    }, config)
    if not approved:
        return "[ERROR] 用户拒绝了更新工单的操作"

    cfg = get_config().ticket
    if cfg.type == "mock" or not cfg.enabled:
        return json.dumps({"status": "updated", "ticket_id": ticket_id, "new_status": status or "in_progress", "source": "mock"}, ensure_ascii=False)
    
    def _do_update():
        import requests
        if cfg.type == "jira":
            transition_map = {"in_progress": "21", "resolved": "31", "closed": "41"}
            tid = transition_map.get(status, "21")
            requests.post(f"{cfg.base_url}/rest/api/2/issue/{ticket_id}/transitions",
                          json={"transition": {"id": tid}},
                          auth=(cfg.username or "", cfg.api_token or ""), timeout=15)
            if comment:
                requests.post(f"{cfg.base_url}/rest/api/2/issue/{ticket_id}/comment",
                              json={"body": comment},
                              auth=(cfg.username or "", cfg.api_token or ""), timeout=15)
        return json.dumps({"status": "updated", "ticket_id": ticket_id}, ensure_ascii=False)

    import anyio.to_thread
    try:
        return await anyio.to_thread.run_sync(_do_update)
    except Exception as e:
        return json.dumps({"error": str(e)}, ensure_ascii=False)


@tool
async def submit_change_request(ticket_id: str, change_title: str, change_description: str,
                           change_type: str = "standard", risk_level: str = "low",
                           implementation_plan: str = "", rollback_plan: str = "",
                           scheduled_time: str = "", config: Optional[RunnableConfig] = None) -> str:
    """向变更管理系统提交变更申请，自动填写表单字段（需人工审批后执行）。
    Args:
        ticket_id: 关联工单ID
        change_title: 变更标题
        change_description: 变更详细说明
        change_type: 变更类型 (standard/emergency/normal)
        risk_level: 风险等级 (low/medium/high)
        implementation_plan: 实施方案
        rollback_plan: 回退方案
        scheduled_time: 计划执行时间
    Returns:
        变更申请提交结果
    """
    from ..agents.base_agent import check_and_request_approval
    approved = await check_and_request_approval("submit_change_request", {
        "ticket_id": ticket_id,
        "change_title": change_title,
        "change_description": change_description,
        "change_type": change_type,
        "risk_level": risk_level,
        "implementation_plan": implementation_plan,
        "rollback_plan": rollback_plan,
        "scheduled_time": scheduled_time
    }, config)
    if not approved:
        return "[ERROR] 用户拒绝了提交变更申请的操作"

    cfg = get_config().ticket
    change_data = {
        "ticket_id": ticket_id, "title": change_title, "description": change_description,
        "type": change_type, "risk_level": risk_level,
        "implementation_plan": implementation_plan, "rollback_plan": rollback_plan,
        "scheduled_time": scheduled_time, "submitted_at": int(time.time()),
    }
    if cfg.type == "mock" or not cfg.enabled:
        return json.dumps({"status": "submitted", "change_id": f"CHG-{int(time.time())}", "data": change_data, "source": "mock"}, ensure_ascii=False)

    def _do_submit():
        import requests
        resp = requests.post(f"{cfg.base_url}/api/changes",
                             json=change_data,
                             headers={"Authorization": f"Bearer {cfg.api_token}", **(cfg.custom_headers or {})},
                             timeout=30)
        return json.dumps({"status": "submitted", "change_id": resp.json().get("id", ""), "data": change_data}, ensure_ascii=False)

    import anyio.to_thread
    try:
        return await anyio.to_thread.run_sync(_do_submit)
    except Exception as e:
        return json.dumps({"error": str(e), "data": change_data}, ensure_ascii=False)
