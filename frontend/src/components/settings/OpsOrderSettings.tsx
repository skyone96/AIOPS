import { useState } from 'react'
import { Plus, Trash2, Loader2, CheckCircle, XCircle } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { updateBackendOpsOrderConfig, testOpsOrderLogin } from '@/utils/api'
import { cn } from '@/utils/helpers'
import { SettingsInput } from './LLMSettings'
import ErrorDetailModal from '@/components/common/ErrorDetailModal'

export default function OpsOrderSettings() {
  const { settings, updateOpsOrderConfig } = useAppStore()
  const cfg = settings.opsOrder
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle')
  const [testMsg, setTestMsg] = useState('')
  const [errorModal, setErrorModal] = useState<string | null>(null)

  const segments = cfg.cidrSegments || []

  function updateSegment(idx: number, value: string) {
    const next = [...segments]
    next[idx] = value
    updateOpsOrderConfig({ cidrSegments: next })
  }
  function addSegment() {
    updateOpsOrderConfig({ cidrSegments: [...segments, ''] })
  }
  function removeSegment(idx: number) {
    updateOpsOrderConfig({ cidrSegments: segments.filter((_, i) => i !== idx) })
  }

  async function handleTest() {
    setTestStatus('testing')
    try {
      await testOpsOrderLogin(cfg as unknown as Record<string, unknown>)
      setTestStatus('ok'); setTestMsg('登录成功，已获取 token')
    } catch (e: any) {
      const detail = e?.response?.data?.detail || '登录失败，未返回详细信息'
      setTestStatus('error'); setTestMsg(detail)
      setErrorModal(String(detail))
    }
  }

  async function handleSave() {
    // 过滤空网段后保存
    const cleaned = { ...cfg, cidrSegments: segments.map((s) => s.trim()).filter(Boolean) }
    await updateBackendOpsOrderConfig(cleaned as unknown as Record<string, unknown>)
    updateOpsOrderConfig({ cidrSegments: cleaned.cidrSegments })
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-text-primary mb-1">开网工单配置</h3>
        <p className="text-xs text-text-secondary">
          配置 NASP-ACL 防火墙工单系统接入与合肥网段。Agent 搜索待处理工单后，按源/目的 IP 是否命中合肥网段决定：
          命中→处理组「合肥网络」受理；未命中→受理并提交配置就绪。
        </p>
      </div>

      {/* 连接信息 */}
      <div className="space-y-3">
        <SettingsInput label="系统地址 (Base URL)" value={cfg.baseUrl} onChange={(v) => updateOpsOrderConfig({ baseUrl: v })} placeholder="https://firewall.example.com" required />
        <SettingsInput label="用户名" value={cfg.username} onChange={(v) => updateOpsOrderConfig({ username: v })} placeholder="工号" />
        <SettingsInput label="密码" value={cfg.password} onChange={(v) => updateOpsOrderConfig({ password: v })} type="password" placeholder="••••••••" />
        <div className="flex items-center justify-between">
          <div className="text-xs text-text-secondary">校验 SSL 证书（内网自签建议关闭）</div>
          <button
            onClick={() => updateOpsOrderConfig({ verifySsl: !cfg.verifySsl })}
            className={cn('w-10 h-5 rounded-full transition-colors relative', cfg.verifySsl ? 'bg-accent-blue' : 'bg-bg-hover')}
          >
            <span className={cn('absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', cfg.verifySsl ? 'translate-x-5' : 'translate-x-0.5')} />
          </button>
        </div>
      </div>

      {/* 合肥网段（核心） */}
      <div>
        <label className="text-xs font-medium text-text-secondary mb-2 block">
          合肥网段 (CIDR) <span className="text-text-muted">— 工单源或目的 IP 命中任一网段即判定「合肥相关」</span>
        </label>
        <div className="space-y-2">
          {segments.map((cidr, idx) => (
            <div key={idx} className="flex gap-2">
              <input
                value={cidr}
                onChange={(e) => updateSegment(idx, e.target.value)}
                placeholder="如 10.0.0.0/24 或 10.1.2.0/24"
                className="flex-1 px-3 py-2 rounded-lg bg-bg-card border border-bg-border text-sm text-text-primary placeholder:text-text-muted focus:border-accent-blue/50 outline-none"
              />
              <button onClick={() => removeSegment(idx)}
                className="w-9 h-9 flex items-center justify-center rounded-lg text-accent-red hover:bg-accent-red/10 transition-colors">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {segments.length === 0 && (
            <p className="text-[11px] text-text-muted">尚未添加网段，点下方按钮新增。</p>
          )}
        </div>
        <button onClick={addSegment}
          className="mt-2 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-bg-card border border-bg-border text-xs text-text-secondary hover:text-text-primary transition-colors">
          <Plus size={13} /> 添加网段
        </button>
      </div>

      {/* 动作参数（默认值可改，真机校准） */}
      <div className="space-y-3">
        <label className="text-xs font-medium text-text-secondary block">动作参数（如与系统实际取值不符可在此修正）</label>
        <SettingsInput label="合肥处理组" value={cfg.hefeiProcessGroup} onChange={(v) => updateOpsOrderConfig({ hefeiProcessGroup: v })} placeholder="合肥网络" />
        <SettingsInput label="变更类型（非合肥提交配置就绪）" value={cfg.changeName} onChange={(v) => updateOpsOrderConfig({ changeName: v })} placeholder="生产例行变更" />
        <SettingsInput label="执行方式（非合肥提交配置就绪）" value={cfg.executeManner} onChange={(v) => updateOpsOrderConfig({ executeManner: v })} placeholder="立即执行" />
        <SettingsInput label="待处理状态匹配词" value={cfg.pendingStatus} onChange={(v) => updateOpsOrderConfig({ pendingStatus: v })} placeholder="待处理" />
      </div>

      {/* 启用开关 */}
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-medium text-text-primary">启用开网工单系统</div>
          <div className="text-[11px] text-text-muted">关闭后 Agent 将不接入该系统</div>
        </div>
        <button
          onClick={() => updateOpsOrderConfig({ enabled: !cfg.enabled })}
          className={cn('w-10 h-5 rounded-full transition-colors relative', cfg.enabled ? 'bg-accent-blue' : 'bg-bg-hover')}
        >
          <span className={cn('absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', cfg.enabled ? 'translate-x-5' : 'translate-x-0.5')} />
        </button>
      </div>

      {/* 测试 + 保存 */}
      <div className="flex gap-2 pt-2">
        <button onClick={handleTest} disabled={testStatus === 'testing'}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-bg-card border border-bg-border text-sm text-text-secondary hover:text-text-primary disabled:opacity-50">
          {testStatus === 'testing' ? <Loader2 size={13} className="animate-spin" /> :
           testStatus === 'ok' ? <CheckCircle size={13} className="text-accent-green" /> :
           testStatus === 'error' ? <XCircle size={13} className="text-accent-red" /> : null}
          测试登录
        </button>
        <button onClick={handleSave} className="flex-1 px-4 py-2 rounded-xl bg-accent-blue text-white text-sm font-medium hover:bg-accent-blue/80 transition-colors">
          保存配置
        </button>
      </div>
      {testMsg && <p className={cn('text-xs', testStatus === 'ok' ? 'text-accent-green' : 'text-accent-red')}>{testMsg}</p>}

      {errorModal && (
        <ErrorDetailModal
          title="开网工单系统登录测试失败"
          message={errorModal}
          onClose={() => setErrorModal(null)}
        />
      )}
    </div>
  )
}
