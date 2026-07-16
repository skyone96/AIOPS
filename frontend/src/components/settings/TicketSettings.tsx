import { useAppStore } from '@/store/appStore'
import { updateBackendTicketConfig, apiClient } from '@/utils/api'
import { cn } from '@/utils/helpers'
import { SettingsInput } from './LLMSettings'
import { useState } from 'react'
import { Loader2, CheckCircle, XCircle } from 'lucide-react'
import ErrorDetailModal from '@/components/common/ErrorDetailModal'
import type { TicketSystemType } from '@/types'

const SYSTEM_TYPES: { key: TicketSystemType; label: string; desc: string }[] = [
  { key: 'jira', label: 'Jira', desc: 'Atlassian Jira (Cloud 或 Server/DC)' },
  { key: 'servicenow', label: 'ServiceNow', desc: 'ServiceNow ITSM 平台' },
  { key: 'custom_rest', label: '自定义 REST API', desc: '自研或其他工单/变更系统' },
  { key: 'mock', label: '演示模式 (Mock)', desc: '使用内置模拟数据，无需真实系统' },
]

export default function TicketSettings() {
  const { settings, updateTicketConfig } = useAppStore()
  const cfg = settings.ticketSystem
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle')
  const [testMsg, setTestMsg] = useState('')
  const [errorModal, setErrorModal] = useState<string | null>(null)

  async function handleTest() {
    setTestStatus('testing')
    try {
      await apiClient.post('/api/settings/ticket/test', cfg)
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
    await updateBackendTicketConfig(cfg as unknown as Record<string, unknown>)
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-text-primary mb-1">工单 / 变更系统</h3>
        <p className="text-xs text-text-secondary">配置工单系统和变更管理系统接入，Agent 将从这里获取待处理工单并提交变更申请。</p>
      </div>

      {/* 系统类型选择 */}
      <div>
        <label className="text-xs font-medium text-text-secondary mb-2 block">系统类型</label>
        <div className="grid grid-cols-2 gap-2">
          {SYSTEM_TYPES.map((t) => (
            <button
              key={t.key}
              onClick={() => updateTicketConfig({ type: t.key })}
              className={cn(
                'text-left p-3 rounded-xl border transition-colors',
                cfg.type === t.key
                  ? 'border-accent-blue/50 bg-accent-blue/10 text-text-primary'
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
          <SettingsInput label="系统名称" value={cfg.label} onChange={(v) => updateTicketConfig({ label: v })} placeholder="工单系统" />
          <SettingsInput label="Base URL" value={cfg.baseUrl} onChange={(v) => updateTicketConfig({ baseUrl: v })} placeholder="https://jira.company.com" required />

          {cfg.type === 'jira' && (
            <>
              <SettingsInput label="用户名 / Email" value={cfg.username || ''} onChange={(v) => updateTicketConfig({ username: v })} placeholder="user@company.com" />
              <SettingsInput label="API Token" value={cfg.apiToken || ''} onChange={(v) => updateTicketConfig({ apiToken: v })} type="password" placeholder="Jira API Token" />
              <SettingsInput label="项目 Key (可选)" value={cfg.projectKey || ''} onChange={(v) => updateTicketConfig({ projectKey: v })} placeholder="OPS" />
            </>
          )}

          {cfg.type === 'servicenow' && (
            <>
              <SettingsInput label="用户名" value={cfg.username || ''} onChange={(v) => updateTicketConfig({ username: v })} placeholder="admin" />
              <SettingsInput label="密码" value={cfg.password || ''} onChange={(v) => updateTicketConfig({ password: v })} type="password" placeholder="••••••••" />
            </>
          )}

          {cfg.type === 'custom_rest' && (
            <>
              <SettingsInput label="API Token / Bearer Token" value={cfg.apiToken || ''} onChange={(v) => updateTicketConfig({ apiToken: v })} type="password" placeholder="Bearer xxxxxxxx" />
              <SettingsInput label="默认处理人 (可选)" value={cfg.defaultAssignee || ''} onChange={(v) => updateTicketConfig({ defaultAssignee: v })} placeholder="ops-team" />
            </>
          )}
        </>
      )}

      {cfg.type === 'mock' && (
        <div className="bg-accent-blue/10 border border-accent-blue/20 rounded-xl p-4 text-xs text-accent-blue">
          演示模式已启用：Agent 将使用内置的模拟工单数据。连接真实系统后请切换到对应类型。
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-medium text-text-primary">启用工单系统</div>
          <div className="text-[11px] text-text-muted">关闭后 Agent 将不获取工单数据</div>
        </div>
        <button
          onClick={() => updateTicketConfig({ enabled: !cfg.enabled })}
          className={cn('w-10 h-5 rounded-full transition-colors relative', cfg.enabled ? 'bg-accent-blue' : 'bg-bg-hover')}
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
          title="工单系统连接测试失败"
          message={errorModal}
          onClose={() => setErrorModal(null)}
        />
      )}
    </div>
  )
}
