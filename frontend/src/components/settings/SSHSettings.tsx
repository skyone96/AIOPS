import { useState } from 'react'
import { Plus, Trash2, ChevronDown, ChevronUp, Server } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { apiClient } from '@/utils/api'
import { cn, genId } from '@/utils/helpers'
import { SettingsInput } from './LLMSettings'
import ErrorDetailModal from '@/components/common/ErrorDetailModal'
import type { SSHHostProfile } from '@/types'

const DEFAULT_PROFILE: Omit<SSHHostProfile, 'id'> = {
  label: '新主机',
  host: '',
  port: 22,
  username: 'root',
  authType: 'password',
  password: '',
  tags: [],
}

export default function SSHSettings() {
  const { settings, updateSettings } = useAppStore()
  const profiles = settings.sshProfiles
  const [expanded, setExpanded] = useState<string | null>(null)
  const [testStatus, setTestStatus] = useState<Record<string, 'idle' | 'testing' | 'ok' | 'error'>>({})
  const [tagInput, setTagInput] = useState<Record<string, string>>({})
  const [errorModal, setErrorModal] = useState<{ title: string; message: string } | null>(null)

  function addProfile() {
    const id = genId('ssh')
    const newProfile: SSHHostProfile = { ...DEFAULT_PROFILE, id }
    updateSettings({ sshProfiles: [...profiles, newProfile] })
    setExpanded(id)
  }

  function updateProfile(id: string, update: Partial<SSHHostProfile>) {
    updateSettings({
      sshProfiles: profiles.map((p) => (p.id === id ? { ...p, ...update } : p)),
    })
  }

  function removeProfile(id: string) {
    updateSettings({ sshProfiles: profiles.filter((p) => p.id !== id) })
    if (expanded === id) setExpanded(null)
  }

  async function handleTest(profile: SSHHostProfile) {
    setTestStatus((s) => ({ ...s, [profile.id]: 'testing' }))
    try {
      await apiClient.post('/api/settings/ssh/test', profile)
      setTestStatus((s) => ({ ...s, [profile.id]: 'ok' }))
    } catch (e: any) {
      setTestStatus((s) => ({ ...s, [profile.id]: 'error' }))
      const detail = e?.response?.data?.detail || e?.message || '连接失败，未返回详细信息'
      setErrorModal({ title: `「${profile.label || profile.host}」SSH 连接测试失败`, message: String(detail) })
    }
  }

  function addTag(id: string) {
    const tag = tagInput[id]?.trim()
    if (!tag) return
    const profile = profiles.find((p) => p.id === id)
    if (!profile) return
    updateProfile(id, { tags: [...(profile.tags || []), tag] })
    setTagInput((s) => ({ ...s, [id]: '' }))
  }

  function removeTag(id: string, tag: string) {
    const profile = profiles.find((p) => p.id === id)
    if (!profile) return
    updateProfile(id, { tags: (profile.tags || []).filter((t) => t !== tag) })
  }

  async function handleSave() {
    await apiClient.post('/api/settings/ssh', { profiles })
  }

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-text-primary mb-1">SSH 主机配置</h3>
        <p className="text-xs text-text-secondary">配置值班模式下 Agent 可以登录排查的主机列表，支持密码和密钥认证。</p>
      </div>

      {profiles.length === 0 ? (
        <div className="text-center py-8 text-text-muted text-sm border border-dashed border-bg-border rounded-xl">
          暂无主机配置
        </div>
      ) : (
        <div className="space-y-2">
          {profiles.map((profile) => (
            <div key={profile.id} className="bg-bg-card border border-bg-border rounded-xl overflow-hidden">
              <div
                className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-bg-hover transition-colors"
                onClick={() => setExpanded(expanded === profile.id ? null : profile.id)}
              >
                <Server size={13} className="text-text-muted shrink-0" />
                <div className="flex-1 min-w-0">
                  <span className="text-sm text-text-primary">{profile.label || profile.host || '未命名主机'}</span>
                  <span className="text-xs text-text-muted ml-2 font-mono">{profile.host}:{profile.port}</span>
                </div>
                <div className="flex items-center gap-2">
                  {testStatus[profile.id] === 'ok' && <span className="text-xs text-accent-green">✓</span>}
                  {testStatus[profile.id] === 'error' && <span className="text-xs text-accent-red">✗</span>}
                  <button onClick={(e) => { e.stopPropagation(); removeProfile(profile.id) }}
                    className="w-6 h-6 flex items-center justify-center text-text-muted hover:text-accent-red rounded">
                    <Trash2 size={12} />
                  </button>
                  {expanded === profile.id ? <ChevronUp size={13} className="text-text-muted" /> : <ChevronDown size={13} className="text-text-muted" />}
                </div>
              </div>

              {expanded === profile.id && (
                <div className="px-4 pb-4 pt-2 border-t border-bg-border space-y-3">
                  <SettingsInput label="主机名称" value={profile.label} onChange={(v) => updateProfile(profile.id, { label: v })} placeholder="生产-DB01" />
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <SettingsInput label="主机地址" value={profile.host} onChange={(v) => updateProfile(profile.id, { host: v })} placeholder="192.168.1.100" required />
                    </div>
                    <SettingsInput label="端口" value={String(profile.port)} onChange={(v) => updateProfile(profile.id, { port: parseInt(v) || 22 })} type="number" />
                  </div>
                  <SettingsInput label="用户名" value={profile.username} onChange={(v) => updateProfile(profile.id, { username: v })} placeholder="root" required />

                  {/* 认证方式 */}
                  <div>
                    <label className="text-xs font-medium text-text-secondary mb-2 block">认证方式</label>
                    <div className="flex gap-2">
                      {(['password', 'key'] as const).map((authType) => (
                        <button
                          key={authType}
                          onClick={() => updateProfile(profile.id, { authType })}
                          className={cn(
                            'flex-1 py-1.5 rounded-lg border text-xs transition-colors',
                            profile.authType === authType
                              ? 'border-accent-blue/50 bg-accent-blue/10 text-text-primary'
                              : 'border-bg-border text-text-muted hover:border-bg-hover'
                          )}
                        >
                          {authType === 'password' ? '密码认证' : '私钥认证'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {profile.authType === 'password' && (
                    <SettingsInput label="密码" value={profile.password || ''} onChange={(v) => updateProfile(profile.id, { password: v })} type="password" placeholder="••••••••" />
                  )}
                  {profile.authType === 'key' && (
                    <SettingsInput label="私钥文件路径" value={profile.privateKeyPath || ''} onChange={(v) => updateProfile(profile.id, { privateKeyPath: v })} placeholder="/home/user/.ssh/id_rsa" />
                  )}

                  {/* 标签 */}
                  <div>
                    <label className="text-xs font-medium text-text-secondary mb-2 block">标签（用于 Agent 识别主机分组）</label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {(profile.tags || []).map((tag) => (
                        <span key={tag} className="flex items-center gap-1 px-2 py-0.5 bg-bg-tertiary border border-bg-border rounded-full text-xs text-text-secondary">
                          {tag}
                          <button onClick={() => removeTag(profile.id, tag)} className="text-text-muted hover:text-accent-red">×</button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={tagInput[profile.id] || ''}
                        onChange={(e) => setTagInput((s) => ({ ...s, [profile.id]: e.target.value }))}
                        onKeyDown={(e) => e.key === 'Enter' && addTag(profile.id)}
                        placeholder="如: db, web, prod"
                        className="flex-1 bg-bg-card border border-bg-border rounded-lg px-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted outline-none"
                      />
                      <button onClick={() => addTag(profile.id)} className="px-3 py-1.5 bg-bg-hover rounded-lg text-xs text-text-secondary hover:text-text-primary border border-bg-border">
                        添加
                      </button>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button onClick={() => handleTest(profile)}
                      disabled={testStatus[profile.id] === 'testing'}
                      className="px-3 py-1.5 rounded-lg bg-bg-tertiary border border-bg-border text-xs text-text-secondary hover:text-text-primary disabled:opacity-50">
                      {testStatus[profile.id] === 'testing' ? '连接中...' : '测试 SSH 连接'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <button onClick={addProfile}
          className="flex items-center gap-2 px-3 py-2 rounded-xl bg-bg-card border border-bg-border text-sm text-text-secondary hover:text-text-primary hover:border-bg-hover transition-colors">
          <Plus size={13} /> 添加主机
        </button>
        <button onClick={handleSave}
          className="flex-1 px-4 py-2 rounded-xl bg-accent-blue text-white text-sm font-medium hover:bg-accent-blue/80 transition-colors">
          保存所有主机
        </button>
      </div>

      {errorModal && (
        <ErrorDetailModal
          title={errorModal.title}
          message={errorModal.message}
          onClose={() => setErrorModal(null)}
        />
      )}
    </div>
  )
}
