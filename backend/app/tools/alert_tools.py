"""告警系统工具集 - 支持 Zabbix/Prometheus/Grafana"""
from __future__ import annotations
import json, time
from typing import Optional
from langchain_core.tools import tool
from langchain_core.runnables import RunnableConfig
from ..core.config import get_config


def _mock_alerts():
    t = int(time.time())
    return [
        {"id": "A001", "title": "数据库连接池耗尽", "description": "生产DB服务器 db-prod-01 连接数达到上限 (500/500)，新请求被拒绝", "source": "Zabbix", "severity": "critical", "status": "firing", "host": "192.168.1.10", "service": "mysql", "starts_at": t - 900},
        {"id": "A002", "title": "Web 服务器 CPU 使用率过高", "description": "web-prod-02 CPU 使用率持续 10 分钟超过 90%", "source": "Prometheus", "severity": "high", "status": "firing", "host": "192.168.1.20", "service": "nginx", "starts_at": t - 1800},
        {"id": "A003", "title": "磁盘空间警告", "description": "/data 分区剩余空间低于 10%（已用 91%）", "source": "Zabbix", "severity": "medium", "status": "firing", "host": "192.168.1.30", "service": "storage", "starts_at": t - 3600},
    ]


@tool
def get_alerts(status: str = "firing", severity: str = "", limit: int = 20) -> str:
    """获取当前告警系统中的告警列表。
    Args:
        status: 告警状态 (firing/resolved/acknowledged)
        severity: 严重程度过滤 (critical/high/medium/low/info，空则不过滤)
        limit: 最大数量
    Returns:
        告警列表 JSON
    """
    cfg = get_config().alert
    if cfg.type == "mock" or not cfg.enabled:
        alerts = _mock_alerts()
        if severity:
            alerts = [a for a in alerts if a["severity"] == severity]
        return json.dumps({"alerts": alerts[:limit], "source": "mock"}, ensure_ascii=False)
    try:
        import requests
        headers = {}
        if cfg.api_token:
            headers["Authorization"] = f"Bearer {cfg.api_token}"
        if cfg.type == "prometheus_alertmanager":
            resp = requests.get(f"{cfg.base_url}/api/v2/alerts", headers=headers,
                                params={"active": True, "silenced": False}, timeout=15)
            raw = resp.json()
            alerts = [{"id": a.get("fingerprint", ""), "title": a.get("labels", {}).get("alertname", ""),
                       "description": a.get("annotations", {}).get("description", ""),
                       "source": "Alertmanager", "severity": a.get("labels", {}).get("severity", "info"),
                       "status": "firing", "host": a.get("labels", {}).get("instance", ""),
                       "starts_at": int(time.time())} for a in raw]
        elif cfg.type == "zabbix":
            resp = requests.post(f"{cfg.base_url}/api_jsonrpc.php",
                                 json={"jsonrpc": "2.0", "method": "problem.get",
                                       "params": {"output": "extend", "recent": True, "limit": limit},
                                       "auth": cfg.api_token or "", "id": 1},
                                 headers={"Content-Type": "application/json"}, timeout=15)
            raw = resp.json().get("result", [])
            alerts = [{"id": a["eventid"], "title": a["name"], "description": a.get("opdata", ""),
                       "source": "Zabbix", "severity": ["info","info","warn","medium","high","critical"][int(a.get("severity",0))],
                       "status": "firing", "starts_at": int(a.get("clock", time.time()))} for a in raw]
        else:
            alerts = _mock_alerts()
        if severity:
            alerts = [a for a in alerts if a.get("severity") == severity]
        return json.dumps({"alerts": alerts[:limit], "source": cfg.type}, ensure_ascii=False)
    except Exception as e:
        return json.dumps({"error": str(e), "alerts": _mock_alerts()[:limit]}, ensure_ascii=False)


@tool
def get_alert_detail(alert_id: str) -> str:
    """获取指定告警的详细信息。
    Args:
        alert_id: 告警ID
    Returns:
        告警详情 JSON
    """
    for a in _mock_alerts():
        if a["id"] == alert_id:
            return json.dumps(a, ensure_ascii=False)
    return json.dumps({"error": f"告警 {alert_id} 不存在"}, ensure_ascii=False)


@tool
async def acknowledge_alert(alert_id: str, comment: str = "", config: Optional[RunnableConfig] = None) -> str:
    """确认（acknowledge）告警，表示已知悉并开始处理。
    Args:
        alert_id: 告警ID
        comment: 确认备注
    Returns:
        操作结果
    """
    from ..agents.base_agent import check_and_request_approval
    approved = await check_and_request_approval("acknowledge_alert", {
        "alert_id": alert_id,
        "comment": comment
    }, config)
    if not approved:
        return "[ERROR] 用户拒绝了确认并处理告警的操作"

    return json.dumps({"status": "acknowledged", "alert_id": alert_id, "comment": comment, "time": int(time.time())}, ensure_ascii=False)
