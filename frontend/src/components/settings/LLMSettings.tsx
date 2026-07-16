import { useState } from 'react'
import { CheckCircle, XCircle, Loader2, Info } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { updateBackendLLMConfig, apiClient } from '@/utils/api'
import { cn } from '@/utils/helpers'
import ErrorDetailModal from '@/components/common/ErrorDetailModal'

const PROVIDERS = [
  { key: 'openai_compatible', label: 'OpenAI 兼容接口', desc: '支持 ChatGPT、Qwen、DeepSeek、本地 Ollama 等' },
  { key: 'azure_openai', label: 'Azure OpenAI', desc: '微软 Azure OpenAI 服务' },
  { key: 'anthropic', label: 'Anthropic (Claude)', desc: 'Claude 系列模型' },
  { key: 'local', label: '本地模型', desc: 'vLLM / FastChat 本地部署 API' },
]

const DEFAULT_URLS: Record<string, string> = {
  openai_compatible: 'https://api.openai.com/v1',
  azure_openai: 'https://{resource}.openai.azure.com',
  anthropic: 'https://api.anthropic.com',
  local: 'http://localhost:8000/v1',
}

export default function LLMSettings() {
  const { settings, updateLLMConfig } = useAppStore()
  const llm = settings.llm
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle')
  const [testMsg, setTestMsg] = useState('')
  const [errorModal, setErrorModal] = useState<string | null>(null)

  async function handleTest() {
    setTestStatus('testing')
    setTestMsg('')
    try {
      await updateBackendLLMConfig(llm as unknown as Record<string, unknown>)
      const res = await apiClient.post('/api/settings/llm/test', {})
      setTestStatus('ok')
      setTestMsg(res.data?.message || '连接成功')
    } catch (e: any) {
      setTestStatus('error')
      const detail = e?.response?.data?.detail || e.message || '连接失败，未返回详细信息'
      setTestMsg(detail)
      setErrorModal(String(detail))
    }
  }

  async function handleSave() {
    try {
      await updateBackendLLMConfig(llm as unknown as Record<string, unknown>)
    } catch (e) {
      console.error('Save LLM config failed:', e)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-text-primary mb-1">大模型配置</h3>
        <p className="text-xs text-text-secondary">配置 Agent 使用的语言模型 API，支持 OpenAI 兼容格式或本地部署模型。</p>
      </div>

      {/* Provider 选择 */}
      <div>
        <label className="settings-label">接口类型</label>
        <div className="grid grid-cols-2 gap-2 mt-2">
          {PROVIDERS.map((p) => (
            <button
              key={p.key}
              onClick={() => {
                updateLLMConfig({
                  provider: p.key as any,
                  baseUrl: DEFAULT_URLS[p.key] || '',
                })
              }}
              className={cn(
                'text-left p-3 rounded-xl border transition-colors',
                llm.provider === p.key
                  ? 'border-accent-blue/50 bg-accent-blue/10 text-text-primary'
                  : 'border-bg-border bg-bg-card text-text-secondary hover:border-bg-hover'
              )}
            >
              <div className="text-xs font-medium">{p.label}</div>
              <div className="text-[10px] text-text-muted mt-0.5">{p.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* 自定义名称 */}
      <SettingsInput
        label="配置名称（可选）"
        value={llm.label || ''}
        onChange={(v) => updateLLMConfig({ label: v })}
        placeholder="如：公司内部模型"
      />

      {/* Base URL */}
      <SettingsInput
        label="API Base URL"
        value={llm.baseUrl}
        onChange={(v) => updateLLMConfig({ baseUrl: v })}
        placeholder={DEFAULT_URLS[llm.provider]}
        required
      />

      {/* API Key */}
      <SettingsInput
        label="API Key"
        value={llm.apiKey}
        onChange={(v) => updateLLMConfig({ apiKey: v })}
        placeholder="sk-..."
        type="password"
        hint={llm.provider === 'local' ? '本地模型可填写任意字符或留空' : undefined}
      />

      {/* Model Name */}
      <SettingsInput
        label="模型名称"
        value={llm.modelName}
        onChange={(v) => updateLLMConfig({ modelName: v })}
        placeholder="gpt-4o / qwen-max / deepseek-chat"
        required
      />

      {/* 高级参数 */}
      <div className="grid grid-cols-3 gap-3">
        <SettingsInput
          label="Temperature"
          value={String(llm.temperature)}
          onChange={(v) => updateLLMConfig({ temperature: parseFloat(v) || 0.1 })}
          type="number"
          placeholder="0.1"
        />
        <SettingsInput
          label="Max Tokens"
          value={String(llm.maxTokens)}
          onChange={(v) => updateLLMConfig({ maxTokens: parseInt(v) || 4096 })}
          type="number"
          placeholder="4096"
        />
        <SettingsInput
          label="Context Window"
          value={String(llm.contextWindow)}
          onChange={(v) => updateLLMConfig({ contextWindow: parseInt(v) || 128000 })}
          type="number"
          placeholder="128000"
        />
      </div>

      {/* 流式输出开关 */}
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-medium text-text-primary">流式输出 (Streaming)</div>
          <div className="text-[11px] text-text-muted">实时逐字显示模型输出</div>
        </div>
        <button
          onClick={() => updateLLMConfig({ enableStreaming: !llm.enableStreaming })}
          className={cn(
            'w-10 h-5 rounded-full transition-colors relative',
            llm.enableStreaming ? 'bg-accent-blue' : 'bg-bg-hover'
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform',
              llm.enableStreaming ? 'translate-x-5' : 'translate-x-0.5'
            )}
          />
        </button>
      </div>

      {/* 测试连接 */}
      <div className="flex items-center gap-3 pt-2">
        <button
          onClick={handleTest}
          disabled={testStatus === 'testing'}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-bg-card border border-bg-border text-sm text-text-secondary hover:text-text-primary hover:border-bg-hover transition-colors disabled:opacity-50"
        >
          {testStatus === 'testing' ? (
            <Loader2 size={13} className="animate-spin" />
          ) : testStatus === 'ok' ? (
            <CheckCircle size={13} className="text-accent-green" />
          ) : testStatus === 'error' ? (
            <XCircle size={13} className="text-accent-red" />
          ) : null}
          测试连接
        </button>
        <button
          onClick={handleSave}
          className="flex-1 px-4 py-2 rounded-xl bg-accent-blue text-white text-sm font-medium hover:bg-accent-blue/80 transition-colors"
        >
          保存配置
        </button>
      </div>
      {testMsg && (
        <p className={cn('text-xs', testStatus === 'ok' ? 'text-accent-green' : 'text-accent-red')}>
          {testMsg}
        </p>
      )}

      {errorModal && (
        <ErrorDetailModal
          title="大模型连接测试失败"
          message={errorModal}
          onClose={() => setErrorModal(null)}
        />
      )}
    </div>
  )
}

// ── 通用设置输入 ──────────────────────────────────────────────────────────────
export function SettingsInput({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  required,
  hint,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  required?: boolean
  hint?: string
}) {
  return (
    <div>
      <label className="text-xs font-medium text-text-secondary mb-1.5 flex items-center gap-1">
        {label}
        {required && <span className="text-accent-red">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-bg-card border border-bg-border rounded-xl px-3 py-2 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-accent-blue/60 transition-colors"
      />
      {hint && (
        <p className="text-[10px] text-text-muted mt-1 flex items-center gap-1">
          <Info size={10} /> {hint}
        </p>
      )}
    </div>
  )
}
