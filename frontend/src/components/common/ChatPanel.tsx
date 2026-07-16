import { useState, useRef, useEffect, useCallback } from 'react'
import { useParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, Square, PanelLeft, PanelRight, Wrench, Shield, Bot } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { sendChatMessage, createEventStream } from '@/utils/api'
import { genId, cn } from '@/utils/helpers'
import type { ChatMessage, ToolCall, ApprovalRequest } from '@/types'
import MessageBubble from './MessageBubble'
import ToolCallCard from './ToolCallCard'
import WelcomeScreen from './WelcomeScreen'
import MultiAgentPanel from './MultiAgentPanel'

export default function ChatPanel() {
  const { sessionId: urlSessionId } = useParams()
  const [input, setInput] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const stopStreamRef = useRef<(() => void) | null>(null)

  const {
    mode,
    sessions,
    activeSessionId,
    setActiveSession,
    addMessage,
    updateMessage,
    appendMessageContent,
    updateSessionTitle,
    setAgentState,
    addApproval,
    agentState,
    setSidebarOpen,
    sidebarOpen,
    backendConnected,
    rightPanelOpen,
    setRightPanelOpen,
    orchestration,
    initOrchestration,
    startSubAgent,
    appendSubAgentContent,
    addSubAgentToolCall,
    updateSubAgentToolCall,
    completeSubAgent,
    appendAggregatorContent,
    finishOrchestration,
    resetOrchestration,
  } = useAppStore()

  // 确定当前活跃会话
  const currentSessionId = urlSessionId || activeSessionId
  const currentSession = sessions.find((s) => s.id === currentSessionId)
  const messages = currentSession?.messages || []

  useEffect(() => {
    if (urlSessionId && urlSessionId !== activeSessionId) {
      setActiveSession(urlSessionId)
    }
  }, [urlSessionId])

  // 自动滚动到底部
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, messages[messages.length - 1]?.content])

  // 自适应 textarea 高度
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 160)}px`
    }
  }, [input])

  const handleSend = useCallback(async () => {
    if (!input.trim() || isStreaming || !currentSessionId) return
    if (!backendConnected) {
      addMessage(currentSessionId, {
        id: genId('msg'),
        role: 'assistant',
        content: '⚠️ 后端服务未连接，请稍候或检查服务状态。',
        timestamp: Date.now(),
      })
      return
    }

    const userMsg: ChatMessage = {
      id: genId('msg'),
      role: 'user',
      content: input.trim(),
      timestamp: Date.now(),
    }
    addMessage(currentSessionId, userMsg)
    setInput('')

    // 自动生成会话标题：第一条用户消息时，从内容中提取标题
    if (currentSession && currentSession.messages.length === 0) {
      const titleText = userMsg.content.replace(/\n/g, ' ').trim()
      const title = titleText.length > 20 ? titleText.slice(0, 20) + '...' : titleText
      updateSessionTitle(currentSessionId, title)
    }

    // 创建占位 assistant 消息
    const assistantMsgId = genId('msg')
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      streaming: true,
    }
    addMessage(currentSessionId, assistantMsg)
    setIsStreaming(true)
    setAgentState({ status: 'thinking', sessionId: currentSessionId })
    resetOrchestration()  // 重置上一次的多 Agent 状态

    try {
      // 发送消息启动 Agent
      await sendChatMessage({
        sessionId: currentSessionId,
        message: userMsg.content,
        mode,
      })

      // 建立 SSE 流式接收
      const stopFn = createEventStream(
        currentSessionId,
        (event) => {
          if (event.type === 'orchestration_plan') {
            // 多 Agent 调度计划
            const plan = event.data as any
            if (plan.strategy === 'parallel') {
              initOrchestration(plan)
            }
          } else if (event.type === 'agent_start') {
            // 子 Agent 启动
            const d = event.data as any
            startSubAgent(d.agent_id, d)
          } else if (event.type === 'text_delta') {
            const delta = (event.data as any).content || ''
            const agentId = (event.data as any).agent_id
            if (agentId && agentId !== 'aggregator') {
              // 子 Agent 的文本输出
              appendSubAgentContent(agentId, delta)
            } else if (agentId === 'aggregator') {
              // 汇总 Agent 的文本输出
              appendAggregatorContent(delta)
            } else {
              // 单 Agent 模式的文本输出
              appendMessageContent(currentSessionId, assistantMsgId, delta)
            }
          } else if (event.type === 'tool_start') {
            const d = event.data as any
            const agentId = d.agent_id
            setAgentState({
              status: 'using_tool',
              currentToolName: d.tool_name,
              currentToolArgs: JSON.stringify(d.args),
            })
            const toolCall: ToolCall = {
              id: d.tool_call_id || genId('tc'),
              name: d.tool_name,
              args: d.args || {},
              status: 'running',
              startTime: Date.now(),
            }
            if (agentId) {
              // 多 Agent 模式：将工具调用添加到对应的子 Agent
              addSubAgentToolCall(agentId, toolCall)
            } else {
              // 单 Agent 模式
              updateMessage(currentSessionId, assistantMsgId, {
                toolCalls: [
                  ...(currentSession?.messages.find((m) => m.id === assistantMsgId)?.toolCalls || []),
                  toolCall,
                ],
              })
            }
          } else if (event.type === 'tool_result') {
            const d = event.data as any
            const agentId = d.agent_id
            if (agentId) {
              // 多 Agent 模式：更新对应子 Agent 的工具调用
              updateSubAgentToolCall(agentId, d.tool_call_id, {
                result: d.result,
                status: d.error ? ('error' as const) : ('success' as const),
                endTime: Date.now(),
              })
            } else {
              // 单 Agent 模式
              const msgs = useAppStore.getState().sessions.find((s) => s.id === currentSessionId)?.messages
              const aMsg = msgs?.find((m) => m.id === assistantMsgId)
              if (aMsg?.toolCalls) {
                const updatedToolCalls = aMsg.toolCalls.map((tc) =>
                  tc.id === d.tool_call_id
                    ? {
                        ...tc,
                        result: d.result,
                        status: d.error ? ('error' as const) : ('success' as const),
                        endTime: Date.now(),
                      }
                    : tc
                )
                updateMessage(currentSessionId, assistantMsgId, { toolCalls: updatedToolCalls })
              }
            }
            setAgentState({ status: 'thinking' })
          } else if (event.type === 'agent_done') {
            // 子 Agent 完成
            const d = event.data as any
            completeSubAgent(d.agent_id, d.summary)
          } else if (event.type === 'orchestration_done') {
            // 所有 Agent 并行完成
            const d = event.data as any
            finishOrchestration(d.total_agents || 0)
          } else if (event.type === 'approval_required') {
            const d = event.data as any
            const approval: ApprovalRequest = d as ApprovalRequest
            addApproval(approval)
            updateMessage(currentSessionId, assistantMsgId, {
              requireApproval: true,
              approvalData: approval,
            })
            setAgentState({ status: 'awaiting_approval' })
          } else if (event.type === 'done') {
            updateMessage(currentSessionId, assistantMsgId, { streaming: false })
            setIsStreaming(false)
            setAgentState({ status: 'idle', currentToolName: undefined })
          } else if (event.type === 'error') {
            const d = event.data as any
            updateMessage(currentSessionId, assistantMsgId, {
              content: `❌ 发生错误: ${d.message || '未知错误'}`,
              streaming: false,
            })
            setIsStreaming(false)
            setAgentState({ status: 'error' })
          }
        },
        () => {
          updateMessage(currentSessionId, assistantMsgId, { streaming: false })
          setIsStreaming(false)
          setAgentState({ status: 'idle', currentToolName: undefined })
        },
        (err) => {
          updateMessage(currentSessionId, assistantMsgId, {
            content: `❌ 连接错误: ${err.message}`,
            streaming: false,
          })
          setIsStreaming(false)
          setAgentState({ status: 'error' })
        }
      )
      stopStreamRef.current = stopFn
    } catch (err: any) {
      updateMessage(currentSessionId, assistantMsgId, {
        content: `❌ 请求失败: ${err?.response?.data?.detail || err.message}`,
        streaming: false,
      })
      setIsStreaming(false)
      setAgentState({ status: 'error' })
    }
  }, [input, isStreaming, currentSessionId, mode, backendConnected])

  function handleStop() {
    stopStreamRef.current?.()
    stopStreamRef.current = null
    setIsStreaming(false)
    setAgentState({ status: 'idle' })
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="flex flex-col h-full bg-bg-primary">
      {/* 顶部栏 */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-bg-border/70 bg-bg-primary/80 backdrop-blur-sm shrink-0">
        {!sidebarOpen && (
          <button
            onClick={() => setSidebarOpen(true)}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
          >
            <PanelLeft size={15} />
          </button>
        )}
        <div className="flex items-center gap-1.5">
          {mode === 'ops' ? (
            <Wrench size={13} className="text-accent-blue" />
          ) : (
            <Shield size={13} className="text-accent-green" />
          )}
          <span className="text-sm font-medium text-text-primary">
            {currentSession?.title || (mode === 'ops' ? '运维助手' : '值班助手')}
          </span>
        </div>
        <div className="flex-1" />
        <span className="text-xs text-text-muted">
          {messages.length} 条消息
        </span>
        {!rightPanelOpen && (
          <button
            onClick={() => setRightPanelOpen(true)}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
            title="展开运维面板"
          >
            <PanelRight size={15} />
          </button>
        )}
      </div>

      {/* 消息列表（居中限宽栏，贴合 Claude 桌面版阅读体验） */}
      <div className="flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="h-full max-w-3xl mx-auto px-6">
            <WelcomeScreen mode={mode} onSend={(text) => { setInput(text); setTimeout(handleSend, 50) }} />
          </div>
        ) : (
          <div className="max-w-3xl mx-auto w-full px-6 py-5 space-y-5">
            {messages.map((msg, idx) => (
            <div key={msg.id}>
              <MessageBubble message={msg} />
              {/* 单 Agent 工具调用卡片 */}
              {msg.toolCalls && msg.toolCalls.length > 0 && (
                <div className="mt-2 space-y-1.5 ml-[38px]">
                  {msg.toolCalls.map((tc) => (
                    <ToolCallCard key={tc.id} toolCall={tc} />
                  ))}
                </div>
              )}
              {/* 多 Agent 并行面板（显示在最后一条 assistant 消息后，持续到下次对话重置） */}
              {msg.role === 'assistant'
                && idx === messages.length - 1
                && orchestration
                && orchestration.strategy === 'parallel' && (
                <div className="ml-0 mt-2">
                  <MultiAgentPanel orchestration={orchestration} />
                </div>
              )}
            </div>
          ))}
            {/* 流式加载指示 */}
            {isStreaming && agentState.status === 'thinking' && (
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-accent-blue flex items-center justify-center shrink-0 shadow-sm">
                  <Bot size={14} className="text-white" />
                </div>
                <div className="flex gap-1 items-center">
                  <div className="loading-dot w-1.5 h-1.5 bg-text-muted rounded-full" />
                  <div className="loading-dot w-1.5 h-1.5 bg-text-muted rounded-full" />
                  <div className="loading-dot w-1.5 h-1.5 bg-text-muted rounded-full" />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* 输入区域（浮层卡片，与消息列同宽居中） */}
      <div className="px-6 pb-4 pt-1 shrink-0">
        <div className="max-w-3xl mx-auto">
        <div className={cn(
          'flex items-end gap-2 bg-bg-card border rounded-2xl px-4 py-3 transition-all shadow-[0_2px_16px_rgba(42,40,35,0.07)]',
          isStreaming ? 'border-accent-blue/40' : 'border-bg-border hover:border-accent-blue/25 focus-within:border-accent-blue/50 focus-within:shadow-[0_4px_20px_rgba(201,100,66,0.10)]'
        )}>
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              mode === 'ops'
                ? '描述运维任务，如：检查今天的待办邮件并分析处理优先级...'
                : '描述值班任务，如：分析最新告警并登录服务器排查故障...'
            }
            rows={1}
            disabled={isStreaming && agentState.status !== 'awaiting_approval'}
            className="flex-1 bg-transparent text-sm text-text-primary placeholder:text-text-muted resize-none outline-none leading-6 max-h-40 disabled:opacity-60"
          />
          <div className="flex items-center gap-1 shrink-0 mb-0.5">
            {isStreaming ? (
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={handleStop}
                className="w-8 h-8 flex items-center justify-center rounded-xl bg-accent-red/20 border border-accent-red/40 text-accent-red hover:bg-accent-red/30 transition-colors"
              >
                <Square size={13} fill="currentColor" />
              </motion.button>
            ) : (
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={handleSend}
                disabled={!input.trim()}
                className={cn(
                  'w-8 h-8 flex items-center justify-center rounded-xl transition-colors',
                  input.trim()
                    ? 'bg-accent-blue text-white hover:bg-accent-blue/80'
                    : 'bg-bg-hover text-text-muted cursor-not-allowed'
                )}
              >
                <Send size={13} />
              </motion.button>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between mt-1.5 px-1">
          <span className="text-[10px] text-text-muted">
            Enter 发送 · Shift+Enter 换行
          </span>
          <span className="text-[10px] text-text-muted">
            {input.length > 0 && `${input.length} 字`}
          </span>
        </div>
        </div>
      </div>
    </div>
  )
}
