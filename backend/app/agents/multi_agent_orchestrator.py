"""多 Agent 流水线调度器 - 决策系统 + 分波次执行 + 证据流动 + 结果汇总

架构:
    用户请求 → TaskAnalyzer（决策）
             → 第一波：CMDB链路分析 (+ 告警关联分析) 并行
             → 第二波：根因分析（注入第一波证据，带着拓扑/关联结论登机排查）
             → 汇总 Agent 输出最终报告

触发规则（基于任务工作量）:
    - 告警处理任务       → 2 个子 Agent（CMDB链路分析 → 根因分析）
    - 复杂告警（多设备）  → 3 个子 Agent（增加 告警关联分析，与链路分析同波次）
    - 轻量查询任务       → 单 Agent 模式（直接走原有 run_agent_stream）
    - 邮件/工单处理      → 单 Agent 模式
"""
from __future__ import annotations
import asyncio, json, uuid, re
from typing import AsyncGenerator, Dict, List, Any, Optional
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.tools import BaseTool
from langgraph.prebuilt import create_react_agent
from ..core.llm import get_llm
from .base_agent import AGENT_RECURSION_LIMIT, is_error_output

# ── 子 Agent 定义 ───────────────────────────────────────────────────────────────

AGENT_REGISTRY = {
    "cmdb_analyst": {
        "name": "CMDB链路分析",
        "icon": "🗺️",
        "description": "查询 CMDB 系统，分析设备链路和上下游依赖，评估业务影响范围",
        "color": "#3b82f6",  # blue
    },
    "root_cause": {
        "name": "根因分析",
        "icon": "🔍",
        "description": "通过 SSH 登录告警主机，查看系统资源、日志和服务状态，定位根因并给出解决方案",
        "color": "#10b981",  # green
    },
    "alert_correlation": {
        "name": "告警关联分析",
        "icon": "🔗",
        "description": "分析多个告警之间的关联关系，判断是否同一根因或级联故障",
        "color": "#f59e0b",  # amber
    },
    "aggregator": {
        "name": "综合汇总",
        "icon": "📋",
        "description": "综合所有子 Agent 的分析结果，生成统一的故障处理报告",
        "color": "#8b5cf6",  # purple
    },
}

# ── 系统 Prompt ─────────────────────────────────────────────────────────────────

CMDB_ANALYST_PROMPT = """你是一名专业的 IT 资产和链路分析专家，专注于 CMDB（配置管理数据库）查询与分析。

你的核心职责：
1. 根据告警中的 IP 地址或主机名，查询 CMDB 获取设备详细信息
2. 分析设备的链路拓扑，梳理上下游依赖关系
3. 评估故障设备对业务系统的影响范围
4. 识别潜在的级联故障风险

工作方法：
- 先用 cmdb_search_by_ip 或 cmdb_query_device 获取设备基本信息
- 再用 cmdb_get_topology 获取链路拓扑（上下游设备）
- 最后用 cmdb_get_business_impact 评估业务影响
- 输出结构化的影响范围报告

输出格式要求：
- 使用清晰的中文报告格式
- 突出关键信息：受影响服务、影响级别、是否需要上报
- 给出明确的影响范围结论"""

ROOT_CAUSE_PROMPT = """你是一名资深的 IT 故障排查专家，专注于系统性能问题诊断和根因分析。

你的核心职责：
1. 根据告警信息，登录告警主机进行深入诊断
2. 检查系统资源使用情况（CPU、内存、磁盘、网络）
3. 查看相关服务日志，分析错误原因
4. 检查告警服务的运行状态
5. 给出明确的根因判断和解决方案

工作方法：
- 优先使用只读命令（df, top, ps, tail, cat, netstat）进行诊断
- 按照"资源层→进程层→日志层"的顺序逐步排查
- 在执行危险命令前必须先分析确认
- 提供具体可操作的解决步骤

输出格式要求：
- 根因描述：清晰说明问题的直接原因
- 证据列表：列出支持根因判断的关键数据
- 解决方案：按优先级给出具体操作步骤（立即处理 / 短期优化 / 长期预防）"""

ALERT_CORRELATION_PROMPT = """你是一名告警分析专家，专注于识别告警之间的关联关系和级联故障。

你的核心职责：
1. 分析当前所有活跃告警，识别时间上的关联性
2. 判断多个告警是否来自同一根因（级联故障）
3. 确定故障蔓延路径和传播链路
4. 评估整体故障规模和影响

工作方法：
- 对比告警的发生时间，识别先后顺序
- 结合 CMDB 链路信息，判断是否存在依赖关系
- 区分根因告警和症状告警
- 给出统一的故障定性结论"""

AGGREGATOR_PROMPT = """你是一名高级 IT 运维总监，负责综合分析所有子系统的诊断报告，给出最终的故障处理决策。

你的职责：
1. 整合 CMDB 链路分析、根因分析等多路分析结论
2. 给出综合的故障定性和影响评估
3. 制定优先级排序的处理方案
4. 决定是否需要上报管理层

输出格式（严格按此结构）：
## 故障综合分析报告

**故障定性**: [一句话描述故障性质]
**影响级别**: P1/P2/P3/P4
**影响范围**: [受影响的业务系统和用户]

**根因结论**: [根因描述]

**处理方案**:
1. 立即处理（<30分钟）: [具体操作]
2. 短期修复（<2小时）: [具体操作]
3. 长期预防: [建议措施]

**是否需要上报**: 是/否，[上报对象和时间节点]"""


# ── 任务分析器（决策系统）──────────────────────────────────────────────────────

class TaskAnalyzer:
    """分析用户请求，决定启动几个子 Agent 以及启动哪些类型"""

    # 强告警信号词：出现这些词基本可确定是"故障/告警处理"场景。
    # 注意：刻意排除"分析/诊断/排查/处理/服务/数据库"等运维高频词，
    # 否则几乎任意一句正常请求都会被误判为告警，错误升级到多 Agent。
    STRONG_ALERT_KEYWORDS = [
        "告警", "报警", "alert", "故障", "宕机", "挂了", "down",
        "无法访问", "不可用", "不通", "崩溃", "crash",
        "连接池耗尽", "oom", "panic", "critical", "p1", "p2", "严重",
    ]

    # 多设备/级联告警关键词（在已确认告警场景下，进一步触发第 3 个 Agent）
    COMPLEX_KEYWORDS = [
        "多个", "批量", "全部", "所有", "级联", "关联", "同时", "一起",
        "多条", "几个", "批次", "多台", "整个集群",
    ]

    @classmethod
    def analyze(cls, message: str, mode: str, context: Dict = None) -> Dict:
        """
        分析任务，返回调度决策。

        设计原则（针对内网小模型）：默认走单 Agent，只有"明确的告警场景"
        才升级到多 Agent。判定告警场景的依据按可靠度排序：
          1) 结构化上下文 context.alert_id / alert_data（最可靠，如从告警面板触发）
          2) 消息中出现强告警信号词（STRONG_ALERT_KEYWORDS）

        Returns:
            {
              "strategy": "single" | "parallel",
              "agents": ["cmdb_analyst", "root_cause", ...],
              "reason": "决策理由",
              "complexity": "simple" | "moderate" | "complex"
            }
        """
        msg_lower = message.lower()
        context = context or {}
        alert_count = context.get("alert_count", 1)

        has_alert_context = bool(context.get("alert_id") or context.get("alert_data"))
        strong_score = sum(1 for kw in cls.STRONG_ALERT_KEYWORDS if kw in msg_lower)
        complex_score = sum(1 for kw in cls.COMPLEX_KEYWORDS if kw in msg_lower)

        # 仅在"确认是告警场景"时才并行：有结构化告警上下文，或命中强信号词。
        is_alert_scenario = has_alert_context or strong_score >= 1

        if is_alert_scenario:
            # 复杂告警（多设备/多条/级联）→ 3 个 Agent（增加告警关联分析）
            if complex_score >= 1 or alert_count > 1:
                return {
                    "strategy": "parallel",
                    "agents": ["cmdb_analyst", "root_cause", "alert_correlation"],
                    "reason": f"检测到复杂/级联告警场景（强信号={strong_score}, 复杂={complex_score}, 告警数={alert_count}），流水线启动 3 个子 Agent（链路+关联 → 根因）",
                    "complexity": "complex",
                }
            # 标准单点告警 → 2 个 Agent（链路分析 + 根因分析）
            return {
                "strategy": "parallel",
                "agents": ["cmdb_analyst", "root_cause"],
                "reason": f"检测到告警处理场景（强信号={strong_score}, 上下文={has_alert_context}），流水线启动 2 个子 Agent（链路 → 根因）",
                "complexity": "moderate",
            }

        # 其余情况（邮件、工单、普通查询、咨询等）一律单 Agent，简单可控。
        return {
            "strategy": "single",
            "agents": [],
            "reason": "非告警场景（邮件/工单/查询等），使用单 Agent 模式",
            "complexity": "simple",
        }


# ── SSE 事件构造 ────────────────────────────────────────────────────────────────

def _sse(type_: str, data: Any) -> str:
    return f"data: {json.dumps({'type': type_, 'data': data}, ensure_ascii=False)}\n\n"


# ── 子 Agent 流式执行 ────────────────────────────────────────────────────────────

async def _run_sub_agent(
    agent_id: str,
    session_id: str,
    message: str,
    tools: List[BaseTool],
    system_prompt: str,
    output_queue: asyncio.Queue,
) -> str:
    """运行单个子 Agent，将事件推入共享队列，返回最终输出文本（含关键工具证据）"""
    llm = get_llm(streaming=True)
    agent = create_react_agent(llm, tools)
    messages = [SystemMessage(content=system_prompt), HumanMessage(content=message)]
    full_output = ""
    evidence_lines: List[str] = []  # 收集工具调用的原始结果，供汇总 Agent 引用

    try:
        async for event in agent.astream_events(
            {"messages": messages},
            version="v2",
            # 关键修复：使用真实 session_id（而非 f"{session_id}_{agent_id}"），
            # 否则工具内部的 check_and_request_approval 无法在 _session_queues 中
            # 找到 SSE 队列，会把所有高危操作默认拒绝 → 多 Agent 下审批彻底失效。
            config={
                "configurable": {"session_id": session_id},
                "recursion_limit": AGENT_RECURSION_LIMIT,
            },
        ):
            kind = event.get("event", "")

            if kind == "on_chat_model_stream":
                chunk = event.get("data", {}).get("chunk")
                if chunk and hasattr(chunk, "content") and chunk.content:
                    full_output += chunk.content
                    await output_queue.put(_sse("text_delta", {
                        "agent_id": agent_id,
                        "content": chunk.content,
                    }))

            elif kind == "on_tool_start":
                name = event.get("name", "")
                inp = event.get("data", {}).get("input", {})
                run_id = event.get("run_id", str(uuid.uuid4()))
                await output_queue.put(_sse("tool_start", {
                    "agent_id": agent_id,
                    "tool_name": name,
                    "args": inp,
                    "tool_call_id": run_id,
                }))

            elif kind == "on_tool_end":
                run_id = event.get("run_id", "")
                name = event.get("name", "")
                output = event.get("data", {}).get("output", "")
                is_error = is_error_output(output)
                # 记录工具证据：汇总 Agent 仅依赖文字结论会丢失诊断数据，
                # 这里把每次工具调用的原始返回（截断）留存，拼进最终结果。
                evidence_lines.append(f"[工具 {name}] {str(output)[:800]}")
                await output_queue.put(_sse("tool_result", {
                    "agent_id": agent_id,
                    "tool_call_id": run_id,
                    "result": str(output)[:2000],
                    "error": is_error,
                }))

    except Exception as e:
        await output_queue.put(_sse("agent_error", {
            "agent_id": agent_id,
            "message": str(e),
        }))
        full_output = f"[执行错误: {str(e)}]"

    # 把工具证据附加到文字结论之后，作为子 Agent 的完整产物返回给汇总 Agent
    if evidence_lines:
        evidence_block = "\n".join(evidence_lines)
        return f"{full_output}\n\n【关键工具证据】\n{evidence_block}"
    return full_output


# ── 汇总 Agent ──────────────────────────────────────────────────────────────────

async def _run_aggregator(
    session_id: str,
    original_message: str,
    sub_results: Dict[str, str],
    output_queue: asyncio.Queue,
) -> None:
    """汇总所有子 Agent 的结论，生成最终报告"""
    llm = get_llm(streaming=True)

    # 构建汇总上下文
    context_parts = [f"原始任务：{original_message}\n\n--- 各子Agent分析结果 ---"]
    for agent_id, result in sub_results.items():
        agent_info = AGENT_REGISTRY.get(agent_id, {})
        context_parts.append(
            f"\n【{agent_info.get('name', agent_id)}】分析结果：\n{result}"
        )
    context = "\n".join(context_parts)

    summary_msg = f"{context}\n\n请根据以上各子Agent的分析，生成综合故障处理报告。"
    messages = [SystemMessage(content=AGGREGATOR_PROMPT), HumanMessage(content=summary_msg)]

    # 通知汇总开始
    await output_queue.put(_sse("agent_start", {
        "agent_id": "aggregator",
        **AGENT_REGISTRY["aggregator"],
    }))

    try:
        async for event in llm.astream_events(
            messages,
            version="v2",
        ):
            kind = event.get("event", "")
            if kind == "on_chat_model_stream":
                chunk = event.get("data", {}).get("chunk")
                if chunk and hasattr(chunk, "content") and chunk.content:
                    await output_queue.put(_sse("text_delta", {
                        "agent_id": "aggregator",
                        "content": chunk.content,
                    }))
    except Exception as e:
        await output_queue.put(_sse("agent_error", {
            "agent_id": "aggregator",
            "message": str(e),
        }))

    await output_queue.put(_sse("agent_done", {
        "agent_id": "aggregator",
        "summary": "综合报告已生成",
    }))


# ── 主调度器入口 ────────────────────────────────────────────────────────────────

async def run_orchestrated_agents(
    session_id: str,
    user_message: str,
    mode: str,
    all_tools: List[BaseTool],
    context: Dict = None,
) -> AsyncGenerator[str, None]:
    """
    多 Agent 并行调度主入口。
    根据任务分析决定策略：
      - 单 Agent：直接走原有流程
      - 并行 Agent：并发启动多个子 Agent，再汇总
    """
    from .base_agent import run_agent_stream

    context = context or {}
    decision = TaskAnalyzer.analyze(user_message, mode, context)

    # ── 单 Agent 模式 ─────────────────────────────────────────────────────────
    if decision["strategy"] == "single":
        # 告知前端使用单 Agent 模式
        yield _sse("orchestration_plan", {
            "strategy": "single",
            "reason": decision["reason"],
            "complexity": decision["complexity"],
        })
        async for chunk in run_agent_stream(session_id, user_message, mode, all_tools):
            yield chunk
        return

    # ── 并行 Agent 模式 ───────────────────────────────────────────────────────
    agent_ids = decision["agents"]

    # 1. 发布调度计划
    plan_agents = [
        {"agent_id": aid, **AGENT_REGISTRY.get(aid, {"name": aid, "description": ""})}
        for aid in agent_ids
    ]
    yield _sse("orchestration_plan", {
        "strategy": "parallel",
        "reason": decision["reason"],
        "complexity": decision["complexity"],
        "agents": plan_agents,
    })

    # 2. 为每个子 Agent 选择工具和 Prompt
    def _get_agent_config(agent_id: str):
        """按 agent_id 返回 (tools, system_prompt, task_message)"""
        # 按工具名分类
        cmdb_tool_names = {"cmdb_query_device", "cmdb_get_topology",
                           "cmdb_search_by_ip", "cmdb_get_business_impact"}
        ssh_tool_names = {"ssh_exec", "check_system_resources",
                          "check_service_status", "get_recent_logs", "ping_host"}
        alert_tool_names = {"get_alerts", "get_alert_detail", "acknowledge_alert"}

        if agent_id == "cmdb_analyst":
            tools = [t for t in all_tools if t.name in cmdb_tool_names]
            prompt = CMDB_ANALYST_PROMPT
            # CMDB Agent 聚焦在影响范围分析
            task = f"""请分析以下告警/任务，重点查询 CMDB 系统分析链路依赖和业务影响范围：

{user_message}

请按以下步骤操作：
1. 提取告警中的 IP 地址或主机名
2. 查询 CMDB 获取设备基本信息
3. 获取设备的链路拓扑（上下游依赖）
4. 评估业务影响范围
5. 输出结构化的影响范围报告"""

        elif agent_id == "root_cause":
            tools = [t for t in all_tools if t.name in ssh_tool_names | alert_tool_names]
            prompt = ROOT_CAUSE_PROMPT
            # 根因 Agent 聚焦在诊断和解决
            task = f"""请分析以下告警/任务，重点通过系统诊断找到根因并给出解决方案：

{user_message}

请按以下步骤操作：
1. 分析告警症状，判断可能的根因方向
2. 登录相关主机检查系统资源状况
3. 查看相关服务和日志
4. 确定根因，给出具体解决步骤"""

        elif agent_id == "alert_correlation":
            tools = [t for t in all_tools if t.name in alert_tool_names | cmdb_tool_names]
            prompt = ALERT_CORRELATION_PROMPT
            task = f"""请分析当前所有活跃告警，识别告警之间的关联关系：

{user_message}

请按以下步骤操作：
1. 获取当前所有活跃告警列表
2. 按时间顺序排列，分析发生先后
3. 结合设备链路关系，判断是否存在级联故障
4. 给出统一的故障定性结论"""

        else:
            tools = all_tools
            prompt = "你是一名 IT 运维专家，请分析用户的任务并给出专业建议。"
            task = user_message

        return tools, prompt, task

    # 3. 分波次流水线执行：
    #    第一波（链路分析 / 告警关联）并行跑，其结论作为"证据"注入第二波（根因分析）。
    #    相比原先全量 fan-out 盲跑再汇总，根因 Agent 能带着拓扑与关联证据登机排查：
    #    不再重复查询 CMDB，小模型的排查方向也更聚焦。
    output_queue: asyncio.Queue = asyncio.Queue()
    sub_results: Dict[str, str] = {}
    sub_results_lock = asyncio.Lock()

    async def _run_one_agent(agent_id: str, evidence: str = ""):
        tools, prompt, task = _get_agent_config(agent_id)
        if evidence:
            task = (f"{task}\n\n【前序 Agent 已获取的证据（可直接引用，不要重复查询）】\n{evidence}")
        agent_info = AGENT_REGISTRY.get(agent_id, {"name": agent_id, "description": ""})

        # 通知 Agent 启动
        await output_queue.put(_sse("agent_start", {
            "agent_id": agent_id,
            **agent_info,
        }))

        result = await _run_sub_agent(
            agent_id=agent_id,
            session_id=session_id,
            message=task,
            tools=tools,
            system_prompt=prompt,
            output_queue=output_queue,
        )

        # 通知 Agent 完成
        await output_queue.put(_sse("agent_done", {
            "agent_id": agent_id,
            "summary": result[:500] if result else "分析完成",
        }))

        async with sub_results_lock:
            sub_results[agent_id] = result

    # 4. 波次运行器：并行启动一个波次的子 Agent，实时转发 SSE 事件直至全部完成
    async def _run_wave(wave_ids: List[str], evidence: str = ""):
        if not wave_ids:
            return
        tasks = [asyncio.create_task(_run_one_agent(aid, evidence)) for aid in wave_ids]
        while True:
            try:
                item = await asyncio.wait_for(output_queue.get(), timeout=0.1)
                yield item
            except asyncio.TimeoutError:
                if all(t.done() for t in tasks):
                    # 队列排空
                    while not output_queue.empty():
                        yield output_queue.get_nowait()
                    break
        await asyncio.gather(*tasks, return_exceptions=True)

    # 第一波：链路分析 + 告警关联（并行）；第二波：根因分析（携带第一波证据）
    wave1_ids = [aid for aid in agent_ids if aid != "root_cause"]
    wave2_ids = [aid for aid in agent_ids if aid == "root_cause"]

    async for event in _run_wave(wave1_ids):
        yield event

    # 汇集第一波结论作为证据（每个 Agent 截断，避免撑爆小模型上下文）
    evidence_parts: List[str] = []
    for aid in wave1_ids:
        result = sub_results.get(aid, "")
        if result:
            name = AGENT_REGISTRY.get(aid, {}).get("name", aid)
            evidence_parts.append(f"◆ 来自「{name}」：\n{result[:1500]}")
    wave1_evidence = "\n\n".join(evidence_parts)

    async for event in _run_wave(wave2_ids, wave1_evidence):
        yield event

    # 5. 启动汇总 Agent（直接 await，同步执行，输出到专用队列再 yield）
    agg_queue: asyncio.Queue = asyncio.Queue()
    await _run_aggregator(
        session_id=session_id,
        original_message=user_message,
        sub_results=sub_results,
        output_queue=agg_queue,
    )

    # 将汇总队列中的所有事件 yield 出去
    while not agg_queue.empty():
        yield agg_queue.get_nowait()

    # 6. 发送最终完成事件
    yield _sse("orchestration_done", {
        "agents_completed": list(sub_results.keys()) + ["aggregator"],
        "total_agents": len(agent_ids) + 1,
    })
    yield _sse("done", {})
