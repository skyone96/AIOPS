import { useState } from 'react'
import { Save, AlertCircle } from 'lucide-react'
import { motion } from 'framer-motion'
import { updateBackendWeChatConfig, apiClient } from '@/utils/api'
import { useEffect } from 'react'

export default function WeChatSettings() {
  const [config, setConfig] = useState({
    corpId: '',
    agentId: '',
    secret: '',
    token: '',
    encodingAesKey: '',
    enabled: false
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiClient.get('/api/settings/wechat')
      .then(res => {
        if (res.data) {
          setConfig({
            corpId: res.data.corp_id || '',
            agentId: res.data.agent_id || '',
            secret: res.data.secret || '',
            token: res.data.token || '',
            encodingAesKey: res.data.encoding_aes_key || '',
            enabled: !!res.data.enabled
          })
        }
      })
      .catch(err => {
        console.error('Failed to load WeChat config:', err)
      })
      .finally(() => {
        setLoading(false)
      })
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setSuccess(false)
    try {
      await updateBackendWeChatConfig(config)
      setSuccess(true)
      setTimeout(() => setSuccess(false), 3000)
    } catch (err: any) {
      setError(err.message || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-medium text-text-primary">企业微信接入</h3>
        <div className="flex items-center gap-2">
          <label className="text-sm text-text-secondary">启用企业微信机器人</label>
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
            className="w-4 h-4 rounded border-bg-border bg-bg-tertiary text-accent-blue focus:ring-accent-blue/50 transition-colors"
          />
        </div>
      </div>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg flex items-start gap-2"
        >
          <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
          <span className="text-sm text-red-400">{error}</span>
        </motion.div>
      )}

      {success && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-3 bg-green-500/10 border border-green-500/20 rounded-lg"
        >
          <span className="text-sm text-green-400">配置已成功保存并生效</span>
        </motion.div>
      )}

      <div className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-text-secondary uppercase tracking-wider">
            企业 ID (CorpID)
          </label>
          <input
            type="text"
            value={config.corpId}
            onChange={(e) => setConfig({ ...config, corpId: e.target.value })}
            placeholder="例如: ww1234567890abcdef"
            className="w-full bg-bg-tertiary border border-bg-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-blue/50 focus:ring-1 focus:ring-accent-blue/50 transition-all placeholder:text-text-muted"
          />
          <p className="text-[11px] text-text-muted">在企业微信管理后台「我的企业」获取</p>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-text-secondary uppercase tracking-wider">
            应用 AgentId
          </label>
          <input
            type="text"
            value={config.agentId}
            onChange={(e) => setConfig({ ...config, agentId: e.target.value })}
            placeholder="例如: 1000002"
            className="w-full bg-bg-tertiary border border-bg-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-blue/50 focus:ring-1 focus:ring-accent-blue/50 transition-all placeholder:text-text-muted"
          />
          <p className="text-[11px] text-text-muted">自建应用的 ID</p>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-text-secondary uppercase tracking-wider">
            应用 Secret
          </label>
          <input
            type="password"
            value={config.secret}
            onChange={(e) => setConfig({ ...config, secret: e.target.value })}
            placeholder="请输入应用 Secret"
            className="w-full bg-bg-tertiary border border-bg-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-blue/50 focus:ring-1 focus:ring-accent-blue/50 transition-all placeholder:text-text-muted"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-text-secondary uppercase tracking-wider">
              Token (回调令牌)
            </label>
            <input
              type="text"
              value={config.token}
              onChange={(e) => setConfig({ ...config, token: e.target.value })}
              placeholder="接收消息服务器配置中的 Token"
              className="w-full bg-bg-tertiary border border-bg-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-blue/50 focus:ring-1 focus:ring-accent-blue/50 transition-all placeholder:text-text-muted"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-text-secondary uppercase tracking-wider">
              Encoding AES Key
            </label>
            <input
              type="text"
              value={config.encodingAesKey}
              onChange={(e) => setConfig({ ...config, encodingAesKey: e.target.value })}
              placeholder="消息加解密密钥"
              className="w-full bg-bg-tertiary border border-bg-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-blue/50 focus:ring-1 focus:ring-accent-blue/50 transition-all placeholder:text-text-muted"
            />
          </div>
        </div>
      </div>

      {/* 底部操作区 */}
      <div className="pt-4 border-t border-bg-border flex justify-end">
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 px-4 py-2 bg-accent-blue text-white rounded-lg text-sm font-medium hover:bg-accent-blue/90 focus:outline-none focus:ring-2 focus:ring-accent-blue/50 focus:ring-offset-2 focus:ring-offset-bg-primary transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? (
            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : (
            <Save size={16} />
          )}
          {saving ? '保存中...' : '保存配置'}
        </button>
      </div>
    </div>
  )
}
