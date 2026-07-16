"""Agent 基础引擎 - 基于 LangGraph ReAct 架构，支持流式输出和人工审批"""
from __future__ import annotations 
import asyncio, json, uuid 
from typing import AsyncGenerator, Any, Dict, Optional 
from langchain_core.messages import HumanMessage, AIMessage, SystemMessage, ToolMessage 
from langchain_core.tools import BaseTool 
from langchain_core.runnables import RunnableConfig
from langgraph.prebuilt import create_react_agent
from langgraph.errors import GraphRecursionError
from ..core.llm import get_llm
from ..core.config import get_config
from ..core.logger import get_logger
from .tool_router import select_tools_for_task

_logger = get_logger(__name__)

# ── 全局运行参数 ────────────────────────────────────────────────────────────── #
# ReAct 循环最大步数。内网小模型容易在"反复调用只读命令/反复改参数"里打转，
# 这里显式收紧（LangGraph 默认 25），超过即抛 GraphRecursionError 终止，避免烧空 token。
AGENT_RECURSION_LIMIT = 12

def is_error_output(output: Any) -> bool:
    """统一判断一个工具返回值是否代表错误。
    约定：工具出错时返回以 [ERROR] 或 [SSH ERROR] 开头的字符串。
    """
    return isinstance(output, str) and (
        output.startswith("[ERROR]") or output.startswith("[SSH ERROR]")
    )

# ── 审批等待队列 ────────────────────────────────────────────────────────────── #
_approval_events: Dict[str, asyncio.Event] = {} # 定义全局字典，存储审批 ID 到 asyncio.Event 对象的映射，用于异步等待
_approval_results: Dict[str, Dict] = {} # 定义全局字典，存储审批 ID 到审批结果的映射

def create_approval_request(type_: str, title: str, description: str, # 定义创建审批请求的函数
                             preview: str, risk_level: str = "medium", # 接收预览内容和风险级别，默认中等风险
                             metadata: Dict = None) -> Dict: # 接收可选的元数据字典，返回字典类型
    aid = str(uuid.uuid4()) # 生成一个唯一的 UUID 作为审批 ID
    return {"id": aid, "type": type_, "title": title, # 返回构建好的审批请求字典，包含 ID、类型、标题
            "description": description, "preview": preview, # 包含描述信息、预览数据
            "risk_level": risk_level, "metadata": metadata or {}} # 包含风险级别，如果元数据为空则赋予空字典

async def wait_for_approval(approval_id: str, timeout: float = 300.0) -> Dict: # 定义异步函数，阻塞等待前端用户审批结果，默认超时 300 秒
    """阻塞等待前端用户审批结果""" # 函数的文档字符串，说明其功能
    event = asyncio.Event() # 创建一个新的 asyncio.Event 对象用于事件通知
    _approval_events[approval_id] = event # 将创建的事件对象存入全局 _approval_events 字典，键为审批 ID
    try: # 开启 try 块以捕获超时异常
        await asyncio.wait_for(event.wait(), timeout=timeout) # 异步等待事件被触发，并设置超时时间
        return _approval_results.get(approval_id, {"approved": False}) # 如果事件被触发，从全局字典获取审批结果，默认为不通过
    except asyncio.TimeoutError: # 捕获超时异常
        return {"approved": False, "reason": "timeout"} # 如果超时，返回审批不通过的结果及超时原因
    finally: # 无论是否超时或异常，finally 块都会执行清理工作
        _approval_events.pop(approval_id, None) # 从全局事件字典中移除当前审批 ID 对应的事件
        _approval_results.pop(approval_id, None) # 从全局结果字典中移除当前审批 ID 对应的结果

def resolve_approval(approval_id: str, approved: bool, modified_data: Dict = None): # 定义函数，由 API 层调用，用于通知等待的协程
    """由 API 层调用，通知等待协程""" # 函数的文档字符串，说明其功能和调用者
    _approval_results[approval_id] = {"approved": approved, "modified_data": modified_data} # 将审批结果（是否通过及修改后的数据）存入全局结果字典
    event = _approval_events.get(approval_id) # 尝试从全局事件字典中获取对应的事件对象
    if event: # 如果找到了对应的事件对象
        event.set() # 触发事件，唤醒在 wait_for_approval 中等待的协程


async def check_and_request_approval(tool_name: str, args: Dict[str, Any], config: Optional[RunnableConfig] = None) -> bool:
    """在工具执行内部进行审批拦截。
    如果需要审批且用户批准则返回 True，若用户拒绝或超时则返回 False。
    非 Web 交互渠道（如企业微信回调）默认拒绝高风险操作。
    """
    if not config:
        return True
    session_id = config.get("configurable", {}).get("session_id")
    if not session_id:
        return True

    from ..main import _session_queues
    q = _session_queues.get(session_id)
    if not q:
        # 非 Web 交互式渠道安全起见默认拒绝危险操作
        return False

    preview = json.dumps(args, ensure_ascii=False, indent=2)
    risk = "high" if tool_name in {"submit_change_request", "ssh_exec"} else "medium"
    approval = create_approval_request(
        type_=_tool_to_approval_type(tool_name),
        title=f"请确认：{_tool_label(tool_name)}",
        description="Agent 准备执行以下操作，请审批后继续。",
        preview=preview, risk_level=risk,
    )

    sse_msg = f"data: {json.dumps({'type': 'approval_required', 'data': approval}, ensure_ascii=False)}\n\n"
    await q.put(sse_msg)

    result = await wait_for_approval(approval["id"])
    return result.get("approved", False)


# ── 系统 Prompt ─────────────────────────────────────────────────────────────── # 注释分隔线：系统 Prompt 定义
OPS_SYSTEM_PROMPT = """你是一名经验丰富的 IT 运维智能助手。你的主要职责包括：
1. 读取和分析邮件，识别需要处理的运维任务
2. 查询和处理工单系统中的待办工单
3. 在处理完成后，自动填写并提交变更申请

重要原则：
- 在发送邮件、提交变更申请等关键操作前，必须先向用户展示内容并等待审批
- 对于邮件分析：判断是否需要当前用户处理，并给出处理建议
- 使用简洁、专业的中文回复
- 每步操作都要清楚说明你在做什么和为什么

工具使用纪律（必须遵守）：
- 每一步只调用一个工具，拿到结果后再决定下一步
- 严禁用相同参数重复调用同一个工具；若结果不理想，换参数或换工具
- 工具返回以 [ERROR] 开头时，不要原样重试，应换一种方法或直接向用户说明
- 信息已足够回答时，立即停止调用工具，直接输出结论""" # 定义用于常规运维模式的系统 Prompt

DUTY_SYSTEM_PROMPT = """你是一名专业的 IT 值班运维智能助手。你的主要职责包括：
1. 获取和分析当前告警，评估影响范围
2. 通过 SSH 登录告警相关主机进行故障排查
3. 综合分析后，给出明确的处理建议或升级上报建议

重要原则：
- 在执行危险命令（如 rm, kill, reboot）前，必须获得用户明确授权
- 告警分析要全面：考虑直接影响和潜在影响
- SSH 执行命令时，优先使用只读命令（如 df, top, ps, tail, cat）进行诊断
- 使用简洁、专业的中文输出诊断报告

工具使用纪律（必须遵守）：
- 每一步只调用一个工具，拿到结果后再决定下一步
- 严禁用相同参数重复调用同一个工具；若结果不理想，换参数或换工具
- 工具返回以 [ERROR] 或 [SSH ERROR] 开头时，不要原样重试，应换一种方法或直接向用户说明
- 信息已足够回答时，立即停止调用工具，直接输出诊断结论""" # 定义用于值班巡检模式的系统 Prompt


# ── 流式 Agent 运行器 ───────────────────────────────────────────────────────── # 注释分隔线：Agent 流式运行器定义
async def run_agent_stream( # 定义异步生成器函数 run_agent_stream
    session_id: str, # 接收字符串类型的会话 ID
    user_message: str, # 接收用户输入的消息内容
    mode: str, # 接收运行模式，用于决定使用的 Prompt
    tools: list[BaseTool], # 接收 Agent 可用的工具列表
) -> AsyncGenerator[str, None]: # 函数返回一个异步生成器，产出字符串
    """流式运行 Agent 并通过 SSE 发送事件""" # 函数的文档字符串
    llm = get_llm(streaming=True) # 获取开启了流式输出功能的 LLM 实例
    system_prompt = OPS_SYSTEM_PROMPT if mode == "ops" else DUTY_SYSTEM_PROMPT # 根据传入的 mode 参数选择对应的系统 Prompt
    # 按任务关键词裁剪工具集：小模型面对全量 30+ 工具时极易幻觉调用/选错工具，
    # 裁剪到相关的 1~3 组后函数调用准确率显著提升；未命中规则时回退全量。
    selected_tools, routing_reason = select_tools_for_task(user_message, tools)
    _logger.info("工具路由: %s", routing_reason)
    agent = create_react_agent(llm, selected_tools) # 使用选定的 LLM 和裁剪后的工具列表创建 ReAct Agent

    messages = [SystemMessage(content=system_prompt), HumanMessage(content=user_message)] # 初始化消息列表，包含系统提示和用户的初始消息

    def _sse(type_: str, data: Any) -> str: # 定义一个内部帮助函数，用于格式化 Server-Sent Events (SSE) 消息
        return f"data: {json.dumps({'type': type_, 'data': data}, ensure_ascii=False)}\n\n" # 将类型和数据序列化为 JSON 字符串并拼接成 SSE 格式返回

    try: # 开启 try 块以处理 Agent 运行过程中可能的异常
        async for event in agent.astream_events( # 异步遍历 Agent 产生的各种事件流
            {"messages": messages}, # 传入包含系统提示和用户消息的初始状态
            version="v2", # 指定使用的事件流 API 版本为 v2
            config={ # 传入配置信息
                "configurable": {"session_id": session_id}, # session_id 关联审批队列和多轮对话
                "recursion_limit": AGENT_RECURSION_LIMIT, # 限制 ReAct 最大步数，防止小模型死循环
            },
        ): # 事件流循环体开始
            kind = event.get("event", "") # 获取当前事件的类型标识符

            if kind == "on_chat_model_stream": # 如果事件类型是模型流式输出
                chunk = event.get("data", {}).get("chunk") # 从事件数据中提取大模型的输出块 (chunk)
                if chunk and hasattr(chunk, "content") and chunk.content: # 如果 chunk 存在且具有有效内容
                    yield _sse("text_delta", {"content": chunk.content}) # 将文本增量封装成 SSE 事件并产出

            elif kind == "on_tool_start": # 如果事件类型是工具调用开始
                name = event.get("name", "") # 获取即将调用的工具名称
                inp = event.get("data", {}).get("input", {}) # 获取调用该工具传入的参数
                tool_run_id = event.get("run_id", str(uuid.uuid4())) # 获取工具运行的唯一 ID，如果没有则生成一个
                yield _sse("tool_start", {"tool_name": name, "args": inp, "tool_call_id": tool_run_id}) # 产生一个工具开始的 SSE 事件通知前端

            elif kind == "on_tool_end": # 如果事件类型是工具执行完毕
                tool_run_id = event.get("run_id", "") # 获取工具执行的 ID
                output = event.get("data", {}).get("output", "") # 获取工具执行的输出结果
                is_error = is_error_output(output) # 统一判断是否为错误（[ERROR] / [SSH ERROR] 前缀）
                yield _sse("tool_result", {"tool_call_id": tool_run_id, "result": str(output)[:3000], "error": is_error}) # 截断过长的输出并将其作为工具结果 SSE 事件发送给前端

        yield _sse("done", {}) # 整个 Agent 运行完毕，发送 done 事件告知前端流结束

    except GraphRecursionError: # ReAct 步数超过 AGENT_RECURSION_LIMIT（小模型打转的典型症状）
        # 友好降级：以正常文本收尾而非报错，提示用户拆分任务，避免前端显示裸异常
        yield _sse("text_delta", {"content": (
            "\n\n---\n⚠️ 本次任务的推理步数已达上限，为避免无效循环已自动停止。"
            "以上是目前已获取的信息。建议把任务拆小一些（例如指定具体主机或告警）再试一次。"
        )})
        yield _sse("done", {})
    except Exception as e: # 捕获整个流处理过程中可能出现的任何异常
        yield _sse("error", {"message": str(e)}) # 如果发生异常，封装异常信息为 SSE 错误事件发送给前端
        yield _sse("done", {}) # 发生异常后，同样发送 done 事件结束流


def _tool_to_approval_type(name: str) -> str: # 定义一个内部映射函数，将工具名称转换为前端对应审批组件类型的标识符
    m = {"send_email_reply": "email_send", "submit_change_request": "change_submit", # 构建内部映射字典
         "update_ticket": "ticket_update", "ssh_exec": "ssh_command", # 继续映射
         "acknowledge_alert": "escalate", # 继续映射
         "generate_ops_report": "report_generate", # 继续映射
         "generate_duty_report": "report_generate"} # 字典构建完毕
    return m.get(name, "resource_dispatch") # 根据字典返回映射类型，如果未命中则返回默认类型 resource_dispatch

def _tool_label(name: str) -> str: # 定义一个内部映射函数，将工具名称转换为人类可读的中文标签，用于界面展示
    m = {"send_email_reply": "发送邮件回复", "submit_change_request": "提交变更申请", # 构建工具到中文描述的字典
         "update_ticket": "更新工单", "ssh_exec": "执行 SSH 命令", # 继续构建字典
         "acknowledge_alert": "确认并处理告警", # 继续构建字典
         "generate_ops_report": "生成运维工作报告", # 继续构建字典
         "generate_duty_report": "生成值班巡检报告"} # 字典构建完毕
    return m.get(name, name) # 返回对应的中文描述，如果没有命中则直接返回英文名称
