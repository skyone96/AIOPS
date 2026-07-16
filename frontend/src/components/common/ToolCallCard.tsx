import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Terminal, Mail, Ticket, AlertTriangle, Server, ChevronDown, ChevronUp,
  CheckCircle, XCircle, Loader2, Clock
} from 'lucide-react'
import { cn } from '@/utils/helpers'
import type { ToolCall } from '@/types'

interface Props {
  toolCall: ToolCall
  compact?: boolean
}

const TOOL_ICONS: Record<string, React.ReactNode> = {
  ssh_exec: <Terminal size={12} />,
  read_emails: <Mail size={12} />,
  send_email: <Mail size={12} />,
  get_tickets: <Ticket size={12} />,
  update_ticket: <Ticket size={12} />,
  submit_change: <Ticket size={12} />,
  get_alerts: <AlertTriangle size={12} />,
  get_host_info: <Server size={12} />,
  ping_host: <Server size={12} />,
  cmdb_query_device: <Server size={12} />,
  cmdb_get_topology: <Server size={12} />,
  cmdb_search_by_ip: <Server size={12} />,
  cmdb_get_business_impact: <AlertTriangle size={12} />,
}

const TOOL_LABELS: Record<string, string> = {
  ssh_exec: 'SSH 执行命令',
  read_emails: '读取邮件',
  send_email: '发送邮件',
  get_tickets: '获取工单',
  update_ticket: '更新工单',
  submit_change: '提交变更申请',
  get_alerts: '获取告警',
  get_host_info: '查询主机信息',
  ping_host: 'Ping 主机',
  analyze_email: '分析邮件内容',
  get_alert_detail: '获取告警详情',
  diagnose_alert: '告警诊断',
  cmdb_query_device: 'CMDB 查询设备',
  cmdb_get_topology: 'CMDB 链路拓扑',
  cmdb_search_by_ip: 'CMDB IP 搜索',
  cmdb_get_business_impact: 'CMDB 业务影响评估',
  check_system_resources: '检查系统资源',
  check_service_status: '检查服务状态',
  get_recent_logs: '获取系统日志',
}

export default function ToolCallCard({ toolCall, compact = false }: Props) {
  const [expanded, setExpanded] = useState(false)

  const icon = TOOL_ICONS[toolCall.name] || <Terminal size={12} />
  const label = TOOL_LABELS[toolCall.name] || toolCall.name
  const duration =
    toolCall.startTime && toolCall.endTime
      ? `${((toolCall.endTime - toolCall.startTime) / 1000).toFixed(1)}s`
      : null

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        'tool-card cursor-pointer',
        toolCall.status === 'error' && 'border-accent-red/30'
      )}
      onClick={() => setExpanded(!expanded)}
    >
      <div className="flex items-center gap-2">
        {/* 状态图标 */}
        <div className="shrink-0">
          {toolCall.status === 'running' ? (
            <Loader2 size={12} className="text-accent-blue animate-spin" />
          ) : toolCall.status === 'success' ? (
            <CheckCircle size={12} className="text-accent-green" />
          ) : toolCall.status === 'error' ? (
            <XCircle size={12} className="text-accent-red" />
          ) : (
            <Clock size={12} className="text-text-muted" />
          )}
        </div>

        {/* 工具图标 */}
        <span className={cn(
          toolCall.status === 'running' ? 'text-accent-blue' :
          toolCall.status === 'success' ? 'text-accent-green' :
          toolCall.status === 'error' ? 'text-accent-red' : 'text-text-muted'
        )}>
          {icon}
        </span>

        {/* 工具名称 */}
        <span className={cn(
          'flex-1 font-mono text-xs',
          toolCall.status === 'running' ? 'text-accent-blue' :
          toolCall.status === 'success' ? 'text-text-secondary' :
          toolCall.status === 'error' ? 'text-accent-red' : 'text-text-muted'
        )}>
          {label}
        </span>

        {/* 参数预览 */}
        <span className="text-[10px] text-text-muted truncate max-w-[120px]">
          {Object.values(toolCall.args)[0]
            ? String(Object.values(toolCall.args)[0]).slice(0, 20)
            : ''}
        </span>

        {/* 耗时 */}
        {duration && (
          <span className="text-[10px] text-text-muted shrink-0">{duration}</span>
        )}

        {/* 展开箭头 */}
        {!compact && (
          <span className="text-text-muted shrink-0">
            {expanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
          </span>
        )}
      </div>

      {/* 展开详情 */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="mt-2 pt-2 border-t border-bg-border space-y-1.5">
              {/* 参数 */}
              {Object.keys(toolCall.args).length > 0 && (
                <div>
                  <div className="text-[10px] text-text-muted mb-1">参数:</div>
                  <pre className="text-[10px] text-text-secondary bg-bg-primary rounded-lg p-2 overflow-x-auto">
                    {JSON.stringify(toolCall.args, null, 2)}
                  </pre>
                </div>
              )}
              {/* 结果 */}
              {toolCall.result && (
                <div>
                  <div className="text-[10px] text-text-muted mb-1">结果:</div>
                  <pre className={cn(
                    'text-[10px] rounded-lg p-2 overflow-x-auto max-h-40',
                    toolCall.status === 'error'
                      ? 'text-accent-red bg-accent-red/5'
                      : 'text-accent-green bg-accent-green/5'
                  )}>
                    {toolCall.result.length > 1000
                      ? toolCall.result.slice(0, 1000) + '\n... (截断)'
                      : toolCall.result}
                  </pre>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
