import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { apiClient, updateBackendDutyApiConfig } from '@/utils/api'
import { SettingsInput } from './LLMSettings'

export default function DutySettings() {
  const { settings, updateSettings, updateDutyApiConfig } = useAppStore()
  const cfg = settings.duty
  const apiCfg = settings.dutyApi
  const [newContact, setNewContact] = useState('')
  const [apiSaved, setApiSaved] = useState(false)

  function update(partial: Partial<typeof cfg>) {
    updateSettings({ duty: { ...cfg, ...partial } })
  }

  async function handleSaveApi() {
    await updateBackendDutyApiConfig(apiCfg as unknown as Record<string, unknown>)
    setApiSaved(true)
    setTimeout(() => setApiSaved(false), 2000)
  }

  function addContact() {
    if (!newContact.trim()) return
    update({ escalateContacts: [...cfg.escalateContacts, newContact.trim()] })
    setNewContact('')
  }

  function removeContact(contact: string) {
    update({ escalateContacts: cfg.escalateContacts.filter((c) => c !== contact) })
  }

  async function handleSave() {
    await apiClient.post('/api/settings/duty', cfg)
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-text-primary mb-1">值班配置</h3>
        <p className="text-xs text-text-secondary">配置当前值班人员信息和自动升级上报规则。</p>
      </div>

      <SettingsInput
        label="值班人姓名"
        value={cfg.personName}
        onChange={(v) => update({ personName: v })}
        placeholder="张三"
        required
      />

      <SettingsInput
        label="值班人联系方式"
        value={cfg.personContact}
        onChange={(v) => update({ personContact: v })}
        placeholder="手机号或企业微信号"
      />

      <div className="grid grid-cols-2 gap-3">
        <SettingsInput
          label="值班开始时间"
          value={cfg.dutyStartTime || ''}
          onChange={(v) => update({ dutyStartTime: v })}
          placeholder="09:00"
        />
        <SettingsInput
          label="值班结束时间"
          value={cfg.dutyEndTime || ''}
          onChange={(v) => update({ dutyEndTime: v })}
          placeholder="18:00"
        />
      </div>

      <SettingsInput
        label="自动升级超时阈值（分钟）"
        value={String(cfg.autoEscalateAfterMinutes)}
        onChange={(v) => update({ autoEscalateAfterMinutes: parseInt(v) || 30 })}
        type="number"
        hint="告警超过此时间未处理时，Agent 将自动建议升级上报"
      />

      {/* 升级上报联系人 */}
      <div>
        <label className="text-xs font-medium text-text-secondary mb-2 block">升级上报联系人</label>
        <div className="space-y-1.5 mb-2">
          {cfg.escalateContacts.map((contact, i) => (
            <div key={i} className="flex items-center gap-2 px-3 py-2 bg-bg-card border border-bg-border rounded-xl">
              <span className="flex-1 text-sm text-text-secondary">{contact}</span>
              <button
                onClick={() => removeContact(contact)}
                className="text-text-muted hover:text-accent-red transition-colors"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            value={newContact}
            onChange={(e) => setNewContact(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addContact()}
            placeholder="姓名 / 手机号 / 企业微信"
            className="flex-1 bg-bg-card border border-bg-border rounded-xl px-3 py-2 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-accent-blue/60 transition-colors"
          />
          <button
            onClick={addContact}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-bg-hover border border-bg-border text-sm text-text-secondary hover:text-text-primary transition-colors"
          >
            <Plus size={13} /> 添加
          </button>
        </div>
      </div>

      <button
        onClick={handleSave}
        className="w-full px-4 py-2 rounded-xl bg-accent-blue text-white text-sm font-medium hover:bg-accent-blue/80 transition-colors"
      >
        保存值班配置
      </button>

      {/* 排班/变更外部 API 配置 */}
      <div className="pt-5 mt-1 border-t border-bg-border">
        <h3 className="text-sm font-semibold text-text-primary mb-1">排班 / 变更系统 API</h3>
        <p className="text-xs text-text-secondary mb-4">
          值班日历与当日变更的数据来源。首次使用请在此填写内网 API 地址和 Token。Token 保存在本地，不随代码进库，建议定期轮换。
        </p>
        <div className="space-y-3">
          <SettingsInput label="排班 API 地址" value={apiCfg.dutyApiUrl} onChange={(v) => updateDutyApiConfig({ dutyApiUrl: v })} placeholder="http://duty-api.example.com:8080/api" />
          <SettingsInput label="排班 API Token" value={apiCfg.dutyApiToken} onChange={(v) => updateDutyApiConfig({ dutyApiToken: v })} type="password" placeholder="访问令牌" />
          <SettingsInput label="变更 API 地址" value={apiCfg.changeApiUrl} onChange={(v) => updateDutyApiConfig({ changeApiUrl: v })} placeholder="http://change-api.example.com:8080/api" />
          <SettingsInput label="变更 API Token" value={apiCfg.changeApiToken} onChange={(v) => updateDutyApiConfig({ changeApiToken: v })} type="password" placeholder="访问令牌" />
        </div>
        <button
          onClick={handleSaveApi}
          className="w-full mt-4 px-4 py-2 rounded-xl bg-accent-blue text-white text-sm font-medium hover:bg-accent-blue/80 transition-colors"
        >
          {apiSaved ? '已保存 ✓' : '保存 API 配置'}
        </button>
      </div>
    </div>
  )
}
