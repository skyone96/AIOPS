import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  AlertTriangle, CheckCircle, Clock, Shield, ChevronRight,
  PanelRightClose, Zap, Eye, Loader2, Play, XCircle
} from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { fetchAlerts, startAlertDiagnosis } from '@/utils/api'
import { cn, genId } from '@/utils/helpers'
import { useNavigate } from 'react-router-dom'
import type { Alert, AlertSeverity } from '@/types'

// ── 告警严重等级颜色 ─────────────────────────────────────────────────────────
const severityConfig: Record<AlertSeverity, { label: string; color: string; bg: string }> = {
  critical: { label: '严重', color: 'text-red-400', bg: 'bg-red-500/15 border-red-500/25' },
  high: { label: '高', color: 'text-orange-400', bg: 'bg-orange-500/15 border-orange-500/25' },
  medium: { label: '中', color: 'text-yellow-400', bg: 'bg-yellow-500/15 border-yellow-500/25' },
  low: { label: '低', color: 'text-blue-400', bg: 'bg-blue-500/15 border-blue-500/25' },
  info: { label: '信息', color: 'text-gray-400', bg: 'bg-gray-500/15 border-gray-500/25' },
}

const statusLabels: Record<string, { label: string; icon: React.ReactNode }> = {
  firing: { label: '未接手', icon: <AlertTriangle size={10} /> },
  acknowledged: { label: '处理中', icon: <Loader2 size={10} className="animate-spin" /> },
  resolved: { label: '已解决', icon: <CheckCircle size={10} /> },
  suppressed: { label: '已抑制', icon: <XCircle size={10} /> },
}

function timeAgoShort(ts: number) {
  const diff = Date.now() - ts
  const mins = Math.floor(diff / 60000)
  if (mins < 60) return `${mins}分钟前`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}小时前`
  return `${Math.floor(hours / 24)}天前`
}

// ── 可折叠告警分组 ────────────────────────────────────────────────────────────
function AlertGroup({
  title,
  icon,
  alerts,
  count,
  badgeColor,
  defaultOpen,
  onAlertClick,
  processingId,
}: {
  title: string
  icon: React.ReactNode
  alerts: Alert[]
  count: number
  badgeColor: string
  defaultOpen: boolean
  onAlertClick: (alert: Alert) => void
  processingId: string | null
}) {
  const [open, setOpen] = useState(defaultOpen)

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
              {alerts.length === 0 ? (
                <div className="text-[10px] text-text-muted text-center py-2">暂无告警</div>
              ) : (
                alerts.map((alert) => (
                  <AlertCard
                    key={alert.id}
                    alert={alert}
                    onClick={() => onAlertClick(alert)}
                    isProcessing={processingId === alert.id}
                  />
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── 告警卡片 ──────────────────────────────────────────────────────────────────
function AlertCard({
  alert,
  onClick,
  isProcessing,
}: {
  alert: Alert
  onClick: () => void
  isProcessing: boolean
}) {
  const sev = severityConfig[alert.severity] || severityConfig.info
  const stat = statusLabels[alert.status] || statusLabels.firing

  return (
    <motion.div
      whileHover={{ scale: 1.01 }}
      whileTap={{ scale: 0.99 }}
      onClick={onClick}
      className={cn(
        'bg-bg-tertiary border rounded-lg p-2 cursor-pointer transition-colors',
        alert.severity === 'critical'
          ? 'border-red-500/30 hover:border-red-500/50'
          : 'border-bg-border hover:border-accent-blue/30'
      )}
    >
      <div className="flex items-start gap-1.5">
        <AlertTriangle size={11} className={cn('shrink-0 mt-0.5', sev.color)} />
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-medium text-text-primary leading-tight truncate">
            {alert.title}
          </div>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className={cn('text-[9px] px-1 py-0.5 rounded border', sev.bg)}>
              {sev.label}
            </span>
            <span className={cn(
              'flex items-center gap-0.5 text-[9px]',
              alert.status === 'firing' ? 'text-accent-red' :
              alert.status === 'acknowledged' ? 'text-accent-yellow' :
              'text-accent-green'
            )}>
              {stat.icon} {stat.label}
            </span>
            {alert.host && (
              <span className="text-[9px] text-text-muted font-mono">{alert.host}</span>
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between mt-1.5">
        <span className="text-[9px] text-text-muted">{alert.source} · {timeAgoShort(alert.startsAt)}</span>
        {isProcessing ? (
          <span className="flex items-center gap-1 text-[9px] text-accent-blue">
            <Loader2 size={9} className="animate-spin" /> 分析中...
          </span>
        ) : (
          <span className="flex items-center gap-0.5 text-[9px] text-accent-blue opacity-0 group-hover:opacity-100">
            <Zap size={9} /> 点击分析
          </span>
        )}
      </div>
    </motion.div>
  )
}

// ── 主面板 ────────────────────────────────────────────────────────────────────
export default function DutyRightPanel() {
  const {
    alerts,
    setAlerts,
    setRightPanelOpen,
    backendConnected,
    createSession,
    setActiveSession,
    addMessage,
  } = useAppStore()
  const navigate = useNavigate()

  const [processingId, setProcessingId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  // 加载告警数据
  useEffect(() => {
    if (!backendConnected || loaded) return
    fetchAlerts({ status: 'firing', limit: 50 })
      .then((res) => {
        const data = Array.isArray(res.data) ? res.data : []
        setAlerts(data)
        setLoaded(true)
      })
      .catch(() => setLoaded(true))
  }, [backendConnected, loaded])

  // 分类告警
  const firingAlerts = alerts.filter((a) => a.status === 'firing')
  const acknowledgedAlerts = alerts.filter((a) => a.status === 'acknowledged')
  const resolvedAlerts = alerts.filter((a) => a.status === 'resolved' || a.status === 'suppressed')

  // 点击告警 → 创建新会话 → 发送诊断消息
  const handleAlertClick = useCallback(async (alert: Alert) => {
    if (processingId) return
    setProcessingId(alert.id)

    try {
      // 创建新的值班会话
      const session = createSession('duty')
      setActiveSession(session.id)
      navigate(`/chat/${session.id}`)

      // 构造告警信息提示
      const alertInfo = [
        `📢 **告警详情**`,
        `- **标题**: ${alert.title}`,
        `- **严重程度**: ${alert.severity}`,
        `- **来源**: ${alert.source}`,
        alert.host ? `- **主机**: ${alert.host}` : '',
        alert.service ? `- **服务**: ${alert.service}` : '',
        `- **描述**: ${alert.description}`,
        ``,
        `请帮我分析这个告警，给出处理建议。如果需要登录服务器排查，请告诉我，我会授权你自动执行。`,
      ].filter(Boolean).join('\n')

      // 添加为用户消息
      addMessage(session.id, {
        id: genId('msg'),
        role: 'user',
        content: alertInfo,
        timestamp: Date.now(),
      })

      // 更新会话标题
      const titleText = `告警: ${alert.title}`
      useAppStore.getState().updateSessionTitle(
        session.id,
        titleText.length > 20 ? titleText.slice(0, 20) + '...' : titleText
      )

      // 触发后端诊断
      await startAlertDiagnosis({
        alertId: alert.id,
        sessionId: session.id,
      })
    } catch (err) {
      console.error('Alert diagnosis failed:', err)
    } finally {
      setProcessingId(null)
    }
  }, [processingId, createSession, setActiveSession, navigate, addMessage])

  return (
    <motion.aside
      key="duty-right-panel"
      initial={{ x: 320, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 320, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 400, damping: 40 }}
      className="w-[300px] flex flex-col bg-bg-secondary border-l border-bg-border shrink-0 overflow-hidden"
    >
      {/* 标题栏 */}
      <div className="p-3 flex items-center justify-between border-b border-bg-border">
        <div className="flex items-center gap-1.5">
          <Shield size={13} className="text-accent-green" />
          <span className="text-xs font-medium text-text-secondary uppercase tracking-wider">告警面板</span>
        </div>
        <button
          onClick={() => setRightPanelOpen(false)}
          className="w-6 h-6 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
          title="收起面板"
        >
          <PanelRightClose size={13} />
        </button>
      </div>

      {/* 统计摘要 */}
      <div className="px-3 py-2 border-b border-bg-border">
        <div className="grid grid-cols-3 gap-2">
          <div className="text-center">
            <div className={cn(
              'text-lg font-bold',
              firingAlerts.length > 0 ? 'text-accent-red' : 'text-text-muted'
            )}>
              {firingAlerts.length}
            </div>
            <div className="text-[9px] text-text-muted">未接手</div>
          </div>
          <div className="text-center">
            <div className={cn(
              'text-lg font-bold',
              acknowledgedAlerts.length > 0 ? 'text-accent-yellow' : 'text-text-muted'
            )}>
              {acknowledgedAlerts.length}
            </div>
            <div className="text-[9px] text-text-muted">处理中</div>
          </div>
          <div className="text-center">
            <div className="text-lg font-bold text-accent-green">
              {resolvedAlerts.length}
            </div>
            <div className="text-[9px] text-text-muted">已解决</div>
          </div>
        </div>
      </div>

      {/* 告警列表 */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
        <AlertGroup
          title="未接手告警"
          icon={<AlertTriangle size={13} className="text-accent-red" />}
          alerts={firingAlerts}
          count={firingAlerts.length}
          badgeColor="bg-accent-red/15 text-accent-red border-accent-red/30"
          defaultOpen={true}
          onAlertClick={handleAlertClick}
          processingId={processingId}
        />

        <AlertGroup
          title="正在处理"
          icon={<Clock size={13} className="text-accent-yellow" />}
          alerts={acknowledgedAlerts}
          count={acknowledgedAlerts.length}
          badgeColor="bg-accent-yellow/15 text-accent-yellow border-accent-yellow/30"
          defaultOpen={true}
          onAlertClick={handleAlertClick}
          processingId={processingId}
        />

        <AlertGroup
          title="历史告警"
          icon={<CheckCircle size={13} className="text-accent-green" />}
          alerts={resolvedAlerts}
          count={resolvedAlerts.length}
          badgeColor="bg-accent-green/15 text-accent-green border-accent-green/30"
          defaultOpen={false}
          onAlertClick={handleAlertClick}
          processingId={processingId}
        />
      </div>

      {/* 底部操作提示 */}
      <div className="p-2.5 border-t border-bg-border">
        <div className="bg-bg-card border border-bg-border rounded-xl p-2.5 text-center">
          <div className="flex items-center justify-center gap-1 text-[10px] text-text-muted">
            <Zap size={10} className="text-accent-green" />
            点击告警卡片可自动生成处理建议
          </div>
          <div className="text-[9px] text-text-muted mt-0.5">
            助手将分析告警并提供处置方案，确认后可自动执行
          </div>
        </div>
      </div>
    </motion.aside>
  )
}
