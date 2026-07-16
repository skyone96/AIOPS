import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  BarChart2, FileText, Download, Loader2, RefreshCw,
  CheckCircle, AlertCircle, Shield, Mail
} from 'lucide-react'
import { apiClient } from '@/utils/api'
import { cn } from '@/utils/helpers'

type ReportType = 'ops' | 'duty'
type ReportPeriod = 'today' | 'week' | 'all'

export default function ReportPage() {
  const [reportType, setReportType] = useState<ReportType>('ops')
  const [period, setPeriod] = useState<ReportPeriod>('today')
  const [includeEmails, setIncludeEmails] = useState(true)
  const [includeTickets, setIncludeTickets] = useState(true)
  const [includeAlerts, setIncludeAlerts] = useState(true)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleGenerate() {
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const res = await apiClient.post('/api/report/generate', {
        report_type: reportType,
        period,
        include_emails: includeEmails,
        include_tickets: includeTickets,
        include_alerts: includeAlerts,
      })
      setResult(res.data.report || '')
    } catch (e: any) {
      setError(e?.response?.data?.detail || '报表生成失败，请确认后端服务已启动')
    } finally {
      setLoading(false)
    }
  }

  function handleDownload() {
    if (!result) return
    const blob = new Blob([result], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const now = new Date().toISOString().slice(0, 10)
    a.href = url
    a.download = `aiops_${reportType}_report_${now}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  const periodLabels: Record<ReportPeriod, string> = {
    today: '今日',
    week: '本周',
    all: '全量',
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-bg-primary overflow-hidden">
      {/* Header */}
      <div className="flex-shrink-0 border-b border-bg-border p-6 flex justify-between items-center bg-bg-secondary/30 backdrop-blur-sm z-10">
        <div>
          <h1 className="text-2xl font-bold text-text-primary flex items-center gap-2">
            <BarChart2 className="text-accent-blue" />
            报表生成
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            汇总告警、邮件、工单数据，自动生成 Markdown 格式运维报告。
          </p>
        </div>
        <div className="flex items-center gap-2">
          {result && (
            <button
              onClick={handleDownload}
              className="flex items-center gap-2 px-4 py-2 bg-accent-green hover:bg-green-600 text-white rounded-lg transition-colors font-medium text-sm"
            >
              <Download size={16} />
              下载 .md
            </button>
          )}
          <button
            onClick={handleGenerate}
            disabled={loading}
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded-lg transition-colors font-medium text-sm',
              loading
                ? 'bg-accent-blue/30 text-accent-blue cursor-wait'
                : 'bg-accent-blue hover:bg-blue-600 text-white shadow-lg shadow-blue-500/20'
            )}
          >
            {loading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <RefreshCw size={16} />
            )}
            {loading ? '生成中...' : '生成报表'}
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* 左侧配置面板 */}
        <div className="w-72 flex-shrink-0 border-r border-bg-border p-5 space-y-6 overflow-y-auto bg-bg-secondary/20">
          {/* 报表类型 */}
          <div>
            <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3 block">
              报表类型
            </label>
            <div className="space-y-2">
              {([
                { value: 'ops', label: '运维工作报表', icon: <FileText size={16} />, desc: '邮件 + 工单统计' },
                { value: 'duty', label: '值班巡检报表', icon: <Shield size={16} />, desc: '告警处理汇总' },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setReportType(opt.value)}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-all text-left',
                    reportType === opt.value
                      ? 'bg-accent-blue/10 border-accent-blue/40 text-text-primary'
                      : 'bg-bg-card border-bg-border text-text-secondary hover:border-bg-hover'
                  )}
                >
                  <span className={reportType === opt.value ? 'text-accent-blue' : 'text-text-muted'}>
                    {opt.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium">{opt.label}</div>
                    <div className="text-[11px] text-text-muted">{opt.desc}</div>
                  </div>
                  {reportType === opt.value && (
                    <CheckCircle size={14} className="text-accent-blue shrink-0" />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* 统计周期 */}
          <div>
            <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3 block">
              统计周期
            </label>
            <div className="flex gap-2">
              {(['today', 'week', 'all'] as ReportPeriod[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={cn(
                    'flex-1 py-2 rounded-lg text-xs font-medium border transition-all',
                    period === p
                      ? 'bg-accent-blue/15 border-accent-blue/40 text-accent-blue'
                      : 'bg-bg-card border-bg-border text-text-secondary hover:border-accent-blue/20'
                  )}
                >
                  {periodLabels[p]}
                </button>
              ))}
            </div>
          </div>

          {/* 包含内容 */}
          <div>
            <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3 block">
              包含内容
            </label>
            <div className="space-y-2">
              {reportType === 'ops' && (
                <>
                  <Toggle
                    label="邮件统计"
                    icon={<Mail size={14} />}
                    value={includeEmails}
                    onChange={setIncludeEmails}
                  />
                  <Toggle
                    label="工单统计"
                    icon={<FileText size={14} />}
                    value={includeTickets}
                    onChange={setIncludeTickets}
                  />
                </>
              )}
              {reportType === 'duty' && (
                <Toggle
                  label="告警统计"
                  icon={<AlertCircle size={14} />}
                  value={includeAlerts}
                  onChange={setIncludeAlerts}
                />
              )}
            </div>
          </div>
        </div>

        {/* 右侧报表预览 */}
        <div className="flex-1 overflow-y-auto p-6">
          <AnimatePresence mode="wait">
            {loading && (
              <motion.div
                key="loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex flex-col items-center justify-center h-64 gap-4"
              >
                <Loader2 size={40} className="text-accent-blue animate-spin" />
                <p className="text-sm text-text-muted">正在生成报表，请稍候...</p>
              </motion.div>
            )}
            {error && !loading && (
              <motion.div
                key="error"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-3 p-4 bg-accent-red/10 border border-accent-red/20 rounded-xl text-accent-red"
              >
                <AlertCircle size={18} />
                <span className="text-sm">{error}</span>
              </motion.div>
            )}
            {result && !loading && (
              <motion.div
                key="result"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="bg-bg-secondary border border-bg-border rounded-xl overflow-hidden"
              >
                {/* 报表头 */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-bg-border bg-bg-primary/30">
                  <div className="flex items-center gap-2">
                    <FileText size={14} className="text-accent-green" />
                    <span className="text-sm font-medium text-text-primary">
                      {reportType === 'ops' ? '运维工作报表' : '值班巡检报表'} · {periodLabels[period]}
                    </span>
                    <span className="text-[10px] text-text-muted bg-bg-hover px-2 py-0.5 rounded">Markdown</span>
                  </div>
                  <button
                    onClick={handleDownload}
                    className="flex items-center gap-1 text-xs text-accent-green hover:text-green-400 transition-colors"
                  >
                    <Download size={12} /> 下载
                  </button>
                </div>
                {/* Markdown 原始内容 */}
                <pre className="p-5 font-mono text-[12px] text-text-secondary leading-relaxed whitespace-pre-wrap overflow-x-auto">
                  {result}
                </pre>
              </motion.div>
            )}
            {!result && !loading && !error && (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center justify-center h-64 gap-4 text-text-muted"
              >
                <div className="w-20 h-20 rounded-full bg-bg-secondary flex items-center justify-center">
                  <BarChart2 size={36} className="opacity-30" />
                </div>
                <p className="text-base font-medium text-text-secondary">选择配置后点击「生成报表」</p>
                <p className="text-sm">报告将以 Markdown 格式展示，并可下载保存</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

// ── Toggle 选项组件 ───────────────────────────────────────────────────────────
function Toggle({
  label,
  icon,
  value,
  onChange,
}: {
  label: string
  icon: React.ReactNode
  value: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <div
      onClick={() => onChange(!value)}
      className={cn(
        'flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-all',
        value
          ? 'bg-accent-blue/10 border-accent-blue/30 text-text-primary'
          : 'bg-bg-card border-bg-border text-text-muted'
      )}
    >
      <span className={value ? 'text-accent-blue' : 'text-text-muted'}>{icon}</span>
      <span className="text-sm flex-1">{label}</span>
      <div className={cn(
        'w-8 h-4 rounded-full transition-all relative',
        value ? 'bg-accent-blue' : 'bg-bg-hover'
      )}>
        <div className={cn(
          'absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all',
          value ? 'left-4' : 'left-0.5'
        )} />
      </div>
    </div>
  )
}
