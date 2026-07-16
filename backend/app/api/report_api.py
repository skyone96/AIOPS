"""报表生成 API —— 前端通过此接口触发报告生成，返回 Markdown 内容"""
from __future__ import annotations
from typing import Optional
from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()


class ReportRequest(BaseModel):
    report_type: str = "ops"          # "ops" | "duty"
    period: str = "today"             # "today" | "week" | "all"
    include_emails: bool = True
    include_tickets: bool = True
    include_alerts: bool = True


@router.post("/api/report/generate")
async def generate_report(req: ReportRequest):
    """
    生成运维/值班报表，返回 Markdown 字符串。
    调用已有的 report_tools 中的 @tool 函数逻辑（直接调用，无需 LangChain Agent）。
    """
    try:
        if req.report_type == "duty":
            report_content = _run_duty_report(req.period, req.include_alerts)
        else:
            report_content = _run_ops_report(req.period, req.include_emails, req.include_tickets)

        return {
            "status": "ok",
            "report": report_content,
            "report_type": req.report_type,
            "period": req.period,
        }
    except Exception as e:
        from fastapi import HTTPException
        raise HTTPException(status_code=500, detail=f"报表生成失败: {str(e)}")


def _run_ops_report(period: str, include_emails: bool, include_tickets: bool) -> str:
    """直接运行运维报表逻辑（复用 report_tools 的实现，但直接调用而不通过工具框架）"""
    import json
    from datetime import datetime

    def now_str():
        return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    lines = []
    lines.append("# 📋 运维工作报告")
    lines.append(f"\n> **生成时间**：{now_str()}　**统计周期**：{period}\n")
    lines.append("---\n")

    # ── 邮件汇总 ─────────────────────────────────────────────────────────────
    if include_emails:
        try:
            from ..tools.email_tools import read_emails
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
        lines.append("| 指标 | 数量 |")
        lines.append("|------|------|")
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
            from ..tools.ticket_tools import get_tickets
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
        lines.append("| 状态 | 数量 |")
        lines.append("|------|------|")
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

    lines.append("---\n")
    lines.append(f"*报告由 AIOps 智能助手自动生成 · {now_str()}*")
    return "\n".join(lines)


def _run_duty_report(period: str, include_alerts: bool) -> str:
    """直接运行值班报表逻辑"""
    import json
    from datetime import datetime

    def now_str():
        return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    lines = []
    lines.append("# 🛡️ 值班巡检报告")
    lines.append(f"\n> **生成时间**：{now_str()}　**统计周期**：{period}\n")
    lines.append("---\n")

    if include_alerts:
        try:
            from ..tools.alert_tools import get_alerts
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

        severity_map: dict = {}
        for a in firing:
            sev = a.get("severity", "unknown")
            severity_map.setdefault(sev, []).append(a)

        lines.append("## 🚨 告警概览\n")
        lines.append("| 指标 | 数量 |")
        lines.append("|------|------|")
        lines.append(f"| 当前活跃告警 | {len(firing)} |")
        lines.append(f"| 已解决告警 | {len(resolved)} |")
        for sev, lst in sorted(severity_map.items()):
            icon = {"critical": "🔴", "high": "🟠", "warning": "🟡", "info": "🔵"}.get(sev, "⚪")
            lines.append(f"| {icon} {sev} 级别 | {len(lst)} |")
        lines.append("")

        if firing:
            lines.append("### 活跃告警明细\n")
            for a in firing[:15]:
                name = a.get("title", a.get("name", "(无名称)"))
                host = a.get("host", "未知主机")
                sev = a.get("severity", "unknown")
                desc = a.get("description", a.get("message", ""))
                icon = {"critical": "🔴", "high": "🟠", "warning": "🟡"}.get(sev, "⚪")
                lines.append(f"- {icon} **{name}** | 主机：`{host}` | 级别：{sev}")
                if desc:
                    lines.append(f"  - 描述：{desc[:100]}")
            lines.append("")

        if resolved:
            lines.append("### 已解决告警（最近10条）\n")
            for a in resolved[:10]:
                name = a.get("title", a.get("name", "(无名称)"))
                host = a.get("host", "未知主机")
                lines.append(f"- ✅ **{name}** | 主机：`{host}` | 状态：已解决")
            lines.append("")

    lines.append("---\n")
    lines.append(f"*报告由 AIOps 值班助手自动生成 · {now_str()}*")
    return "\n".join(lines)
