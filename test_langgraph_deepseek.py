import asyncio
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from backend.app.core.llm import get_llm
import langchain_openai.chat_models.base as _base

async def main():
    llm = get_llm()
    # Mock an AIMessage with reasoning_content and a tool call
    msg = AIMessage(
        content="", 
        additional_kwargs={"reasoning_content": "I am thinking..."},
        tool_calls=[{"name": "ping_host", "args": {"host": "127.0.0.1"}, "id": "call_123"}]
    )
    # Convert to dict using patched method
    d = _base._convert_message_to_dict(msg)
    print("Converted AIMessage dict:", d)

    # Let's see if llm.invoke works with it
    try:
        resp = await llm.ainvoke([
            HumanMessage(content="Ping localhost"),
            msg,
            ToolMessage(content="Success", tool_call_id="call_123", name="ping_host")
        ])
        print("Response:", resp)
    except Exception as e:
        print("Error invoking LLM:", type(e), e)

asyncio.run(main())
