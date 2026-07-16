"""CMDB 查询工具集 - 自研 CMDB 接入层

查询路径说明（当前为 Mock，后续逐步接入真实 CMDB）:
  设备查询:   GET /api/cmdb/devices?ip=<ip>  或  GET /api/cmdb/devices/<device_id>
  链路拓扑:   GET /api/cmdb/topology/<device_id>
  业务影响:   GET /api/cmdb/impact/<device_id>
  爬虫数据:   GET /api/cmdb/crawler/assets?query=<keyword>  (预留，接入后续爬虫数据)
"""
from __future__ import annotations
import json
from typing import Optional
from langchain_core.tools import tool
from ..core.config import get_config


# ── CMDB 客户端封装 ─────────────────────────────────────────────────────────────
class CMDBClient:
    """CMDB REST API 客户端，支持真实接口和 Mock 模式"""

    def __init__(self):
        # 从配置中读取 CMDB 连接信息（后续在 config.py 中添加 CMDBConfig）
        self.base_url = ""       # e.g. "http://cmdb.internal:8080"
        self.api_token = ""      # Bearer Token
        self.use_mock = True     # 当前默认启用 Mock

    def _get(self, path: str, params: dict = None) -> dict:
        """向 CMDB API 发送 GET 请求"""
        if self.use_mock:
            return {}
        try:
            import requests
            headers = {"Authorization": f"Bearer {self.api_token}"} if self.api_token else {}
            resp = requests.get(f"{self.base_url}{path}", headers=headers,
                                params=params, timeout=15)
            resp.raise_for_status()
            return resp.json()
        except Exception as e:
            return {"error": str(e)}


_cmdb_client = CMDBClient()


# ── Mock 数据 ───────────────────────────────────────────────────────────────────
def _mock_device_db() -> dict:
    """Mock CMDB 设备数据库，覆盖常见场景"""
    return {
        "192.168.1.10": {
            "device_id": "DEV-001",
            "hostname": "db-prod-01",
            "ip": "192.168.1.10",
            "type": "server",
            "role": "database",
            "os": "CentOS 7.9",
            "business_unit": "核心交易系统",
            "app_name": "MySQL主库",
            "owner": "数据库团队",
            "owner_contact": "db-team@company.com",
            "location": "IDC-A机房-A区-12U",
            "env": "production",
            "criticality": "critical",
            "tags": ["mysql", "primary", "core-trading"],
            "upstream_devices": [],                       # 无上游（数据库是最底层）
            "downstream_devices": ["192.168.1.20", "192.168.1.21"],  # 下游应用服务器
            "dependent_services": ["交易结算服务", "账户查询服务", "报表服务"],
        },
        "192.168.1.20": {
            "device_id": "DEV-002",
            "hostname": "web-prod-02",
            "ip": "192.168.1.20",
            "type": "server",
            "role": "web",
            "os": "CentOS 7.9",
            "business_unit": "核心交易系统",
            "app_name": "交易Web服务",
            "owner": "应用团队",
            "owner_contact": "app-team@company.com",
            "location": "IDC-A机房-B区-05U",
            "env": "production",
            "criticality": "high",
            "tags": ["nginx", "web", "core-trading"],
            "upstream_devices": ["192.168.1.10"],         # 上游：数据库
            "downstream_devices": ["192.168.1.100"],      # 下游：负载均衡/用户侧
            "dependent_services": ["用户交易门户"],
        },
        "192.168.1.21": {
            "device_id": "DEV-003",
            "hostname": "app-prod-03",
            "ip": "192.168.1.21",
            "type": "server",
            "role": "application",
            "os": "Ubuntu 20.04",
            "business_unit": "核心交易系统",
            "app_name": "交易处理服务",
            "owner": "应用团队",
            "owner_contact": "app-team@company.com",
            "location": "IDC-A机房-B区-06U",
            "env": "production",
            "criticality": "high",
            "tags": ["java", "spring-boot", "core-trading"],
            "upstream_devices": ["192.168.1.10"],
            "downstream_devices": ["192.168.1.100"],
            "dependent_services": ["交易处理服务", "清算服务"],
        },
        "192.168.1.30": {
            "device_id": "DEV-004",
            "hostname": "storage-prod-04",
            "ip": "192.168.1.30",
            "type": "storage",
            "role": "storage",
            "os": "N/A",
            "business_unit": "基础设施",
            "app_name": "分布式存储节点",
            "owner": "基础设施团队",
            "owner_contact": "infra@company.com",
            "location": "IDC-A机房-C区-20U",
            "env": "production",
            "criticality": "critical",
            "tags": ["ceph", "storage", "infra"],
            "upstream_devices": [],
            "downstream_devices": ["192.168.1.10", "192.168.1.21"],
            "dependent_services": ["所有数据存储服务"],
        },
        "192.168.1.100": {
            "device_id": "DEV-005",
            "hostname": "lb-prod-01",
            "ip": "192.168.1.100",
            "type": "network",
            "role": "load_balancer",
            "os": "N/A",
            "business_unit": "基础设施",
            "app_name": "F5负载均衡",
            "owner": "网络团队",
            "owner_contact": "network@company.com",
            "location": "IDC-A机房-A区-01U",
            "env": "production",
            "criticality": "critical",
            "tags": ["f5", "lb", "gateway"],
            "upstream_devices": ["192.168.1.20", "192.168.1.21"],
            "downstream_devices": [],
            "dependent_services": ["所有对外业务"],
        },
    }


def _mock_business_impact(device: dict) -> dict:
    """根据设备信息生成业务影响评估"""
    criticality = device.get("criticality", "medium")
    downstream = device.get("downstream_devices", [])
    services = device.get("dependent_services", [])
    db = _mock_device_db()

    affected_devices = []
    for ip in downstream:
        d = db.get(ip)
        if d:
            affected_devices.append({
                "ip": ip,
                "hostname": d["hostname"],
                "role": d["role"],
                "app_name": d["app_name"],
            })

    impact_level = {
        "critical": "严重（P1）",
        "high": "高（P2）",
        "medium": "中（P3）",
        "low": "低（P4）",
    }.get(criticality, "未知")

    return {
        "impact_level": impact_level,
        "criticality": criticality,
        "affected_services": services,
        "affected_downstream_devices": affected_devices,
        "estimated_users_impacted": "核心业务用户" if criticality == "critical" else "部分用户",
        "recommended_escalation": criticality in ("critical", "high"),
        "escalation_contacts": [device.get("owner_contact", ""), "ops-oncall@company.com"],
        "sla_breach_risk": criticality == "critical",
    }


# ── LangChain Tools ─────────────────────────────────────────────────────────────

@tool
def cmdb_query_device(ip_or_hostname: str) -> str:
    """查询 CMDB 中指定设备的基本信息，包括主机名、业务归属、负责人、所在机房等。
    Args:
        ip_or_hostname: 设备 IP 地址或主机名
    Returns:
        设备基本信息 JSON，包含 device_id, hostname, ip, type, role, business_unit,
        app_name, owner, owner_contact, location, env, criticality, tags
    """
    if not _cmdb_client.use_mock:
        # 真实接口调用路径
        # GET /api/cmdb/devices?ip=<ip>  或  GET /api/cmdb/devices?hostname=<hostname>
        param_key = "ip" if "." in ip_or_hostname else "hostname"
        result = _cmdb_client._get("/api/cmdb/devices", params={param_key: ip_or_hostname})
        return json.dumps(result, ensure_ascii=False)

    # Mock 实现
    db = _mock_device_db()
    # 按 IP 查找
    device = db.get(ip_or_hostname)
    if not device:
        # 按 hostname 查找
        for d in db.values():
            if d["hostname"] == ip_or_hostname:
                device = d
                break
    if device:
        # 返回基本信息（去掉链路相关字段）
        info = {k: v for k, v in device.items()
                if k not in ("upstream_devices", "downstream_devices", "dependent_services")}
        return json.dumps({"found": True, "device": info}, ensure_ascii=False)
    return json.dumps({"found": False, "message": f"CMDB 中未找到设备: {ip_or_hostname}"}, ensure_ascii=False)


@tool
def cmdb_get_topology(ip_or_hostname: str) -> str:
    """获取设备的网络/应用链路拓扑，分析上下游依赖关系。
    用于确认告警设备的上游依赖和下游影响范围。
    Args:
        ip_or_hostname: 设备 IP 地址或主机名
    Returns:
        链路拓扑信息 JSON，包含上游设备列表、下游设备列表、依赖服务列表
    """
    if not _cmdb_client.use_mock:
        # 真实接口调用路径
        # 第一步：查设备 ID    GET /api/cmdb/devices?ip=<ip>
        # 第二步：查链路拓扑   GET /api/cmdb/topology/<device_id>
        device_resp = _cmdb_client._get("/api/cmdb/devices", params={"ip": ip_or_hostname})
        device_id = device_resp.get("device_id", "")
        if not device_id:
            return json.dumps({"error": "设备未找到，无法获取拓扑"}, ensure_ascii=False)
        topo = _cmdb_client._get(f"/api/cmdb/topology/{device_id}")
        return json.dumps(topo, ensure_ascii=False)

    # Mock 实现
    db = _mock_device_db()
    device = db.get(ip_or_hostname)
    if not device:
        for d in db.values():
            if d["hostname"] == ip_or_hostname:
                device = d
                break
    if not device:
        return json.dumps({"error": f"CMDB 中未找到设备: {ip_or_hostname}"}, ensure_ascii=False)

    # 展开上游设备详情
    upstream_detail = []
    for ip in device.get("upstream_devices", []):
        d = db.get(ip)
        if d:
            upstream_detail.append({
                "ip": ip, "hostname": d["hostname"],
                "role": d["role"], "app_name": d["app_name"],
                "criticality": d["criticality"],
            })

    # 展开下游设备详情
    downstream_detail = []
    for ip in device.get("downstream_devices", []):
        d = db.get(ip)
        if d:
            downstream_detail.append({
                "ip": ip, "hostname": d["hostname"],
                "role": d["role"], "app_name": d["app_name"],
                "criticality": d["criticality"],
            })

    return json.dumps({
        "device": {
            "ip": device["ip"],
            "hostname": device["hostname"],
            "role": device["role"],
            "app_name": device["app_name"],
            "criticality": device["criticality"],
        },
        "upstream_count": len(upstream_detail),
        "upstream_devices": upstream_detail,
        "downstream_count": len(downstream_detail),
        "downstream_devices": downstream_detail,
        "dependent_services": device.get("dependent_services", []),
        "topology_note": "上游设备出现故障会影响当前设备；当前设备出现故障会影响下游设备",
    }, ensure_ascii=False)


@tool
def cmdb_search_by_ip(ip: str) -> str:
    """通过 IP 地址在 CMDB 中搜索资产（支持精确匹配和模糊搜索）。
    适用于告警中只有 IP 信息时，快速定位到资产归属信息。
    Args:
        ip: IP 地址（支持精确 IP 或 IP 段前缀，如 192.168.1）
    Returns:
        匹配的资产列表 JSON
    """
    if not _cmdb_client.use_mock:
        # 真实接口调用路径: GET /api/cmdb/search?ip=<ip>
        result = _cmdb_client._get("/api/cmdb/search", params={"ip": ip})
        return json.dumps(result, ensure_ascii=False)

    # Mock 实现
    db = _mock_device_db()
    matched = []
    for k, d in db.items():
        if k == ip or k.startswith(ip):
            matched.append({
                "ip": d["ip"],
                "hostname": d["hostname"],
                "device_id": d["device_id"],
                "role": d["role"],
                "app_name": d["app_name"],
                "business_unit": d["business_unit"],
                "criticality": d["criticality"],
            })
    return json.dumps({"total": len(matched), "assets": matched}, ensure_ascii=False)


@tool
def cmdb_get_business_impact(ip_or_hostname: str) -> str:
    """评估指定设备发生故障时的业务影响范围。
    分析该设备的下游依赖链路，输出影响级别、受影响服务、受影响设备、是否需要上报等信息。
    Args:
        ip_or_hostname: 设备 IP 地址或主机名
    Returns:
        业务影响评估 JSON，包含 impact_level, affected_services,
        affected_downstream_devices, recommended_escalation, sla_breach_risk
    """
    if not _cmdb_client.use_mock:
        # 真实接口调用路径
        # 第一步：查设备 ID    GET /api/cmdb/devices?ip=<ip>
        # 第二步：查业务影响   GET /api/cmdb/impact/<device_id>
        device_resp = _cmdb_client._get("/api/cmdb/devices", params={"ip": ip_or_hostname})
        device_id = device_resp.get("device_id", "")
        if not device_id:
            return json.dumps({"error": "设备未找到"}, ensure_ascii=False)
        impact = _cmdb_client._get(f"/api/cmdb/impact/{device_id}")
        return json.dumps(impact, ensure_ascii=False)

    # Mock 实现
    db = _mock_device_db()
    device = db.get(ip_or_hostname)
    if not device:
        for d in db.values():
            if d["hostname"] == ip_or_hostname:
                device = d
                break
    if not device:
        return json.dumps({"error": f"CMDB 中未找到设备: {ip_or_hostname}"}, ensure_ascii=False)

    impact = _mock_business_impact(device)
    return json.dumps({
        "device": {
            "ip": device["ip"],
            "hostname": device["hostname"],
            "app_name": device["app_name"],
            "business_unit": device["business_unit"],
        },
        "impact_assessment": impact,
    }, ensure_ascii=False)


# ── 工具列表（供注册使用）──────────────────────────────────────────────────────
CMDB_TOOLS = [
    cmdb_query_device,
    cmdb_get_topology,
    cmdb_search_by_ip,
    cmdb_get_business_impact,
]
