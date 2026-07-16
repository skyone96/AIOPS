"""开网工单（NASP-ACL 防火墙工单）工具集 — 彩讯 InterfaceTool/firewall, REST+JWT

工作流（详见审批计划，源/目的 IP 是否落在合肥网段决定分支）：
  合肥相关：处理组设为「合肥网络」→ 受理 → 工单停在「配置准备」（合肥网络组接手）
  非合肥  ：受理 → 提交配置就绪（生产例行变更 / 立即执行）→「配置准备就绪」

接口事实（来自 HAR 逆向）：
  登录   POST {base}/api/InterfaceTool/user_manager/auth/obtain_jwt_token/  (明文 form) -> {"token"}
  认证头 Authorization: jwt <token>
  列表   GET  {base}/api/InterfaceTool/firewall/ops_order/?page=1&pageSize=N&order_all=all
  受理   POST {base}/api/InterfaceTool/firewall/ops_order/order_acceptance/{order_no}/   body=整个 order 对象
  就绪   POST {base}/api/InterfaceTool/firewall/ops_order/order_config_ready/{order_no}/ body={ops_change_name,ops_change_execute_manner}
"""
from __future__ import annotations
import json, re, ipaddress
from typing import Any, Dict, List, Optional, Tuple
import requests
import urllib3
from langchain_core.tools import tool
from langchain_core.runnables import RunnableConfig
from ..core.config import get_config, OpsOrderConfig

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

_API = "/api/InterfaceTool/firewall/ops_order"
_LOGIN = "/api/InterfaceTool/user_manager/auth/obtain_jwt_token/"


def _err(msg: str) -> str:
    return f"[ERROR] 开网工单: {msg}"


def _parse_networks(cidrs: List[str]) -> List[Any]:
    nets = []
    for c in cidrs or []:
        c = (c or "").strip()
        if not c:
            continue
        try:
            nets.append(ipaddress.ip_network(c, strict=False))
        except ValueError:
            continue
    return nets


def _ip_field_hits(ip_field: str, networks: List[Any]) -> Optional[str]:
    """ip_field 内含换行/逗号/空格分隔的 IP 或 CIDR，任一与 networks 重叠则返回命中的 token。"""
    for token in re.split(r"[\s,;]+", ip_field or ""):
        token = token.strip()
        if not token:
            continue
        try:
            net = ipaddress.ip_network(token, strict=False)
        except ValueError:
            continue
        for hn in networks:
            if net.version == hn.version and net.overlaps(hn):
                return token
    return None


def _order_addresses(order: Dict) -> Tuple[List[str], List[str]]:
    """汇总一张工单所有子项的源/目的地址。"""
    src, dst = [], []
    for it in order.get("ops_order_items") or []:
        for f in ("source_ip", "original_source_ip"):
            if it.get(f):
                src.append(str(it[f]))
        for f in ("dest_ip", "original_dest_ip"):
            if it.get(f):
                dst.append(str(it[f]))
    return src, dst


def _match_hefei(order: Dict, networks: List[Any]) -> Optional[str]:
    """工单源或目的任一地址命中合肥网段 -> 返回命中的地址 token；否则 None。"""
    src, dst = _order_addresses(order)
    for field in src + dst:
        hit = _ip_field_hits(field, networks)
        if hit:
            return hit
    return None


class OpsTicketClient:
    def __init__(self, cfg: OpsOrderConfig):
        if not cfg.base_url:
            raise ValueError("未配置 base_url")
        self.cfg = cfg
        self.base = cfg.base_url.rstrip("/")
        self.networks = _parse_networks(cfg.hefei_cidrs)
        self.token: Optional[str] = None
        self.s = requests.Session()
        self.s.verify = cfg.verify_ssl
        self.s.headers.update({"User-Agent": "AIOPS-OpsOrder/1.0"})

    def _hdr(self) -> Dict[str, str]:
        return {"Authorization": f"jwt {self.token}", "Content-Type": "application/json;charset=UTF-8"}

    def login(self) -> None:
        r = self.s.post(self.base + _LOGIN,
                        data={"username": self.cfg.username, "password": self.cfg.password},
                        timeout=20)
        try:
            tok = r.json().get("token")
        except Exception:
            tok = None
        if not tok:
            raise ValueError(f"登录失败 HTTP {r.status_code}: {r.text[:160]}")
        self.token = tok

    def _ensure(self):
        if not self.token:
            self.login()

    def _get(self, path: str, params: Dict = None) -> requests.Response:
        self._ensure()
        r = self.s.get(self.base + path, params=params, headers=self._hdr(), timeout=25)
        if r.status_code == 401:
            self.login()
            r = self.s.get(self.base + path, params=params, headers=self._hdr(), timeout=25)
        return r

    def _post(self, path: str, body: Any) -> requests.Response:
        self._ensure()
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        r = self.s.post(self.base + path, data=data, headers=self._hdr(), timeout=30)
        if r.status_code == 401:
            self.login()
            r = self.s.post(self.base + path, data=data, headers=self._hdr(), timeout=30)
        return r

    def _list_orders(self, limit: int) -> List[Dict]:
        r = self._get(_API + "/", params={"page": 1, "pageSize": max(limit, 1), "order_all": "all"})
        data = r.json()
        orders = data.get("data") if isinstance(data, dict) else data
        if isinstance(orders, dict):
            orders = orders.get("data") or orders.get("results") or []
        return orders or []

    def _status_text(self, order: Dict) -> str:
        return f"{order.get('ops_order_status') or ''} {order.get('status') or ''}"

    def _is_pending(self, order: Dict) -> bool:
        return self.cfg.pending_status in self._status_text(order)

    def search_pending(self, limit: int = 20) -> List[Dict]:
        out = []
        for o in self._list_orders(limit):
            if not self._is_pending(o):
                continue
            hit = _match_hefei(o, self.networks)
            src, dst = _order_addresses(o)
            is_hefei = hit is not None
            out.append({
                "order_no": o.get("order_no", ""),
                "master_order_no": o.get("master_order_no", ""),
                "status": (o.get("ops_order_status") or o.get("status") or "").strip(),
                "source_ip": src,
                "dest_ip": dst,
                "hefei_match": is_hefei,
                "matched_address": hit,
                "planned_action": (
                    f"受理(处理组={self.cfg.hefei_process_group})→配置准备(停)" if is_hefei
                    else f"受理→提交配置就绪({self.cfg.change_name}/{self.cfg.execute_manner})→配置准备就绪"
                ),
            })
        return out

    def _find_order(self, order_no: str, limit: int = 100) -> Optional[Dict]:
        for o in self._list_orders(limit):
            if o.get("order_no") == order_no:
                return o
        return None

    def accept(self, order: Dict, hefei: bool) -> Dict:
        body = dict(order)
        if hefei:
            body["process_group"] = [self.cfg.hefei_process_group]
        r = self._post(f"{_API}/order_acceptance/{order['order_no']}/", body)
        try:
            j = r.json()
        except Exception:
            j = {"code": r.status_code, "message": r.text[:160]}
        return j

    def config_ready(self, order_no: str) -> Dict:
        r = self._post(f"{_API}/order_config_ready/{order_no}/",
                       {"ops_change_name": self.cfg.change_name,
                        "ops_change_execute_manner": self.cfg.execute_manner})
        try:
            return r.json()
        except Exception:
            return {"code": r.status_code, "message": r.text[:160]}

    def execute(self, order_no: str) -> Dict:
        """按合肥判定确定性执行该单全部动作。"""
        order = self._find_order(order_no)
        if not order:
            return {"error": f"未找到工单 {order_no}（或已不在列表中）"}
        hefei = _match_hefei(order, self.networks) is not None
        steps = []
        acc = self.accept(order, hefei)
        steps.append({"step": "受理", "hefei": hefei,
                      "process_group": self.cfg.hefei_process_group if hefei else "(保持原值)",
                      "code": acc.get("code"), "message": acc.get("message")})
        if acc.get("code") not in (200, "200"):
            return {"order_no": order_no, "hefei": hefei, "steps": steps, "result": "受理失败，已中止"}
        if not hefei:
            cr = self.config_ready(order_no)
            steps.append({"step": "提交配置就绪", "change_name": self.cfg.change_name,
                          "execute_manner": self.cfg.execute_manner,
                          "code": cr.get("code"), "message": cr.get("message")})
        final = "配置准备(合肥网络处理)" if hefei else "配置准备就绪"
        return {"order_no": order_no, "hefei": hefei, "steps": steps, "result": f"完成 → {final}"}


def _get_client() -> Optional[OpsTicketClient]:
    cfg = get_config().ops_order
    if not cfg.enabled or not cfg.base_url:
        return None
    return OpsTicketClient(cfg)


# ── LangChain Tools ───────────────────────────────────────────────────────────
@tool
def ops_order_search_pending(limit: int = 20) -> str:
    """搜索开网工单系统中「待处理」的工单，并对每张工单判定源/目的地址是否与合肥相关、
    给出将要执行的动作（合肥=受理后停，非合肥=受理+提交配置就绪）。只读，不改动工单。
    Args:
        limit: 最多检查的工单数量
    Returns:
        待处理工单列表 JSON（含 order_no、源/目的 IP、hefei_match、planned_action）
    """
    client = _get_client()
    if not client:
        return _err("未启用或未配置开网工单系统（系统设置→开网工单配置）")
    try:
        orders = client.search_pending(limit)
        return json.dumps({"orders": orders, "count": len(orders),
                           "hint": "用 ops_order_execute 逐单处理（需审批）"}, ensure_ascii=False)
    except Exception as e:
        return _err(str(e))


@tool
async def ops_order_execute(order_no: str, config: Optional[RunnableConfig] = None) -> str:
    """处理单张开网工单（高危，需人工审批）。按源/目的地址是否命中合肥网段自动决定动作：
      合肥相关：处理组设为「合肥网络」→ 受理（工单到「配置准备」后停）
      非合肥  ：受理 → 提交配置就绪（生产例行变更/立即执行）→「配置准备就绪」
    Args:
        order_no: 工单号（来自 ops_order_search_pending 的 order_no）
    Returns:
        各步骤执行结果 JSON
    """
    from ..agents.base_agent import check_and_request_approval
    client = _get_client()
    if not client:
        return _err("未启用或未配置开网工单系统（系统设置→开网工单配置）")
    # 预取工单，审批时把判定与计划动作呈现给用户
    try:
        import anyio.to_thread
        order = await anyio.to_thread.run_sync(client._find_order, order_no)
    except Exception as e:
        return _err(str(e))
    if not order:
        return _err(f"未找到工单 {order_no}（或已不在待处理列表）")
    hit = _match_hefei(order, client.networks)
    hefei = hit is not None
    plan = (f"受理(处理组={client.cfg.hefei_process_group}) 后停" if hefei
            else f"受理 → 提交配置就绪({client.cfg.change_name}/{client.cfg.execute_manner})")
    approved = await check_and_request_approval("ops_order_execute", {
        "order_no": order_no,
        "hefei_related": hefei,
        "matched_address": hit,
        "planned_action": plan,
    }, config)
    if not approved:
        return "[ERROR] 用户拒绝了处理该开网工单的操作"
    try:
        import anyio.to_thread
        result = await anyio.to_thread.run_sync(client.execute, order_no)
        return json.dumps(result, ensure_ascii=False)
    except Exception as e:
        return _err(str(e))


OPS_ORDER_TOOLS = [ops_order_search_pending, ops_order_execute]
