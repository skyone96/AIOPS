"""确定性工具路由器 - 按任务关键词裁剪单 Agent 工具集

设计动机（针对内网小模型 Qwen/DeepSeek 蒸馏版）：
    把 30+ 个工具全量绑定给小模型，是幻觉调用/选错工具/死循环的主要来源。
    这里用零成本的关键词规则，把工具集裁剪到与任务相关的 1~3 组（约 3~10 个），
    小模型的函数调用准确率会显著提升。

规则：
    1. 每个工具按名称归入一个"工具组"，每组绑定一批触发关键词；
    2. 用户消息命中哪些组，就只挂载哪些组的工具（含组间联动，如告警→SSH+CMDB）；
    3. 无法归类的工具（如用户自定义技能）永远保留；
    4. 一个组都没命中时，回退为全量工具（保持原有行为，宁可多不可漏）。
"""
from __future__ import annotations
from typing import Dict, List, Set, Tuple
from langchain_core.tools import BaseTool

# ── 工具组定义：组名 → (工具名集合, 触发关键词) ────────────────────────────────
# 关键词全部小写；中文直接子串匹配，英文按小写子串匹配。
TOOL_GROUPS: Dict[str, Tuple[Set[str], List[str]]] = {
    "email": (
        {"read_emails", "analyze_email", "send_email_reply",
         "richmail_login", "richmail_list_inbox", "richmail_read_mail",
         "richmail_delete_mail"},
        ["邮件", "邮箱", "收件", "发件", "回复", "mail", "email", "richmail"],
    ),
    "ticket": (
        {"get_tickets", "update_ticket", "submit_change_request"},
        ["工单", "变更", "ticket", "jira", "审批单"],
    ),
    "ops_order": (
        {"ops_order_search_pending", "ops_order_execute"},
        ["开网", "防火墙", "acl", "nasp", "网络策略", "开通网络"],
    ),
    "duty_roster": (
        {"get_duty_roster"},
        ["值班", "排班", "谁在班", "724", "ecc"],
    ),
    "alert": (
        {"get_alerts", "get_alert_detail", "acknowledge_alert"},
        ["告警", "报警", "alert", "故障", "宕机", "挂了", "down",
         "不可用", "无法访问", "崩溃", "crash"],
    ),
    "ssh": (
        {"ssh_exec", "check_system_resources", "check_service_status",
         "get_recent_logs", "ping_host"},
        ["ssh", "登录", "服务器", "主机", "排查", "诊断", "日志",
         "cpu", "内存", "磁盘", "进程", "端口", "ping", "服务状态"],
    ),
    "cmdb": (
        {"cmdb_query_device", "cmdb_get_topology", "cmdb_search_by_ip",
         "cmdb_get_business_impact"},
        ["cmdb", "链路", "拓扑", "影响范围", "上下游", "依赖", "资产"],
    ),
    "report": (
        {"generate_ops_report", "generate_duty_report", "generate_wps_excel"},
        ["报告", "报表", "统计", "excel", "周报", "日报", "月报", "汇总表"],
    ),
}

# 组间联动：命中左侧组时，追加右侧组（典型运维动线，如告警处理必然要登机排查）。
GROUP_IMPLIES: Dict[str, List[str]] = {
    "alert": ["ssh", "cmdb"],
    "ops_order": ["duty_roster"],  # 开网工单受理时常需带出值班人
}


def select_tools_for_task(message: str, tools: List[BaseTool]) -> Tuple[List[BaseTool], str]:
    """根据用户消息裁剪工具列表。

    Returns:
        (裁剪后的工具列表, 决策说明)。未命中任何组时原样返回全量工具。
    """
    msg = message.lower()

    matched: Set[str] = set()
    for group, (_names, keywords) in TOOL_GROUPS.items():
        if any(kw in msg for kw in keywords):
            matched.add(group)

    if not matched:
        return tools, "未命中任何工具组关键词，保留全量工具"

    # 组间联动扩展
    for group in list(matched):
        for implied in GROUP_IMPLIES.get(group, []):
            matched.add(implied)

    allowed_names: Set[str] = set()
    for group in matched:
        allowed_names |= TOOL_GROUPS[group][0]

    all_known_names: Set[str] = set()
    for names, _kw in TOOL_GROUPS.values():
        all_known_names |= names

    selected: List[BaseTool] = []
    for t in tools:
        # 已归类工具按命中组过滤；未归类工具（用户自定义技能等）一律保留
        if t.name in all_known_names:
            if t.name in allowed_names:
                selected.append(t)
        else:
            selected.append(t)

    if not selected:
        return tools, "裁剪后工具为空，回退全量工具"

    reason = (f"命中工具组 {sorted(matched)}，"
              f"工具数 {len(tools)} → {len(selected)}")
    return selected, reason
