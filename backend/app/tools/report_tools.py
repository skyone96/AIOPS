"""报表生成工具 —— 汇总邮件、工单、告警数据生成 Markdown 格式运维报告"""
from __future__ import annotations
import time
from datetime import datetime, timezone
from typing import Optional
from langchain_core.tools import tool

from .email_tools import read_emails
from .ticket_tools import get_tickets
from .alert_tools import get_alerts


def _ts_str(ts: float) -> str:
    """将 Unix 毫秒时间戳转为可读字符串"""
    try:
        return datetime.fromtimestamp(ts / 1000).strftime("%Y-%m-%d %H:%M")
    except Exception:
        return str(ts)


def _now_str() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


# ── 工具定义 ──────────────────────────────────────────────────────────────────

@tool
def generate_ops_report(period: str = "today", include_emails: bool = True,
                        include_tickets: bool = True) -> str:
    """
    生成运维工作报告（Markdown 格式），汇总指定周期内的邮件和工单处理情况。

    Args:
        period: 报告周期，可选 'today'（今日）、'week'（本周）、'all'（全量）
        include_emails: 是否在报告中包含邮件统计
        include_tickets: 是否在报告中包含工单统计

    Returns:
        完整的 Markdown 格式运维报告字符串
    """
    import json
    lines = []
    lines.append(f"# 📋 运维工作报告")
    lines.append(f"\n> **生成时间**：{_now_str()}　**统计周期**：{period}\n")
    lines.append("---\n")

    # ── 邮件汇总 ─────────────────────────────────────────────────────────────
    if include_emails:
        try:
            raw = read_emails.invoke({"limit": 50, "unread_only": False})
            emails = json.loads(raw) if isinstance(raw, str) else raw
            if isinstance(emails, dict):
                emails = emails.get("emails", [])
        except Exception:
            emails = []

        total_email = len(emails)
        unread = [e for e in emails if not e.get("isRead", True)]
        need_action = [e for e in emails if e.get("requiresAction", False)]
        urgent = [e for e in emails if e.get("urgency") in ("high", "critical")]

        lines.append("## 📧 邮件统计\n")
        lines.append(f"| 指标 | 数量 |")
        lines.append(f"|------|------|")
        lines.append(f"| 总邮件数 | {total_email} |")
        lines.append(f"| 未读邮件 | {len(unread)} |")
        lines.append(f"| 需要处理 | {len(need_action)} |")
        lines.append(f"| 紧急邮件 | {len(urgent)} |\n")

        if need_action:
            lines.append("### 待处理邮件清单\n")
            for e in need_action[:10]:
                subject = e.get("subject", "(无主题)")
                sender = e.get("from", "未知发件人")
                urgency = e.get("urgency", "normal")
                icon = "🔴" if urgency in ("high", "critical") else "🟡"
                lines.append(f"- {icon} **{subject}**（来自：{sender}，紧急度：{urgency}）")
            lines.append("")

    # ── 工单汇总 ─────────────────────────────────────────────────────────────
    if include_tickets:
        try:
            raw_open = get_tickets.invoke({"status": "open", "limit": 50})
            raw_closed = get_tickets.invoke({"status": "closed", "limit": 50})
            open_tickets = json.loads(raw_open) if isinstance(raw_open, str) else raw_open
            closed_tickets = json.loads(raw_closed) if isinstance(raw_closed, str) else raw_closed
            if isinstance(open_tickets, dict):
                open_tickets = open_tickets.get("tickets", [])
            if isinstance(closed_tickets, dict):
                closed_tickets = closed_tickets.get("tickets", [])
        except Exception:
            open_tickets, closed_tickets = [], []

        lines.append("## 🎫 工单统计\n")
        lines.append(f"| 状态 | 数量 |")
        lines.append(f"|------|------|")
        lines.append(f"| 进行中（open） | {len(open_tickets)} |")
        lines.append(f"| 已完成（closed） | {len(closed_tickets)} |\n")

        if open_tickets:
            lines.append("### 未完结工单\n")
            for t in open_tickets[:10]:
                tid = t.get("id", "N/A")
                title = t.get("title", "(无标题)")
                priority = t.get("priority", "normal")
                assignee = t.get("assignee", "未分配")
                icon = "🔴" if priority in ("high", "critical") else "🟡"
                lines.append(f"- {icon} `{tid}` **{title}**（负责人：{assignee}，优先级：{priority}）")
            lines.append("")

    # ── 结尾 ─────────────────────────────────────────────────────────────────
    lines.append("---\n")
    lines.append(f"*报告由 AIOps 智能助手自动生成 · {_now_str()}*")

    return "\n".join(lines)


@tool
def generate_duty_report(period: str = "today", include_alerts: bool = True) -> str:
    """
    生成值班巡检报告（Markdown 格式），汇总当前告警状态与处置情况。

    Args:
        period: 报告周期，可选 'today'（今日）、'week'（本周）、'all'（全量）
        include_alerts: 是否在报告中包含告警统计

    Returns:
        完整的 Markdown 格式值班报告字符串
    """
    import json
    lines = []
    lines.append(f"# 🛡️ 值班巡检报告")
    lines.append(f"\n> **生成时间**：{_now_str()}　**统计周期**：{period}\n")
    lines.append("---\n")

    if include_alerts:
        try:
            raw_firing = get_alerts.invoke({"status": "firing", "limit": 100})
            raw_resolved = get_alerts.invoke({"status": "resolved", "limit": 100})
            firing = json.loads(raw_firing) if isinstance(raw_firing, str) else raw_firing
            resolved = json.loads(raw_resolved) if isinstance(raw_resolved, str) else raw_resolved
            if isinstance(firing, dict):
                firing = firing.get("alerts", [])
            if isinstance(resolved, dict):
                resolved = resolved.get("alerts", [])
        except Exception:
            firing, resolved = [], []

        # 按严重程度分组
        severity_map: dict[str, list] = {}
        for a in firing:
            sev = a.get("severity", "unknown")
            severity_map.setdefault(sev, []).append(a)

        lines.append("## 🚨 告警概览\n")
        lines.append(f"| 指标 | 数量 |")
        lines.append(f"|------|------|")
        lines.append(f"| 当前活跃告警 | {len(firing)} |")
        lines.append(f"| 已解决告警 | {len(resolved)} |")
        for sev, lst in sorted(severity_map.items()):
            icon = {"critical": "🔴", "high": "🟠", "warning": "🟡", "info": "🔵"}.get(sev, "⚪")
            lines.append(f"| {icon} {sev} 级别 | {len(lst)} |")
        lines.append("")

        if firing:
            lines.append("### 活跃告警明细\n")
            for a in firing[:15]:
                aid = a.get("id", "N/A")
                name = a.get("name", "(无名称)")
                host = a.get("host", "未知主机")
                sev = a.get("severity", "unknown")
                msg = a.get("message", "")
                icon = {"critical": "🔴", "high": "🟠", "warning": "🟡"}.get(sev, "⚪")
                lines.append(f"- {icon} **{name}** | 主机：`{host}` | 级别：{sev}")
                if msg:
                    lines.append(f"  - 描述：{msg[:100]}")
            lines.append("")

        if resolved:
            lines.append("### 已解决告警（最近10条）\n")
            for a in resolved[:10]:
                name = a.get("name", "(无名称)")
                host = a.get("host", "未知主机")
                lines.append(f"- ✅ **{name}** | 主机：`{host}` | 状态：已解决")
            lines.append("")

    # ── 结尾 ─────────────────────────────────────────────────────────────────
    lines.append("---\n")
    lines.append(f"*报告由 AIOps 值班助手自动生成 · {_now_str()}*")

    return "\n".join(lines)
