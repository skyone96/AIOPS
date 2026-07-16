import asyncio
from backend.app.core.llm import get_llm

async def main():
    llm = get_llm()
    print("Testing get_llm...")
    try:
        resp = await llm.ainvoke("Think step by step and say 'hello'.")
        print("Response object type:", type(resp))
        print("additional_kwargs:", resp.additional_kwargs)
        if hasattr(resp, "reasoning_content"):
            print("reasoning_content attr:", getattr(resp, "reasoning_content"))
    except Exception as e:
        print("Error:", type(e), e)

asyncio.run(main())
