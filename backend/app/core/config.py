"""
全局配置管理模块 - 支持动态更新（来自前端设置面板）
"""
from __future__ import annotations
import json
from pathlib import Path
from typing import Optional, List
from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings


# ── LLM 配置 ─────────────────────────────────────────────────────────────────
class LLMConfig(BaseModel):
    provider: str = "openai_compatible"
    base_url: str = "https://api.openai.com/v1"
    api_key: str = ""
    model_name: str = "gpt-4o"
    temperature: float = 0.1
    max_tokens: int = 4096
    context_window: int = 128000
    enable_streaming: bool = True
    label: Optional[str] = None


# ── 邮件配置 ──────────────────────────────────────────────────────────────────
class EmailConfig(BaseModel):
    protocol: str = "imap_smtp"
    label: str = ""
    username: str = ""
    password: Optional[str] = None
    imap_host: Optional[str] = None
    imap_port: int = 993
    imap_ssl: bool = True
    smtp_host: Optional[str] = None
    smtp_port: int = 465
    smtp_ssl: bool = True
    exchange_server: Optional[str] = None
    exchange_domain: Optional[str] = None
    tenant_id: Optional[str] = None
    client_id: Optional[str] = None
    client_secret: Optional[str] = None
    webhook_url: Optional[str] = None
    webhook_secret: Optional[str] = None
    # ── RichMail webmail (requests 后台模拟登录，IMAP 关闭时使用) ──
    webmail_url: Optional[str] = None          # webmail 基础地址，如 http://mail.intranet
    webmail_verify_ssl: bool = False           # 内网自签证书常需关闭校验
    webmail_extra: Optional[str] = None        # JSON: 登录所需的额外参数/加密配置
    polling_interval: int = 60
    enabled: bool = True


# ── 工单系统配置 ──────────────────────────────────────────────────────────────
class TicketConfig(BaseModel):
    type: str = "mock"
    label: str = "工单系统"
    base_url: str = ""
    api_token: Optional[str] = None
    username: Optional[str] = None
    password: Optional[str] = None
    project_key: Optional[str] = None
    default_assignee: Optional[str] = None
    custom_headers: dict = Field(default_factory=dict)
    enabled: bool = False


# ── 告警系统配置 ──────────────────────────────────────────────────────────────
class AlertConfig(BaseModel):
    type: str = "mock"
    label: str = "告警系统"
    base_url: str = ""
    api_token: Optional[str] = None
    username: Optional[str] = None
    password: Optional[str] = None
    polling_interval: int = 30
    severity_filter: List[str] = Field(default_factory=list)
    enabled: bool = False


# ── 开网工单配置 (NASP-ACL 防火墙工单, 彩讯 InterfaceTool/firewall) ──────────────
class OpsOrderConfig(BaseModel):
    base_url: str = ""                              # 如 https://firewall.example.com
    username: str = ""
    password: str = ""
    verify_ssl: bool = False                        # 内网自签证书
    hefei_cidrs: List[str] = Field(default_factory=list)   # 合肥网段，用户维护
    hefei_process_group: str = "合肥网络"            # 合肥工单受理时的处理组
    change_name: str = "生产例行变更"               # 非合肥提交配置就绪的变更类型
    execute_manner: str = "立即执行"                # 非合肥提交配置就绪的执行方式
    pending_status: str = "待处理"                  # 待处理状态匹配子串(真机校准)
    enabled: bool = False


# ── 值班/变更外部 API 配置（可覆盖 ops_panel_api 中的默认值）─────────────────────
class DutyApiConfig(BaseModel):
    duty_api_url: str = ""        # 值班排班 API；留空则用 ops_panel_api 内置默认
    duty_api_token: str = ""
    change_api_url: str = ""      # 当日变更 API
    change_api_token: str = ""


# ── SSH 主机配置 ──────────────────────────────────────────────────────────────
class SSHProfile(BaseModel):
    id: str
    label: str
    host: str
    port: int = 22
    username: str = "root"
    auth_type: str = "password"
    password: Optional[str] = None
    private_key_path: Optional[str] = None
    tags: List[str] = Field(default_factory=list)


# ── 值班配置 ──────────────────────────────────────────────────────────────────
class DutyConfig(BaseModel):
    person_name: str = ""
    person_contact: str = ""
    duty_start_time: Optional[str] = None
    duty_end_time: Optional[str] = None
    auto_escalate_after_minutes: int = 30
    escalate_contacts: List[str] = Field(default_factory=list)


# ── 技能配置 ──────────────────────────────────────────────────────────────────
class SkillToolConfig(BaseModel):
    name: str
    description: str
    input_schema: dict = Field(default_factory=dict)

# ── 企业微信配置 ──────────────────────────────────────────────────────────────
class WeChatConfig(BaseModel):
    corp_id: str = ""
    agent_id: str = ""
    secret: str = ""
    token: str = ""
    encoding_aes_key: str = ""
    enabled: bool = False
    # future optional fields can be added here

class CustomSkillConfig(BaseModel):
    id: str
    name: str
    description: str
    author: Optional[str] = None
    version: Optional[str] = None
    endpoint: Optional[str] = None
    tools: List[SkillToolConfig] = Field(default_factory=list)
    enabled: bool = True
    created_at: Optional[int] = None


# ── 全局应用配置 ──────────────────────────────────────────────────────────────
class AppConfig(BaseModel):
    llm: LLMConfig = Field(default_factory=LLMConfig)
    emails: List[EmailConfig] = Field(default_factory=list)
    ticket: TicketConfig = Field(default_factory=TicketConfig)
    alert: AlertConfig = Field(default_factory=AlertConfig)
    ssh_profiles: List[SSHProfile] = Field(default_factory=list)
    duty: DutyConfig = Field(default_factory=DutyConfig)
    skills: List[CustomSkillConfig] = Field(default_factory=list)
    wechat: WeChatConfig = Field(default_factory=WeChatConfig)
    ops_order: OpsOrderConfig = Field(default_factory=OpsOrderConfig)
    duty_api: DutyApiConfig = Field(default_factory=DutyApiConfig)


# ── 全局单例 ──────────────────────────────────────────────────────────────────
_config: AppConfig = AppConfig()

# 配置文件落盘路径：统一用 database.get_data_dir（打包→~/.aiops，开发→backend 目录）
def _get_config_dir() -> Path:
    from .database import get_data_dir
    return Path(get_data_dir())

# 开网工单配置落盘路径(现有配置均为内存态；此节用户强调"保存"，单独持久化)
_OPS_ORDER_FILE = _get_config_dir() / ".ops_order_config.json"
# 值班/变更 API 配置落盘路径(含 token，文件应 gitignore)
_DUTY_API_FILE = _get_config_dir() / ".duty_config.json"

def get_config() -> AppConfig:
    return _config

def update_llm_config(data: dict) -> LLMConfig:
    global _config
    # 支持前端驼峰命名到下划线的转换
    mapped = {
        "provider": data.get("provider", _config.llm.provider),
        "base_url": data.get("baseUrl") or data.get("base_url", _config.llm.base_url),
        "api_key": data.get("apiKey") or data.get("api_key", _config.llm.api_key),
        "model_name": data.get("modelName") or data.get("model_name", _config.llm.model_name),
        "temperature": data.get("temperature", _config.llm.temperature),
        "max_tokens": data.get("maxTokens") or data.get("max_tokens", _config.llm.max_tokens),
        "context_window": data.get("contextWindow") or data.get("context_window", _config.llm.context_window),
        "enable_streaming": data.get("enableStreaming") if data.get("enableStreaming") is not None else _config.llm.enable_streaming,
        "label": data.get("label", _config.llm.label),
    }
    _config.llm = LLMConfig(**mapped)
    return _config.llm

def update_email_configs(data: list[dict]) -> List[EmailConfig]:
    global _config
    def _map(d: dict) -> dict:
        return {
            "protocol": d.get("protocol", "imap_smtp"),
            "label": d.get("label", ""),
            "username": d.get("username", ""),
            "password": d.get("password"),
            "imap_host": d.get("imapHost") or d.get("imap_host"),
            "imap_port": d.get("imapPort") or d.get("imap_port", 993),
            "imap_ssl": d.get("imapSSL") if d.get("imapSSL") is not None else True,
            "smtp_host": d.get("smtpHost") or d.get("smtp_host"),
            "smtp_port": d.get("smtpPort") or d.get("smtp_port", 465),
            "smtp_ssl": d.get("smtpSSL") if d.get("smtpSSL") is not None else True,
            "exchange_server": d.get("exchangeServer") or d.get("exchange_server"),
            "exchange_domain": d.get("exchangeDomain") or d.get("exchange_domain"),
            "tenant_id": d.get("tenantId") or d.get("tenant_id"),
            "client_id": d.get("clientId") or d.get("client_id"),
            "client_secret": d.get("clientSecret") or d.get("client_secret"),
            "webhook_url": d.get("webhookUrl") or d.get("webhook_url"),
            "webhook_secret": d.get("webhookSecret") or d.get("webhook_secret"),
            "webmail_url": d.get("webmailUrl") or d.get("webmail_url"),
            "webmail_verify_ssl": next((v for v in (d.get("webmailVerifySsl"), d.get("webmailVerifySSL"), d.get("webmail_verify_ssl")) if v is not None), False),
            "webmail_extra": d.get("webmailExtra") or d.get("webmail_extra"),
            "polling_interval": d.get("pollingInterval") or d.get("polling_interval", 60),
            "enabled": d.get("enabled", True),
        }
    _config.emails = [EmailConfig(**_map(d)) for d in data]
    return _config.emails

def update_ticket_config(data: dict) -> TicketConfig:
    global _config
    mapped = {
        "type": data.get("type", "mock"),
        "label": data.get("label", "工单系统"),
        "base_url": data.get("baseUrl") or data.get("base_url", ""),
        "api_token": data.get("apiToken") or data.get("api_token"),
        "username": data.get("username"),
        "password": data.get("password"),
        "project_key": data.get("projectKey") or data.get("project_key"),
        "default_assignee": data.get("defaultAssignee") or data.get("default_assignee"),
        "enabled": data.get("enabled", False),
    }
    _config.ticket = TicketConfig(**mapped)
    return _config.ticket

def update_alert_config(data: dict) -> AlertConfig:
    global _config
    mapped = {
        "type": data.get("type", "mock"),
        "label": data.get("label", "告警系统"),
        "base_url": data.get("baseUrl") or data.get("base_url", ""),
        "api_token": data.get("apiToken") or data.get("api_token"),
        "username": data.get("username"),
        "password": data.get("password"),
        "polling_interval": data.get("pollingInterval") or data.get("polling_interval", 30),
        "severity_filter": data.get("severityFilter") or data.get("severity_filter", []),
        "enabled": data.get("enabled", False),
    }
    _config.alert = AlertConfig(**mapped)
    return _config.alert

def update_skills_config(data: list[dict]) -> List[CustomSkillConfig]:
    global _config
    def _map_tool(t: dict):
        return {
            "name": t.get("name", ""),
            "description": t.get("description", ""),
            "input_schema": t.get("input_schema") or t.get("inputSchema", {})
        }
    def _map_skill(d: dict):
        return {
            "id": d.get("id", ""),
            "name": d.get("name", ""),
            "description": d.get("description", ""),
            "author": d.get("author"),
            "version": d.get("version"),
            "endpoint": d.get("endpoint"),
            "tools": [_map_tool(t) for t in d.get("tools", [])],
            "enabled": d.get("enabled", True),
            "created_at": d.get("createdAt") or d.get("created_at")
        }
    _config.skills = [CustomSkillConfig(**_map_skill(d)) for d in data]
    return _config.skills

def update_wechat_config(data: dict) -> WeChatConfig:
    global _config
    cfg = data
    mapped = {
        "corp_id": cfg.get("corpId", cfg.get("corp_id", "")),
        "agent_id": cfg.get("agentId", cfg.get("agent_id", "")),
        "secret": cfg.get("secret", ""),
        "token": cfg.get("token", ""),
        "encoding_aes_key": cfg.get("encodingAesKey", cfg.get("encoding_aes_key", "")),
        "enabled": cfg.get("enabled", _config.wechat.enabled if hasattr(_config, "wechat") else False),
    }
    _config.wechat = WeChatConfig(**mapped)
    return _config.wechat


def update_duty_config(data: dict) -> DutyConfig:
    """更新值班人配置(camelCase/snake_case 兼容)。
    注：前端发 camelCase，旧实现 DutyConfig(**data) 会忽略不匹配字段导致存不进。"""
    global _config
    mapped = {
        "person_name": data.get("personName") or data.get("person_name", ""),
        "person_contact": data.get("personContact") or data.get("person_contact", ""),
        "duty_start_time": data.get("dutyStartTime") or data.get("duty_start_time"),
        "duty_end_time": data.get("dutyEndTime") or data.get("duty_end_time"),
        "auto_escalate_after_minutes": data.get("autoEscalateAfterMinutes")
            or data.get("auto_escalate_after_minutes", 30),
        "escalate_contacts": data.get("escalateContacts") or data.get("escalate_contacts") or [],
    }
    _config.duty = DutyConfig(**mapped)
    return _config.duty


def update_ops_order_config(data: dict) -> OpsOrderConfig:
    """更新开网工单配置并落盘(camelCase/snake_case 兼容)。"""
    global _config
    mapped = {
        "base_url": data.get("baseUrl") or data.get("base_url", ""),
        "username": data.get("username", ""),
        "password": data.get("password", ""),
        "verify_ssl": data.get("verifySsl") if data.get("verifySsl") is not None else data.get("verify_ssl", False),
        "hefei_cidrs": data.get("cidrSegments") or data.get("hefei_cidrs") or [],
        "hefei_process_group": data.get("hefeiProcessGroup") or data.get("hefei_process_group") or "合肥网络",
        "change_name": data.get("changeName") or data.get("change_name") or "生产例行变更",
        "execute_manner": data.get("executeManner") or data.get("execute_manner") or "立即执行",
        "pending_status": data.get("pendingStatus") or data.get("pending_status") or "待处理",
        "enabled": data.get("enabled", False),
    }
    _config.ops_order = OpsOrderConfig(**mapped)
    try:
        _OPS_ORDER_FILE.write_text(_config.ops_order.model_dump_json(indent=2), encoding="utf-8")
    except Exception:
        pass
    return _config.ops_order


def load_ops_order_config() -> None:
    """启动时从磁盘加载开网工单配置(若存在)。"""
    global _config
    try:
        if _OPS_ORDER_FILE.exists():
            _config.ops_order = OpsOrderConfig(**json.loads(_OPS_ORDER_FILE.read_text(encoding="utf-8")))
    except Exception:
        pass


def update_duty_api_config(data: dict) -> DutyApiConfig:
    """更新值班/变更外部 API 配置并落盘(camelCase/snake_case 兼容)。"""
    global _config
    mapped = {
        "duty_api_url": data.get("dutyApiUrl") or data.get("duty_api_url", ""),
        "duty_api_token": data.get("dutyApiToken") or data.get("duty_api_token", ""),
        "change_api_url": data.get("changeApiUrl") or data.get("change_api_url", ""),
        "change_api_token": data.get("changeApiToken") or data.get("change_api_token", ""),
    }
    _config.duty_api = DutyApiConfig(**mapped)
    try:
        _DUTY_API_FILE.write_text(_config.duty_api.model_dump_json(indent=2), encoding="utf-8")
    except Exception:
        pass
    return _config.duty_api


def load_duty_api_config() -> None:
    """启动时从磁盘加载值班/变更 API 配置(若存在)。"""
    global _config
    try:
        if _DUTY_API_FILE.exists():
            _config.duty_api = DutyApiConfig(**json.loads(_DUTY_API_FILE.read_text(encoding="utf-8")))
    except Exception:
        pass
