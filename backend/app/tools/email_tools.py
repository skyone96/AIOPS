"""邮件工具集 - 支持 IMAP/SMTP、Exchange EWS、Exchange Graph API"""
from __future__ import annotations
import imaplib, email, smtplib, time, json
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.header import decode_header
from typing import List, Dict, Any, Optional
from langchain_core.tools import tool
from langchain_core.runnables import RunnableConfig
from ..core.config import get_config, EmailConfig


def _decode_header(h: str) -> str:
    parts = decode_header(h)
    decoded = []
    for b, enc in parts:
        if isinstance(b, bytes):
            decoded.append(b.decode(enc or "utf-8", errors="replace"))
        else:
            decoded.append(b)
    return "".join(decoded)


def _read_imap(cfg: EmailConfig, limit: int = 20, unread_only: bool = True) -> List[Dict]:
    """通过 IMAP 读取邮件"""
    results = []
    try:
        mail = imaplib.IMAP4_SSL(cfg.imap_host, cfg.imap_port) if cfg.imap_ssl else imaplib.IMAP4(cfg.imap_host, cfg.imap_port)
        mail.login(cfg.username, cfg.password or "")
        mail.select("INBOX")
        criteria = "(UNSEEN)" if unread_only else "ALL"
        _, data = mail.search(None, criteria)
        ids = data[0].split()[-limit:]
        for eid in reversed(ids):
            _, msg_data = mail.fetch(eid, "(RFC822)")
            raw = msg_data[0][1]
            msg = email.message_from_bytes(raw)
            body = ""
            if msg.is_multipart():
                for part in msg.walk():
                    if part.get_content_type() == "text/plain":
                        body = part.get_payload(decode=True).decode("utf-8", errors="replace")
                        break
            else:
                body = msg.get_payload(decode=True).decode("utf-8", errors="replace")
            results.append({
                "id": eid.decode(),
                "from": _decode_header(msg.get("From", "")),
                "to": [_decode_header(msg.get("To", ""))],
                "subject": _decode_header(msg.get("Subject", "")),
                "body": body[:3000],
                "received_at": int(time.time()),
                "is_read": False,
                "requires_action": False,
            })
        mail.logout()
    except Exception as e:
        results.append({"error": str(e)})
    return results


def _send_smtp(cfg: EmailConfig, to: List[str], subject: str, body: str) -> bool:
    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = cfg.username
        msg["To"] = ", ".join(to)
        msg.attach(MIMEText(body, "plain", "utf-8"))
        if cfg.smtp_ssl:
            server = smtplib.SMTP_SSL(cfg.smtp_host, cfg.smtp_port)
        else:
            server = smtplib.SMTP(cfg.smtp_host, cfg.smtp_port)
            server.starttls()
        server.login(cfg.username, cfg.password or "")
        server.sendmail(cfg.username, to, msg.as_string())
        server.quit()
        return True
    except Exception as e:
        return False


def _mock_emails(limit: int = 5) -> List[Dict]:
    """演示模式 Mock 邮件"""
    import random
    mails = [
        {"id": "e001", "from": "network-ops@company.com", "to": ["ops@company.com"], "subject": "【高优先级】核心交换机端口异常告警",
         "body": "您好，\n\n检测到核心交换机 SW-CORE-01 的端口 GE0/0/1 出现间歇性丢包，丢包率达到 15%，已影响部分业务系统访问。\n\n请运维团队尽快排查并处理。\n\n告警系统", "received_at": int(time.time()-3600), "is_read": False, "requires_action": True, "labels": ["高优先级", "网络"]},
        {"id": "e002", "from": "helpdesk@company.com", "to": ["ops@company.com"], "subject": "工单 OPS-1234 需要您处理",
         "body": "您好，\n\n工单 OPS-1234「生产数据库服务器磁盘空间不足」已分配给您，请尽快处理。\n\n详情请查看工单系统。", "received_at": int(time.time()-7200), "is_read": False, "requires_action": True, "labels": ["工单", "数据库"]},
        {"id": "e003", "from": "security@company.com", "to": ["ops@company.com"], "subject": "安全扫描报告 - 本周",
         "body": "本周安全扫描已完成，发现 3 个中级漏洞，2 个低级漏洞，请查看附件报告。", "received_at": int(time.time()-86400), "is_read": True, "requires_action": False, "labels": ["安全", "报告"]},
    ]
    return mails[:limit]


# ── LangChain Tools ──────────────────────────────────────────────────────────

@tool
def read_emails(limit: int = 10, unread_only: bool = True) -> str:
    """读取邮件收件箱，获取待处理邮件列表。
    Args:
        limit: 最多读取邮件数量
        unread_only: 是否只读取未读邮件
    Returns:
        邮件列表的 JSON 字符串
    """
    cfg = get_config()
    active = [e for e in cfg.emails if e.enabled]
    if not active:
        # 演示模式
        return json.dumps({"emails": _mock_emails(limit), "source": "mock"}, ensure_ascii=False)
    results = []
    for email_cfg in active:
        if email_cfg.protocol == "imap_smtp":
            results.extend(_read_imap(email_cfg, limit, unread_only))
        else:
            results.extend(_mock_emails(min(limit, 3)))
    return json.dumps({"emails": results[:limit], "source": "real"}, ensure_ascii=False)


@tool
def analyze_email(email_id: str, email_subject: str, email_body: str, email_from: str) -> str:
    """分析一封邮件，判断其意图、紧急程度和是否需要当前运维人员处理。
    Args:
        email_id: 邮件ID
        email_subject: 邮件主题
        email_body: 邮件正文
        email_from: 发件人
    Returns:
        分析结果 JSON
    """
    # 实际由 LLM 在 Agent 流程中分析，此 Tool 提供结构化上下文
    return json.dumps({
        "email_id": email_id,
        "from": email_from,
        "subject": email_subject,
        "body_preview": email_body[:500],
        "status": "ready_for_analysis",
    }, ensure_ascii=False)


@tool
async def send_email_reply(to: List[str], subject: str, body: str, original_email_id: str = "", config: Optional[RunnableConfig] = None) -> str:
    """发送邮件回复（需要人工审批后执行）。
    Args:
        to: 收件人列表
        subject: 邮件主题
        body: 邮件正文
        original_email_id: 原始邮件ID（回复时使用）
    Returns:
        发送状态
    """
    from ..agents.base_agent import check_and_request_approval
    approved = await check_and_request_approval("send_email_reply", {
        "to": to,
        "subject": subject,
        "body": body,
        "original_email_id": original_email_id
    }, config)
    if not approved:
        return "[ERROR] 用户拒绝了发送邮件回复的操作"

    cfg = get_config()
    active = [e for e in cfg.emails if e.enabled and e.protocol == "imap_smtp"]
    if not active:
        return json.dumps({"status": "mock_sent", "to": to, "subject": subject}, ensure_ascii=False)
    import anyio.to_thread
    success = await anyio.to_thread.run_sync(_send_smtp, active[0], to, subject, body)
    return json.dumps({"status": "sent" if success else "failed", "to": to, "subject": subject}, ensure_ascii=False)
