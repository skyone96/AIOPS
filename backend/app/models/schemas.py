"""API 请求/响应 Pydantic 模型"""
from __future__ import annotations
from typing import Optional, Any, Dict, List
from pydantic import BaseModel


class ChatMessageRequest(BaseModel):
    session_id: str
    message: str
    mode: str  # 'ops' | 'duty'


class ApprovalResolveRequest(BaseModel):
    approval_id: str
    approved: bool
    modified_data: Optional[Dict[str, Any]] = None


class StopRequest(BaseModel):
    session_id: str


class SSEEvent(BaseModel):
    type: str
    data: Any


class ApprovalRequest(BaseModel):
    id: str
    type: str
    title: str
    description: str
    preview: str
    risk_level: str
    metadata: Optional[Dict[str, Any]] = None


# ── 告警 Schema ──────────────────────────────────────────────────────────────
class AlertSchema(BaseModel):
    id: str
    title: str
    description: str
    source: str
    severity: str
    status: str
    host: Optional[str] = None
    service: Optional[str] = None
    tags: Optional[Dict[str, str]] = None
    starts_at: int
    ends_at: Optional[int] = None
    diagnosis: Optional[str] = None


# ── 邮件 Schema ──────────────────────────────────────────────────────────────
class EmailSchema(BaseModel):
    id: str
    from_addr: str
    to_addrs: List[str]
    subject: str
    body: str
    received_at: int
    labels: Optional[List[str]] = None
    is_read: bool = False
    requires_action: bool = False


# ── 工单 Schema ──────────────────────────────────────────────────────────────
class TicketSchema(BaseModel):
    id: str
    key: str
    title: str
    description: str
    status: str
    priority: str
    assignee: Optional[str] = None
    reporter: Optional[str] = None
    created_at: int
    updated_at: int
