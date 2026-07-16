import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, formatDistance } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import type { AlertSeverity, TicketPriority, AgentStatus } from '@/types'

/** Tailwind class merger */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** 格式化时间戳 */
export function formatTime(timestamp: number, pattern = 'MM-dd HH:mm'): string {
  return format(new Date(timestamp), pattern)
}

/** 相对时间 */
export function timeAgo(timestamp: number): string {
  return formatDistance(new Date(timestamp), new Date(), {
    addSuffix: true,
    locale: zhCN,
  })
}

/** 生成 ID */
export function genId(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/** 告警级别颜色 */
export function alertSeverityColor(severity: AlertSeverity): string {
  switch (severity) {
    case 'critical':
      return 'text-red-400 bg-red-400/10 border-red-400/30'
    case 'high':
      return 'text-orange-400 bg-orange-400/10 border-orange-400/30'
    case 'medium':
      return 'text-yellow-400 bg-yellow-400/10 border-yellow-400/30'
    case 'low':
      return 'text-blue-400 bg-blue-400/10 border-blue-400/30'
    case 'info':
      return 'text-gray-400 bg-gray-400/10 border-gray-400/30'
    default:
      return 'text-gray-400 bg-gray-400/10 border-gray-400/30'
  }
}

/** 告警级别文本 */
export function alertSeverityLabel(severity: AlertSeverity): string {
  const map: Record<AlertSeverity, string> = {
    critical: '严重',
    high: '高',
    medium: '中',
    low: '低',
    info: '信息',
  }
  return map[severity] || severity
}

/** 工单优先级颜色 */
export function ticketPriorityColor(priority: TicketPriority): string {
  switch (priority) {
    case 'critical':
      return 'text-red-400'
    case 'high':
      return 'text-orange-400'
    case 'medium':
      return 'text-yellow-400'
    case 'low':
      return 'text-blue-400'
    default:
      return 'text-gray-400'
  }
}

/** Agent 状态文本 */
export function agentStatusLabel(status: AgentStatus): string {
  const map: Record<AgentStatus, string> = {
    idle: '就绪',
    thinking: '思考中...',
    using_tool: '执行工具...',
    awaiting_approval: '等待审批',
    error: '发生错误',
  }
  return map[status] || status
}

/** Agent 状态颜色 */
export function agentStatusColor(status: AgentStatus): string {
  switch (status) {
    case 'idle':
      return 'text-accent-green'
    case 'thinking':
    case 'using_tool':
      return 'text-accent-blue'
    case 'awaiting_approval':
      return 'text-accent-yellow'
    case 'error':
      return 'text-accent-red'
    default:
      return 'text-text-secondary'
  }
}

/** 截断长文字 */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  return text.slice(0, maxLength) + '...'
}

/** 延时 Promise */
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** 高亮关键字 */
export function highlightKeyword(text: string, keyword: string): string {
  if (!keyword) return text
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.replace(
    new RegExp(`(${escaped})`, 'gi'),
    '<mark class="bg-accent-yellow/30 text-accent-yellow rounded px-0.5">$1</mark>'
  )
}
