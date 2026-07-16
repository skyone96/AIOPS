import { useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle2, Loader2, AlertCircle, Clock, ChevronDown, ChevronRight, Wrench } from 'lucide-react'
import { cn } from '@/utils/helpers'
import type { SubAgentState, OrchestrationState } from '@/types'
import ToolCallCard from './ToolCallCard'
import ReactMarkdown from 'react-markdown'

// ── 子 Agent 卡片 ──────────────────────────────────────────────────────────────
interface SubAgentCardProps {
  agent: SubAgentState
  defaultOpen?: boolean
}

function SubAgentCard({ agent, defaultOpen = true }: SubAgentCardProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  const isOpen = true  // 始终展开，可扩展为折叠控制

  const statusIcon = {
    pending: <Clock size={13} className="text-text-muted" />,
    running: <Loader2 size={13} className="text-accent-blue animate-spin" />,
    done:    <CheckCircle2 size={13} className="text-accent-green" />,
    error:   <AlertCircle size={13} className="text-accent-red" />,
  }[agent.status]

  const statusLabel = {
    pending: '等待中',
    running: '分析中...',
    done: '已完成',
    error: '出错',
  }[agent.status]

  const agentColor = agent.info.color || '#C96442'

  // 自动滚动到底部
  useEffect(() => {
    if (agent.status === 'running' && contentRef.current) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight
    }
  }, [agent.content])

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="rounded-xl border border-bg-border bg-bg-card overflow-hidden"
    >
      {/* 卡片头部 */}
      <div
        className="flex items-center gap-2.5 px-3 py-2.5 border-b border-bg-border"
        style={{ borderLeftWidth: 3, borderLeftColor: agentColor, borderLeftStyle: 'solid' }}
      >
        <span className="text-base">{agent.info.icon || '🤖'}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-text-primary truncate">
              {agent.info.name}
            </span>
            {agent.status === 'running' && (
              <motion.span
                animate={{ opacity: [1, 0.4, 1] }}
                transition={{ repeat: Infinity, duration: 1.5 }}
                className="text-[10px] font-medium px-1.5 py-0.5 rounded-full"
                style={{ backgroundColor: `${agentColor}20`, color: agentColor }}
              >
                运行中
              </motion.span>
            )}
            {agent.status === 'done' && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-accent-green/15 text-accent-green">
                完成
              </span>
            )}
          </div>
          <p className="text-[10px] text-text-muted mt-0.5 truncate">{agent.info.description}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {statusIcon}
          <span className="text-[10px] text-text-muted">{statusLabel}</span>
          {agent.endTime && agent.startTime && (
            <span className="text-[10px] text-text-muted ml-1">
              {((agent.endTime - agent.startTime) / 1000).toFixed(1)}s
            </span>
          )}
        </div>
      </div>

      {/* 工具调用区 */}
      {agent.toolCalls.length > 0 && (
        <div className="px-3 pt-2 pb-1 space-y-1 border-b border-bg-border/50">
          {agent.toolCalls.map((tc) => (
            <ToolCallCard key={tc.id} toolCall={tc} compact />
          ))}
        </div>
      )}

      {/* 文本输出区 */}
      {agent.content && (
        <div
          ref={contentRef}
          className="px-3 py-2.5 text-xs text-text-secondary leading-relaxed max-h-48 overflow-y-auto scrollbar-thin"
        >
          <div className="prose prose-sm max-w-none text-text-secondary">
            <ReactMarkdown>{agent.content}</ReactMarkdown>
          </div>
        </div>
      )}

      {/* 等待中的骨架动画 */}
      {agent.status === 'pending' && (
        <div className="px-3 py-3 space-y-1.5">
          {[80, 60, 40].map((w, i) => (
            <motion.div
              key={i}
              animate={{ opacity: [0.3, 0.7, 0.3] }}
              transition={{ repeat: Infinity, duration: 1.5, delay: i * 0.2 }}
              className="h-2 rounded-full bg-bg-border"
              style={{ width: `${w}%` }}
            />
          ))}
        </div>
      )}
    </motion.div>
  )
}


// ── 进度概览条 ──────────────────────────────────────────────────────────────────
interface ProgressBarProps {
  completed: number
  total: number
  active: boolean
}

function ProgressBar({ completed, total, active }: ProgressBarProps) {
  const pct = total > 0 ? (completed / total) * 100 : 0
  return (
    <div className="w-full h-1 bg-bg-border rounded-full overflow-hidden">
      <motion.div
        className="h-full rounded-full"
        style={{ background: 'linear-gradient(90deg, #C96442, #9277B8)' }}
        initial={{ width: 0 }}
        animate={{ width: `${active ? Math.min(pct + 5, 95) : 100}%` }}
        transition={{ duration: 0.5 }}
      />
    </div>
  )
}


// ── 汇总结果区 ──────────────────────────────────────────────────────────────────
interface AggregatorPanelProps {
  content: string
  done: boolean
}

function AggregatorPanel({ content, done }: AggregatorPanelProps) {
  if (!content) return null
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-accent-purple/30 bg-accent-purple/5 overflow-hidden"
    >
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-accent-purple/20">
        <span className="text-base">📋</span>
        <span className="text-xs font-semibold text-accent-purple">综合分析报告</span>
        {!done && <Loader2 size={11} className="text-accent-purple animate-spin ml-auto" />}
        {done && <CheckCircle2 size={11} className="text-accent-green ml-auto" />}
      </div>
      <div className="px-3 py-2.5 text-xs text-text-secondary leading-relaxed max-h-64 overflow-y-auto scrollbar-thin">
        <div className="prose prose-sm prose-invert max-w-none text-text-secondary">
          <ReactMarkdown>{content}</ReactMarkdown>
        </div>
      </div>
    </motion.div>
  )
}


// ── 主面板组件 ──────────────────────────────────────────────────────────────────
interface MultiAgentPanelProps {
  orchestration: OrchestrationState
}

export default function MultiAgentPanel({ orchestration }: MultiAgentPanelProps) {
  const {
    strategy, complexity, reason,
    subAgents, aggregatorContent, aggregatorDone,
    active, completedAgents, totalAgents,
  } = orchestration

  const complexityLabel = {
    simple: '轻量',
    moderate: '标准',
    complex: '复杂',
  }[complexity]

  const complexityColor = {
    simple: 'text-accent-green bg-accent-green/10',
    moderate: 'text-accent-blue bg-accent-blue/10',
    complex: 'text-accent-amber bg-amber-500/10',
  }[complexity]

  // 只有真正的并行模式才展示面板
  if (strategy === 'single') return null

  return (
    <div className="mt-3 space-y-2.5">
      {/* 调度信息头部 */}
      <div className="flex items-center gap-2 px-1">
        <div className="flex items-center gap-1.5">
          {/* 多 Agent 图标 */}
          <div className="flex -space-x-1">
            {subAgents.slice(0, 3).map((a, i) => (
              <div
                key={a.agentId}
                className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] border border-bg-primary"
                style={{ backgroundColor: a.info.color || '#C96442', zIndex: 10 - i }}
              >
                {a.info.icon || '🤖'}
              </div>
            ))}
          </div>
          <span className="text-[11px] font-medium text-text-secondary">
            {subAgents.length} 个 Agent 并行分析
          </span>
        </div>
        <span className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded-full', complexityColor)}>
          {complexityLabel}
        </span>
        <div className="flex-1" />
        <span className="text-[10px] text-text-muted">
          {completedAgents}/{totalAgents} 已完成
        </span>
      </div>

      {/* 进度条 */}
      <ProgressBar completed={completedAgents} total={totalAgents} active={active} />

      {/* 子 Agent 卡片网格 */}
      <div className={cn(
        'grid gap-2',
        subAgents.length >= 2 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
      )}>
        <AnimatePresence>
          {subAgents.map((agent) => (
            <SubAgentCard key={agent.agentId} agent={agent} />
          ))}
        </AnimatePresence>
      </div>

      {/* 汇总报告 */}
      <AggregatorPanel content={aggregatorContent} done={aggregatorDone} />
    </div>
  )
}
