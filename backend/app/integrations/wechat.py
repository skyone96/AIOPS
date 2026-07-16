import time
import threading
import requests
from typing import Optional
from ..core.logger import get_logger
from ..core.config import get_config

_logger = get_logger(__name__)

# Simple in-memory cache for access token
_token_cache = {
    "access_token": None,
    "expires_at": 0,
    "lock": threading.Lock(),
}


def _fetch_access_token() -> str:
    cfg = get_config().wechat
    if not cfg.enabled:
        raise RuntimeError("WeChat integration is disabled")
    url = "https://qyapi.weixin.qq.com/cgi-bin/gettoken"
    params = {"corpid": cfg.corp_id, "corpsecret": cfg.secret}
    resp = requests.get(url, params=params, timeout=5)
    data = resp.json()
    if data.get("errcode") != 0:
        _logger.error("Failed to obtain WeChat access token: errcode=%s, errmsg=%s", data.get("errcode"), data.get("errmsg"))
        raise RuntimeError(f"WeChat token error: {data.get('errmsg')}")
    token = data["access_token"]
    expires = int(data.get("expires_in", 7200))
    with _token_cache["lock"]:
        _token_cache["access_token"] = token
        _token_cache["expires_at"] = time.time() + expires - 60  # safety margin
    _logger.info("Fetched new WeChat access token, expires_in=%s", expires)
    return token


def get_access_token() -> str:
    with _token_cache["lock"]:
        if _token_cache["access_token"] and time.time() < _token_cache["expires_at"]:
            return _token_cache["access_token"]
    return _fetch_access_token()


def send_text_message(to_user: str, content: str) -> None:
    token = get_access_token()
    url = f"https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token={token}"
    cfg = get_config().wechat
    payload = {
        "touser": to_user,
        "msgtype": "text",
        "agentid": cfg.agent_id,
        "text": {"content": content},
        "safe": 0,
    }
    resp = requests.post(url, json=payload, timeout=5)
    data = resp.json()
    if data.get("errcode") != 0:
        _logger.error("Failed to send WeChat message: errcode=%s, errmsg=%s", data.get("errcode"), data.get("errmsg"))
        raise RuntimeError(f"WeChat message error: {data.get('errmsg')}")
    _logger.info("Sent WeChat message to_user=%s", to_user)

# Optional: verification endpoint for URL validation (GET)
def verify_url(echostr: str) -> str:
    return echostr
