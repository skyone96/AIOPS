import { useState } from 'react'
import { Plus, Trash2, ChevronDown, ChevronUp, CheckCircle, Loader2 } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { updateBackendEmailConfig, apiClient } from '@/utils/api'
import { cn } from '@/utils/helpers'
import { SettingsInput } from './LLMSettings'
import ErrorDetailModal from '@/components/common/ErrorDetailModal'
import type { EmailConfig, EmailProtocol } from '@/types'

const PROTOCOLS: { key: EmailProtocol; label: string; desc: string }[] = [
  { key: 'imap_smtp', label: 'IMAP / SMTP', desc: '通用邮件协议（Gmail、企业邮件等）' },
  { key: 'richmail_web', label: '彩讯网页 (RichMail)', desc: 'IMAP 关闭时，模拟网页登录读邮件' },
  { key: 'exchange_ews', label: 'Exchange EWS', desc: 'Microsoft Exchange Web Services' },
  { key: 'exchange_graph', label: 'Microsoft Graph API', desc: 'Exchange Online / Office 365' },
  { key: 'webhook', label: 'Webhook / REST', desc: '自定义 HTTP 接口推送邮件' },
]

const DEFAULT_EMAIL: EmailConfig = {
  protocol: 'imap_smtp',
  label: '新邮件账户',
  username: '',
  imapHost: '',
  imapPort: 993,
  imapSSL: true,
  smtpHost: '',
  smtpPort: 465,
  smtpSSL: true,
  pollingInterval: 60,
  enabled: true,
}

export default function EmailSettings() {
  const { settings, addEmailConfig, updateEmailConfig, removeEmailConfig } = useAppStore()
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null)
  const [testStatus, setTestStatus] = useState<Record<number, 'idle' | 'testing' | 'ok' | 'error'>>({})
  const [errorModal, setErrorModal] = useState<{ title: string; message: string } | null>(null)

  async function handleTest(idx: number) {
    setTestStatus((s) => ({ ...s, [idx]: 'testing' }))
    try {
      const cfg = settings.email[idx]
      await apiClient.post('/api/settings/email/test', cfg)
      setTestStatus((s) => ({ ...s, [idx]: 'ok' }))
    } catch (e: any) {
      setTestStatus((s) => ({ ...s, [idx]: 'error' }))
      const detail = e?.response?.data?.detail || e?.message || '连接失败，未返回详细信息'
      const label = settings.email[idx]?.label || settings.email[idx]?.username || `邮件账户 ${idx + 1}`
      setErrorModal({ title: `「${label}」连接测试失败`, message: String(detail) })
    }
  }

  async function handleSave() {
    try {
      await updateBackendEmailConfig(settings.email as unknown as Record<string, unknown>[])
    } catch (e) {
      console.error('Save email config failed:', e)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-text-primary mb-1">邮件系统配置</h3>
        <p className="text-xs text-text-secondary">支持多个邮件账户，Agent 将从所有已启用账户中获取邮件。</p>
      </div>

      {settings.email.length === 0 ? (
        <div className="text-center py-8 text-text-muted text-sm border border-dashed border-bg-border rounded-xl">
          尚未配置邮件账户
        </div>
      ) : (
        <div className="space-y-2">
          {settings.email.map((cfg, idx) => (
            <div key={idx} className="bg-bg-card border border-bg-border rounded-xl overflow-hidden">
              {/* 标题行 */}
              <div
                className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-bg-hover transition-colors"
                onClick={() => setExpandedIndex(expandedIndex === idx ? null : idx)}
              >
                <div className={cn('w-2 h-2 rounded-full shrink-0', cfg.enabled ? 'bg-accent-green' : 'bg-text-muted')} />
                <div className="flex-1 min-w-0">
                  <span className="text-sm text-text-primary truncate">{cfg.label || cfg.username || '未命名账户'}</span>
                  <span className="text-xs text-text-muted ml-2">{PROTOCOLS.find((p) => p.key === cfg.protocol)?.label}</span>
                </div>
                <div className="flex items-center gap-2">
                  {testStatus[idx] === 'ok' && <CheckCircle size={13} className="text-accent-green" />}
                  {testStatus[idx] === 'error' && <span className="text-xs text-accent-red">连接失败</span>}
                  <button
                    onClick={(e) => { e.stopPropagation(); removeEmailConfig(idx) }}
                    className="w-6 h-6 flex items-center justify-center rounded text-text-muted hover:text-accent-red transition-colors"
                  >
                    <Trash2 size={12} />
                  </button>
                  {expandedIndex === idx ? <ChevronUp size={13} className="text-text-muted" /> : <ChevronDown size={13} className="text-text-muted" />}
                </div>
              </div>

              {/* 展开配置区 */}
              {expandedIndex === idx && (
                <div className="px-4 pb-4 pt-2 border-t border-bg-border space-y-3">
                  {/* 协议选择 */}
                  <div>
                    <label className="text-xs font-medium text-text-secondary mb-2 block">邮件协议</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {PROTOCOLS.map((p) => (
                        <button
                          key={p.key}
                          onClick={() => updateEmailConfig(idx, { protocol: p.key })}
                          className={cn(
                            'text-left p-2 rounded-lg border text-xs transition-colors',
                            cfg.protocol === p.key
                              ? 'border-accent-blue/50 bg-accent-blue/10 text-text-primary'
                              : 'border-bg-border text-text-muted hover:border-bg-hover'
                          )}
                        >
                          <div className="font-medium">{p.label}</div>
                          <div className="text-[10px] text-text-muted">{p.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <SettingsInput label="账户名称" value={cfg.label} onChange={(v) => updateEmailConfig(idx, { label: v })} placeholder="自定义名称" />
                  <SettingsInput label="用户名 / 邮箱地址" value={cfg.username} onChange={(v) => updateEmailConfig(idx, { username: v })} placeholder="user@example.com" required />
                  <SettingsInput label="密码 / App Password" value={cfg.password || ''} onChange={(v) => updateEmailConfig(idx, { password: v })} type="password" placeholder="••••••••" />

                  {(cfg.protocol === 'imap_smtp') && (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <SettingsInput label="IMAP 服务器" value={cfg.imapHost || ''} onChange={(v) => updateEmailConfig(idx, { imapHost: v })} placeholder="imap.example.com" />
                        <SettingsInput label="IMAP 端口" value={String(cfg.imapPort || 993)} onChange={(v) => updateEmailConfig(idx, { imapPort: parseInt(v) })} type="number" />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <SettingsInput label="SMTP 服务器" value={cfg.smtpHost || ''} onChange={(v) => updateEmailConfig(idx, { smtpHost: v })} placeholder="smtp.example.com" />
                        <SettingsInput label="SMTP 端口" value={String(cfg.smtpPort || 465)} onChange={(v) => updateEmailConfig(idx, { smtpPort: parseInt(v) })} type="number" />
                      </div>
                    </>
                  )}

                  {(cfg.protocol === 'exchange_ews' || cfg.protocol === 'exchange_graph') && (
                    <>
                      {cfg.protocol === 'exchange_ews' && (
                        <SettingsInput label="Exchange Server URL" value={cfg.exchangeServer || ''} onChange={(v) => updateEmailConfig(idx, { exchangeServer: v })} placeholder="https://mail.company.com/EWS/Exchange.asmx" />
                      )}
                      {cfg.protocol === 'exchange_graph' && (
                        <>
                          <SettingsInput label="Tenant ID" value={cfg.tenantId || ''} onChange={(v) => updateEmailConfig(idx, { tenantId: v })} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
                          <SettingsInput label="Client ID" value={cfg.clientId || ''} onChange={(v) => updateEmailConfig(idx, { clientId: v })} placeholder="App Registration 的应用程序 (客户端) ID" />
                          <SettingsInput label="Client Secret" value={cfg.clientSecret || ''} onChange={(v) => updateEmailConfig(idx, { clientSecret: v })} type="password" placeholder="App Registration 的客户端密码" />
                        </>
                      )}
                    </>
                  )}

                  {cfg.protocol === 'webhook' && (
                    <>
                      <SettingsInput label="Webhook URL" value={cfg.webhookUrl || ''} onChange={(v) => updateEmailConfig(idx, { webhookUrl: v })} placeholder="https://your-server/api/email-push" />
                      <SettingsInput label="Webhook Secret" value={cfg.webhookSecret || ''} onChange={(v) => updateEmailConfig(idx, { webhookSecret: v })} type="password" placeholder="用于验证签名的密钥" />
                    </>
                  )}

                  {cfg.protocol === 'richmail_web' && (
                    <>
                      <div className="text-[11px] text-text-muted bg-bg-tertiary border border-bg-border rounded-lg px-3 py-2">
                        IMAP 关闭时使用：后台用 requests 模拟网页登录读邮件。上方「用户名」填完整邮箱、「密码」填网页登录密码（明文，内部自动 MD5）。
                      </div>
                      <SettingsInput label="Webmail 地址" value={cfg.webmailUrl || ''} onChange={(v) => updateEmailConfig(idx, { webmailUrl: v })} placeholder="https://web.mail.example.com（不含 /webmail）" required />
                      <SettingsInput label="高级：webmail_extra (JSON，可空)" value={cfg.webmailExtra || ''} onChange={(v) => updateEmailConfig(idx, { webmailExtra: v })} placeholder='如 {"response_encoding":"gbk","inbox_fid":1}' />
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-text-secondary">校验 SSL 证书（内网自签建议关闭）</span>
                        <button
                          onClick={() => updateEmailConfig(idx, { webmailVerifySsl: !cfg.webmailVerifySsl })}
                          className={cn('w-9 h-5 rounded-full transition-colors relative', cfg.webmailVerifySsl ? 'bg-accent-green' : 'bg-bg-hover')}
                        >
                          <span className={cn('absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', cfg.webmailVerifySsl ? 'translate-x-4' : 'translate-x-0.5')} />
                        </button>
                      </div>
                    </>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <SettingsInput label="轮询间隔 (秒)" value={String(cfg.pollingInterval)} onChange={(v) => updateEmailConfig(idx, { pollingInterval: parseInt(v) || 60 })} type="number" />
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <button
                      onClick={() => handleTest(idx)}
                      disabled={testStatus[idx] === 'testing'}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-bg-tertiary border border-bg-border text-xs text-text-secondary hover:text-text-primary transition-colors disabled:opacity-50"
                    >
                      {testStatus[idx] === 'testing' ? <Loader2 size={11} className="animate-spin" /> : null}
                      测试连接
                    </button>
                    <div className="flex items-center gap-2 ml-auto">
                      <span className="text-xs text-text-muted">启用</span>
                      <button
                        onClick={() => updateEmailConfig(idx, { enabled: !cfg.enabled })}
                        className={cn('w-9 h-5 rounded-full transition-colors relative', cfg.enabled ? 'bg-accent-green' : 'bg-bg-hover')}
                      >
                        <span className={cn('absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform', cfg.enabled ? 'translate-x-4' : 'translate-x-0.5')} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <button
          onClick={() => {
            addEmailConfig({ ...DEFAULT_EMAIL })
            setExpandedIndex(settings.email.length)
          }}
          className="flex items-center gap-2 px-3 py-2 rounded-xl bg-bg-card border border-bg-border text-sm text-text-secondary hover:text-text-primary hover:border-bg-hover transition-colors"
        >
          <Plus size={13} /> 添加邮件账户
        </button>
        <button
          onClick={handleSave}
          className="flex-1 px-4 py-2 rounded-xl bg-accent-blue text-white text-sm font-medium hover:bg-accent-blue/80 transition-colors"
        >
          保存配置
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
