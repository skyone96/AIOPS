"""LLM 客户端工厂 - 根据配置动态创建 LangChain LLM 实例"""
from langchain_openai import ChatOpenAI
from langchain_anthropic import ChatAnthropic
from langchain_core.messages import AIMessage as _AIMessage
from .config import get_config, LLMConfig


# ── 修复 DeepSeek thinking 模型的 reasoning_content 丢失问题 ─────────────────
# 问题根因：DeepSeek 等 thinking 模型返回的响应包含 reasoning_content 字段。
# LangChain 在构建下一轮请求时，只把 role/content/tool_calls 放进消息 dict，
# 丢弃了 reasoning_content，导致 API 报 400:
#   "The reasoning_content in the thinking mode must be passed back to the API."
# 修复方式：monkey-patch LangChain 的消息转换函数，使其保留 reasoning_content。
def _patch_langchain_reasoning_content():
    try:
        import langchain_openai.chat_models.base as _base
        
        # 1. 修复发包（将 LangChain Message 转为 OpenAI dict）
        _orig_to_dict = _base._convert_message_to_dict

        def _patched_to_dict(message):
            msg_dict = _orig_to_dict(message)
            if (isinstance(message, _AIMessage)
                    and message.additional_kwargs.get("reasoning_content")):
                msg_dict["reasoning_content"] = (
                    message.additional_kwargs["reasoning_content"]
                )
            return msg_dict

        _base._convert_message_to_dict = _patched_to_dict

        # 2. 修复收包（将 OpenAI Delta 转为 LangChain Chunk，流式）
        _orig_delta = getattr(_base, "_convert_delta_to_message_chunk", None)
        if _orig_delta:
            def _patched_delta(_dict, default_class):
                chunk = _orig_delta(_dict, default_class)
                if hasattr(chunk, "additional_kwargs") and _dict.get("reasoning_content"):
                    chunk.additional_kwargs["reasoning_content"] = _dict["reasoning_content"]
                return chunk
            _base._convert_delta_to_message_chunk = _patched_delta
            
        # 3. 修复收包（将 OpenAI Dict 转为 LangChain Message，非流式）
        _orig_dict_to_msg = getattr(_base, "_convert_dict_to_message", None)
        if _orig_dict_to_msg:
            def _patched_dict_to_msg(_dict):
                msg = _orig_dict_to_msg(_dict)
                if hasattr(msg, "additional_kwargs") and _dict.get("reasoning_content"):
                    msg.additional_kwargs["reasoning_content"] = _dict["reasoning_content"]
                return msg
            _base._convert_dict_to_message = _patched_dict_to_msg

    except Exception as e:
        import logging
        logging.warning(f"Failed to patch reasoning_content: {e}")


_patch_langchain_reasoning_content()


# ── thinking 模型识别（用于尝试禁用 thinking 模式） ───────────────────────────
_THINKING_MODEL_KEYWORDS = (
    "deepseek",    # DeepSeek 全系列
    "reasoner",
    "-r1",
    "/r1",
    "qwq",
    "qwen3",
    "-thinking",
)


def _is_thinking_model(model_name: str) -> bool:
    name_lower = model_name.lower()
    return any(kw in name_lower for kw in _THINKING_MODEL_KEYWORDS)


def get_llm(streaming: bool = False):
    """根据当前全局配置创建 LLM 实例。

    对 DeepSeek / Qwen3 / QwQ 等 thinking 模型，通过两层保障解决
    'reasoning_content must be passed back' 400 错误：
      1. 通过 extra_body 尝试禁用 thinking 模式（部分 API 支持）
      2. monkey-patch 消息转换，确保 reasoning_content 被传回（兜底保障）
    """
    cfg: LLMConfig = get_config().llm
    use_stream = streaming and cfg.enable_streaming
    # Map DeepSeek flash model to a non-thinking variant
    model_name = cfg.model_name
    if "deepseek-v4-flash" in model_name.lower():
        model_name = "deepseek-chat"
        import logging
        logging.info(f"Switched DeepSeek model from {cfg.model_name} to {model_name}")
    if cfg.provider in ("openai_compatible", "local", "azure_openai"):
        kwargs = dict(
            model=model_name,
            openai_api_key=cfg.api_key or "not-set",
            openai_api_base=cfg.base_url,
            temperature=cfg.temperature,
            max_tokens=cfg.max_tokens,
            streaming=use_stream,
        )
        if cfg.provider == "azure_openai":
            kwargs["openai_api_type"] = "azure"

        # 尝试通过 extra_body 禁用 thinking（不支持时 API 会忽略此参数）
        if _is_thinking_model(model_name):
            kwargs["extra_body"] = {"enable_thinking": False}

        return ChatOpenAI(**kwargs)

    elif cfg.provider == "anthropic":
        return ChatAnthropic(
            model=cfg.model_name,
            anthropic_api_key=cfg.api_key,
            anthropic_api_url=cfg.base_url,
            temperature=cfg.temperature,
            max_tokens=cfg.max_tokens,
            streaming=use_stream,
        )

    # 默认 fallback
    extra_kwargs = {}
    if _is_thinking_model(cfg.model_name):
        extra_kwargs["extra_body"] = {"enable_thinking": False}
    return ChatOpenAI(
        model=cfg.model_name,
        openai_api_key=cfg.api_key or "not-set",
        openai_api_base=cfg.base_url,
        temperature=cfg.temperature,
        max_tokens=cfg.max_tokens,
        streaming=use_stream,
        **extra_kwargs,
    )
