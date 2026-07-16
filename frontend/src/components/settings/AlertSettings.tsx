import { useState } from 'react'
import { Loader2, CheckCircle, XCircle } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { updateBackendAlertConfig, apiClient } from '@/utils/api'
import { cn } from '@/utils/helpers'
import { SettingsInput } from './LLMSettings'
import ErrorDetailModal from '@/components/common/ErrorDetailModal'
import type { AlertSystemType } from '@/types'

const SYSTEM_TYPES: { key: AlertSystemType; label: string; desc: string }[] = [
  { key: 'zabbix', label: 'Zabbix', desc: 'Zabbix 监控系统 API' },
  { key: 'prometheus_alertmanager', label: 'Prometheus Alertmanager', desc: 'Prometheus + Alertmanager 告警栈' },
  { key: 'grafana', label: 'Grafana Alerting', desc: 'Grafana 统一告警管理' },
  { key: 'custom_webhook', label: '自定义 Webhook', desc: '自研或其他监控系统推送告警' },
  { key: 'mock', label: '演示模式 (Mock)', desc: '使用内置模拟告警数据' },
]

const SEVERITY_OPTIONS = ['critical', 'high', 'medium', 'low', 'info']

export default function AlertSettings() {
  const { settings, updateAlertConfig } = useAppStore()
  const cfg = settings.alertSystem
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle')
  const [testMsg, setTestMsg] = useState('')
  const [errorModal, setErrorModal] = useState<string | null>(null)

  function toggleSeverity(sev: string) {
    const current = cfg.severityFilter || []
    const updated = current.includes(sev)
      ? current.filter((s) => s !== sev)
      : [...current, sev]
    updateAlertConfig({ severityFilter: updated })
  }

  async function handleTest() {
    setTestStatus('testing')
    try {
      await apiClient.post('/api/settings/alert/test', cfg)
      setTestStatus('ok')
      setTestMsg('连接成功')
    } catch (e: any) {
      setTestStatus('error')
      const detail = e?.response?.data?.detail || '连接失败，未返回详细信息'
      setTestMsg(detail)
      setErrorModal(String(detail))
    }
  }

  async function handleSave() {
    await updateBackendAlertConfig(cfg as unknown as Record<string, unknown>)
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-text-primary mb-1">告警系统配置</h3>
        <p className="text-xs text-text-secondary">配置告警接入，值班模式下 Agent 将主动拉取告警并进行分析处理。</p>
      </div>

      {/* 系统类型 */}
      <div>
        <label className="text-xs font-medium text-text-secondary mb-2 block">告警系统类型</label>
        <div className="grid grid-cols-2 gap-2">
          {SYSTEM_TYPES.map((t) => (
            <button
              key={t.key}
              onClick={() => updateAlertConfig({ type: t.key })}
              className={cn(
                'text-left p-3 rounded-xl border transition-colors',
                cfg.type === t.key
                  ? 'border-accent-green/50 bg-accent-green/10 text-text-primary'
                  : 'border-bg-border bg-bg-card text-text-secondary hover:border-bg-hover'
              )}
            >
              <div className="text-xs font-medium">{t.label}</div>
              <div className="text-[10px] text-text-muted mt-0.5">{t.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {cfg.type !== 'mock' && (
        <>
          <SettingsInput label="系统名称" value={cfg.label} onChange={(v) => updateAlertConfig({ label: v })} />
          <SettingsInput label="API Base URL / Webhook URL" value={cfg.baseUrl} onChange={(v) => updateAlertConfig({ baseUrl: v })}
            placeholder={
              cfg.type === 'zabbix' ? 'http://zabbix.company.com' :
              cfg.type === 'prometheus_alertmanager' ? 'http://alertmanager:9093' :
              cfg.type === 'grafana' ? 'http://grafana:3000' : 'https://your-server/webhook'
            } required />

          {(cfg.type === 'zabbix' || cfg.type === 'grafana') && (
            <>
              <SettingsInput label="用户名" value={cfg.username || ''} onChange={(v) => updateAlertConfig({ username: v })} />
              <SettingsInput label="密码 / API Token" value={cfg.password || ''} onChange={(v) => updateAlertConfig({ password: v })} type="password" />
            </>
          )}

          {cfg.type === 'prometheus_alertmanager' && (
            <SettingsInput label="Bearer Token (可选)" value={cfg.apiToken || ''} onChange={(v) => updateAlertConfig({ apiToken: v })} type="password" placeholder="可选" />
          )}
        </>
      )}

      {/* 告警级别过滤 */}
      <div>
        <label className="text-xs font-medium text-text-secondary mb-2 block">
          告警级别过滤（留空则接收全部）
        </label>
        <div className="flex flex-wrap gap-2">
          {SEVERITY_OPTIONS.map((sev) => {
            const active = (cfg.severityFilter || []).includes(sev)
            const colorMap: Record<string, string> = {
              critical: 'border-red-400/50 text-red-400 bg-red-400/10',
              high: 'border-orange-400/50 text-orange-400 bg-orange-400/10',
              medium: 'border-yellow-400/50 text-yellow-400 bg-yellow-400/10',
              low: 'border-blue-400/50 text-blue-400 bg-blue-400/10',
              info: 'border-gray-400/50 text-gray-400 bg-gray-400/10',
            }
            return (
              <button
                key={sev}
                onClick={() => toggleSeverity(sev)}
                className={cn(
                  'px-3 py-1 rounded-full text-xs border transition-colors capitalize',
                  active ? colorMap[sev] : 'border-bg-border text-text-muted hover:border-bg-hover'
                )}
              >
                {sev === 'critical' ? '严重' : sev === 'high' ? '高' : sev === 'medium' ? '中' : sev === 'low' ? '低' : '信息'}
              </button>
            )
          })}
        </div>
      </div>

      {/* 轮询间隔 */}
      <SettingsInput
        label="主动拉取间隔 (秒)"
        value={String(cfg.pollingInterval)}
        onChange={(v) => updateAlertConfig({ pollingInterval: parseInt(v) || 30 })}
        type="number"
        hint="值班模式下 Agent 每隔该时间自动检查新告警"
      />

      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-medium text-text-primary">启用告警接入</div>
        </div>
        <button
          onClick={() => updateAlertConfig({ enabled: !cfg.enabled })}
          className={cn('w-10 h-5 rounded-full transition-colors relative', cfg.enabled ? 'bg-accent-green' : 'bg-bg-hover')}
        >
          <span className={cn('absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', cfg.enabled ? 'translate-x-5' : 'translate-x-0.5')} />
        </button>
      </div>

      <div className="flex gap-2 pt-2">
        {cfg.type !== 'mock' && (
          <button onClick={handleTest} disabled={testStatus === 'testing'}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-bg-card border border-bg-border text-sm text-text-secondary hover:text-text-primary disabled:opacity-50">
            {testStatus === 'testing' ? <Loader2 size={13} className="animate-spin" /> :
             testStatus === 'ok' ? <CheckCircle size={13} className="text-accent-green" /> :
             testStatus === 'error' ? <XCircle size={13} className="text-accent-red" /> : null}
            测试连接
          </button>
        )}
        <button onClick={handleSave} className="flex-1 px-4 py-2 rounded-xl bg-accent-blue text-white text-sm font-medium hover:bg-accent-blue/80 transition-colors">
          保存配置
        </button>
      </div>
      {testMsg && <p className={cn('text-xs', testStatus === 'ok' ? 'text-accent-green' : 'text-accent-red')}>{testMsg}</p>}

      {errorModal && (
        <ErrorDetailModal
          title="告警系统连接测试失败"
          message={errorModal}
          onClose={() => setErrorModal(null)}
        />
      )}
    </div>
  )
}
