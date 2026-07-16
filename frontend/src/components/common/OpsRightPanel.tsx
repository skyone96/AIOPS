import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ChevronRight, Server, Shield, Mail, Inbox,
  Clock, AlertTriangle, CheckCircle, XCircle, Loader2, PanelRightClose,
  GitMerge, Calendar
} from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { fetchDailyChanges } from '@/utils/api'
import { cn } from '@/utils/helpers'
import DutyCalendar from './DutyCalendar'
import UserLoginCard from './UserLoginCard'
import type { ServiceRequest, NetworkTicket, DailyChange } from '@/types'

// ── 优先级/状态 badge 颜色映射 ─────────────────────────────────────────────────
const priorityColors: Record<string, string> = {
  high: 'bg-accent-red/15 text-accent-red border-accent-red/20',
  medium: 'bg-accent-yellow/15 text-accent-yellow border-accent-yellow/20',
  low: 'bg-accent-green/15 text-accent-green border-accent-green/20',
}

const statusConfig: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  pending: { label: '待处理', icon: <Clock size={10} />, color: 'text-accent-yellow' },
  processing: { label: '处理中', icon: <Loader2 size={10} className="animate-spin" />, color: 'text-accent-blue' },
  approved: { label: '已批准', icon: <CheckCircle size={10} />, color: 'text-accent-green' },
  implemented: { label: '已实施', icon: <CheckCircle size={10} />, color: 'text-accent-green' },
  completed: { label: '已完成', icon: <CheckCircle size={10} />, color: 'text-accent-green' },
  rejected: { label: '已拒绝', icon: <XCircle size={10} />, color: 'text-accent-red' },
}

const srTypeLabels: Record<string, string> = {
  port_allocation: '端口分配',
  line_connection: '线路连接',
  resource_change: '资源变更',
  other: '其他',
}

function timeAgoShort(ts: number) {
  const diff = Date.now() - ts
  const mins = Math.floor(diff / 60000)
  if (mins < 60) return `${mins}分钟前`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}小时前`
  return `${Math.floor(hours / 24)}天前`
}

// ── 可折叠区块 ────────────────────────────────────────────────────────────────
function CollapsibleSection({
  title,
  icon,
  count,
  badgeColor,
  children,
  defaultOpen = false,
  forceOpen,
  onForceHandled,
}: {
  title: string
  icon: React.ReactNode
  count: number
  badgeColor: string
  children: React.ReactNode
  defaultOpen?: boolean
  forceOpen?: boolean
  onForceHandled?: () => void
}) {
  const [open, setOpen] = useState(defaultOpen)

  // 当 forceOpen 为 true 时展开，并通知父组件已处理
  useEffect(() => {
    if (forceOpen) {
      setOpen(true)
      onForceHandled?.()
    }
  }, [forceOpen])

  return (
    <div className="bg-bg-card border border-bg-border rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-bg-hover transition-colors"
      >
        <span className="text-text-muted">{icon}</span>
        <span className="text-xs font-medium text-text-primary flex-1 text-left">{title}</span>
        {count > 0 && (
          <span className={cn(
            'text-[10px] font-bold px-1.5 py-0.5 rounded-full border',
            badgeColor
          )}>
            {count}
          </span>
        )}
        <motion.span
          animate={{ rotate: open ? 90 : 0 }}
          transition={{ duration: 0.15 }}
          className="text-text-muted"
        >
          <ChevronRight size={12} />
        </motion.span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-3 pb-3 space-y-1.5">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── 服务请求卡片 ──────────────────────────────────────────────────────────────
function ServiceRequestItem({ item }: { item: ServiceRequest }) {
  const [expanded, setExpanded] = useState(false)
  const status = statusConfig[item.status] || statusConfig.pending

  return (
    <div
      className="bg-bg-tertiary border border-bg-border rounded-lg p-2 cursor-pointer hover:border-accent-blue/30 transition-colors"
      onClick={() => setExpanded(!expanded)}
    >
      <div className="flex items-start gap-1.5">
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-medium text-text-primary leading-tight truncate">{item.title}</div>
          <div className="flex items-center gap-2 mt-1">
            <span className={cn('flex items-center gap-0.5 text-[9px]', status.color)}>
              {status.icon} {status.label}
            </span>
            <span className={cn('text-[9px] px-1 py-0.5 rounded border', priorityColors[item.priority])}>
              {item.priority === 'high' ? '高' : item.priority === 'medium' ? '中' : '低'}
            </span>
            <span className="text-[9px] text-text-muted px-1 py-0.5 rounded bg-bg-hover">
              {srTypeLabels[item.type] || item.type}
            </span>
          </div>
        </div>
      </div>
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-2 pt-2 border-t border-bg-border space-y-1">
              <div className="text-[10px] text-text-secondary leading-relaxed">{item.description}</div>
              <div className="text-[9px] text-text-muted">申请人：{item.requester}</div>
              <div className="text-[9px] text-text-muted">提交时间：{timeAgoShort(item.createdAt)}</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── 开网工单卡片 ──────────────────────────────────────────────────────────────
function NetworkTicketItem({ item }: { item: NetworkTicket }) {
  const [expanded, setExpanded] = useState(false)
  const status = statusConfig[item.status] || statusConfig.pending

  return (
    <div
      className="bg-bg-tertiary border border-bg-border rounded-lg p-2 cursor-pointer hover:border-accent-purple/30 transition-colors"
      onClick={() => setExpanded(!expanded)}
    >
      <div className="flex items-start gap-1.5">
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-medium text-text-primary leading-tight truncate">{item.title}</div>
          <div className="flex items-center gap-2 mt-1">
            <span className={cn('flex items-center gap-0.5 text-[9px]', status.color)}>
              {status.icon} {status.label}
            </span>
            <span className={cn('text-[9px] px-1 py-0.5 rounded border', priorityColors[item.priority])}>
              {item.priority === 'high' ? '高' : item.priority === 'medium' ? '中' : '低'}
            </span>
          </div>
        </div>
      </div>
      {/* 五元组摘要，始终显示 */}
      <div className="mt-1.5 font-mono text-[9px] text-text-muted bg-bg-hover rounded px-1.5 py-1 leading-relaxed">
        {item.sourceIp}:{item.sourcePort} → {item.destIp}:{item.destPort} [{item.protocol}]
      </div>
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-2 pt-2 border-t border-bg-border space-y-1">
              {item.firewallDevice && (
                <div className="text-[9px] text-text-secondary">
                  <span className="text-text-muted">防火墙：</span>{item.firewallDevice}
                </div>
              )}
              {item.notes && (
                <div className="text-[10px] text-text-secondary leading-relaxed">{item.notes}</div>
              )}
              <div className="text-[9px] text-text-muted">申请人：{item.requester}</div>
              <div className="text-[9px] text-text-muted">提交时间：{timeAgoShort(item.createdAt)}</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── 当日变更卡片 ───────────────────────────────────────────────────────────────
function DailyChangeItem({ item }: { item: DailyChange }) {
  const [expanded, setExpanded] = useState(false)
  const isEmergency = item.changeType?.toLowerCase().includes('emergency')
  const today = new Date().toISOString().slice(0, 10)
  const isToday = item.scheduleStartDate === today

  return (
    <div
      className={cn(
        'bg-bg-tertiary border rounded-lg p-2 cursor-pointer transition-colors',
        isEmergency ? 'border-accent-red/30 hover:border-accent-red/50' : 'border-bg-border hover:border-accent-yellow/30'
      )}
      onClick={() => setExpanded(!expanded)}
    >
      <div className="flex items-start gap-1.5">
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-medium text-text-primary leading-tight line-clamp-2">
            {item.description}
          </div>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className={cn(
              'text-[9px] px-1 py-0.5 rounded border',
              isEmergency
                ? 'bg-accent-red/15 text-accent-red border-accent-red/20'
                : 'bg-accent-yellow/15 text-accent-yellow border-accent-yellow/20'
            )}>
              {item.changeType || '变更'}
            </span>
            {isToday && (
              <span className="text-[9px] px-1 py-0.5 rounded bg-accent-green/10 text-accent-green border border-accent-green/20">
                今日
              </span>
            )}
            <span className="text-[9px] text-text-muted">{item.statusDescription}</span>
          </div>
        </div>
      </div>
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-2 pt-2 border-t border-bg-border space-y-1">
              <div className="text-[9px] text-text-muted">
                <span className="text-text-secondary">变更单号：</span>{item.ticketId}
              </div>
              <div className="text-[9px] text-text-muted">
                <span className="text-text-secondary">负责人：</span>{item.lastName}
              </div>
              <div className="text-[9px] text-text-muted">
                <span className="text-text-secondary">类型：</span>{item.requestType}
              </div>
              <div className="text-[9px] text-text-muted">
                <span className="text-text-secondary">计划时间：</span>
                {item.scheduleStartDate} → {item.scheduleEndDate}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── 主面板 ────────────────────────────────────────────────────────────────────
export default function OpsRightPanel() {
  const {
    isLoggedIn,
    serviceRequests,
    networkTickets,
    emails,
    dailyChanges,
    setDailyChanges,
    setRightPanelOpen,
    backendConnected,
    rightPanelEmailFocus,
    setRightPanelEmailFocus,
  } = useAppStore()

  // 面板挂载时自动加载当日变更（无需登录）
  useEffect(() => {
    if (!backendConnected) return
    fetchDailyChanges()
      .then((res) => setDailyChanges(res.data.changes || []))
      .catch(() => {})
  }, [backendConnected])

  const pendingSR = serviceRequests.filter((r) => r.status === 'pending' || r.status === 'processing').length
  const pendingNT = networkTickets.filter((t) => t.status === 'pending' || t.status === 'approved').length
  const unreadEmails = emails.filter((e) => !e.isRead && e.requiresAction).length
  const todayStr = new Date().toISOString().slice(0, 10)
  const todayChanges = dailyChanges.filter((c) => c.scheduleStartDate === todayStr)

  return (
    <motion.aside
      key="right-panel"
      initial={{ x: 320, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 320, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 400, damping: 40 }}
      className="w-[300px] flex flex-col bg-bg-secondary border-l border-bg-border shrink-0 overflow-hidden"
    >
      {/* 标题栏 */}
      <div className="p-3 flex items-center justify-between border-b border-bg-border">
        <span className="text-xs font-medium text-text-secondary uppercase tracking-wider">运维面板</span>
        <button
          onClick={() => setRightPanelOpen(false)}
          className="w-6 h-6 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
          title="收起面板"
        >
          <PanelRightClose size={13} />
        </button>
      </div>

      {/* 滚动内容区 */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
        {/* 上部：值班日历 */}
        <DutyCalendar />

        {/* 中部：工单/请求/邮件 */}
        <CollapsibleSection
          title="服务请求处理"
          icon={<Server size={13} />}
          count={pendingSR}
          badgeColor="bg-accent-blue/15 text-accent-blue border-accent-blue/30"
          defaultOpen={true}
        >
          {!isLoggedIn ? (
            <div className="text-[10px] text-text-muted text-center py-2">请先登录查看</div>
          ) : serviceRequests.length === 0 ? (
            <div className="text-[10px] text-text-muted text-center py-2">暂无服务请求</div>
          ) : (
            serviceRequests.map((sr) => <ServiceRequestItem key={sr.id} item={sr} />)
          )}
        </CollapsibleSection>

        <CollapsibleSection
          title="开网工单处理"
          icon={<Shield size={13} />}
          count={pendingNT}
          badgeColor="bg-accent-purple/15 text-accent-purple border-accent-purple/30"
          defaultOpen={true}
        >
          {!isLoggedIn ? (
            <div className="text-[10px] text-text-muted text-center py-2">请先登录查看</div>
          ) : networkTickets.length === 0 ? (
            <div className="text-[10px] text-text-muted text-center py-2">暂无开网工单</div>
          ) : (
            networkTickets.map((nt) => <NetworkTicketItem key={nt.id} item={nt} />)
          )}
        </CollapsibleSection>

        <CollapsibleSection
          title="邮件处理"
          icon={<Inbox size={13} />}
          count={unreadEmails}
          badgeColor="bg-accent-cyan/15 text-accent-cyan border-accent-cyan/30"
          forceOpen={rightPanelEmailFocus}
          onForceHandled={() => setRightPanelEmailFocus(false)}
        >
          {emails.length === 0 ? (
            <div className="text-[10px] text-text-muted text-center py-2">暂无待处理邮件</div>
          ) : (
            emails.filter((e) => e.requiresAction).slice(0, 5).map((email) => (
              <div key={email.id} className="bg-bg-tertiary border border-bg-border rounded-lg p-2 cursor-pointer hover:border-accent-cyan/30 transition-colors">
                <div className="text-[11px] font-medium text-text-primary truncate">{email.subject}</div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[9px] text-text-muted truncate">{email.from}</span>
                  {!email.isRead && (
                    <span className="w-1.5 h-1.5 rounded-full bg-accent-cyan shrink-0" />
                  )}
                </div>
              </div>
            ))
          )}
        </CollapsibleSection>

        {/* 当日变更 */}
        <CollapsibleSection
          title="当日变更"
          icon={<GitMerge size={13} />}
          count={todayChanges.length}
          badgeColor="bg-accent-yellow/15 text-accent-yellow border-accent-yellow/30"
          defaultOpen={true}
        >
          {dailyChanges.length === 0 ? (
            <div className="text-[10px] text-text-muted text-center py-2">暂无变更记录</div>
          ) : (
            dailyChanges.slice(0, 10).map((change) => (
              <DailyChangeItem key={change.ticketId} item={change} />
            ))
          )}
        </CollapsibleSection>
      </div>

      {/* 下部：用户登录 */}
      <div className="p-2.5 border-t border-bg-border">
        <UserLoginCard />
      </div>
    </motion.aside>
  )
}
