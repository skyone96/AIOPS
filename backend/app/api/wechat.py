from fastapi import APIRouter, Request, HTTPException
from fastapi.responses import JSONResponse
from ..core.config import get_config, update_wechat_config
from ..core.logger import get_logger
from ..integrations.wechat import send_text_message, verify_url
from ..agents.base_agent import run_agent_stream
import json

router = APIRouter(prefix="/api/wechat", tags=["wechat"])
_logger = get_logger(__name__)

@router.get("/callback")
async def wechat_get_callback(echostr: str, msg_signature: str = None, timestamp: str = None, nonce: str = None):
    # Simple URL verification used when configuring the callback URL in WeChat admin console.
    return verify_url(echostr)

@router.post("/callback")
async def wechat_post_callback(request: Request):
    # 1. Read raw body (WeChat may send XML or JSON, for now assume JSON for simplicity)
    raw_body = await request.body()
    try:
        data = json.loads(raw_body)
    except json.JSONDecodeError:
        # Fallback: try parse XML (not implemented in this minimal version)
        _logger.error("WeChat callback payload is not valid JSON")
        raise HTTPException(status_code=400, detail="Invalid payload format")

    user_id = data.get("FromUserName")
    user_msg = data.get("Content")
    if not user_id or not user_msg:
        raise HTTPException(status_code=400, detail="Missing required fields")

    # 2. Forward message to the existing agent logic (non‑streaming for simplicity)
    try:
        # Re‑use the run_agent_stream helper to keep tool execution logic intact.
        # Here we just collect the first text delta.
        async for sse in run_agent_stream(session_id=user_id, user_message=user_msg, mode="ops", tools=[]):
            # sse is a string like "data: {...}"; we extract the JSON payload.
            payload = json.loads(sse.split("\n", 1)[0][6:])  # strip leading 'data: '
            if payload.get("type") == "text_delta":
                reply_text = payload["data"]["content"]
                break
        else:
            reply_text = "Sorry, I could not generate a response."
    except Exception as e:
        _logger.exception("Error processing WeChat message: %s", e)
        raise HTTPException(status_code=500, detail="Internal server error")

    # 3. Send reply back to the user via WeChat API
    try:
        send_text_message(to_user=user_id, content=reply_text)
    except Exception as e:
        _logger.exception("Failed to send reply to WeChat: %s", e)
        raise HTTPException(status_code=500, detail="Failed to send reply to WeChat")

    return JSONResponse(content={"errcode": 0, "errmsg": "ok"})

# Optional: endpoint to update WeChat config from frontend (POST /api/wechat/config)
@router.post("/config")
async def update_wechat_config_endpoint(cfg: dict):
    try:
        updated = update_wechat_config(cfg)
        return updated
    except Exception as e:
        _logger.exception("Failed to update WeChat config: %s", e)
        raise HTTPException(status_code=400, detail="Invalid config payload")
