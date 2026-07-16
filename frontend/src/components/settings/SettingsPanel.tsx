import { motion } from 'framer-motion'
import { X, Brain, Mail, Ticket, Bell, Server, Shield, Network } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { cn } from '@/utils/helpers'
import LLMSettings from './LLMSettings'
import EmailSettings from './EmailSettings'
import TicketSettings from './TicketSettings'
import AlertSettings from './AlertSettings'
import SSHSettings from './SSHSettings'
import DutySettings from './DutySettings'
import WeChatSettings from './WeChatSettings'
import OpsOrderSettings from './OpsOrderSettings'
import { MessageCircle } from 'lucide-react'

const TABS = [
  { key: 'llm', label: '大模型', icon: <Brain size={14} /> },
  { key: 'email', label: '邮件系统', icon: <Mail size={14} /> },
  { key: 'ticket', label: '工单/变更', icon: <Ticket size={14} /> },
  { key: 'ops_order', label: '开网工单配置', icon: <Network size={14} /> },
  { key: 'alert', label: '告警系统', icon: <Bell size={14} /> },
  { key: 'ssh', label: 'SSH 主机', icon: <Server size={14} /> },
  { key: 'duty', label: '值班配置', icon: <Shield size={14} /> },
  { key: 'wechat', label: '企业微信', icon: <MessageCircle size={14} /> },
]

export default function SettingsPanel() {
  const { setSettingsPanelOpen, activeSettingsTab, setActiveSettingsTab } = useAppStore()

  function renderContent() {
    switch (activeSettingsTab) {
      case 'llm': return <LLMSettings />
      case 'email': return <EmailSettings />
      case 'ticket': return <TicketSettings />
      case 'ops_order': return <OpsOrderSettings />
      case 'alert': return <AlertSettings />
      case 'ssh': return <SSHSettings />
      case 'duty': return <DutySettings />
      case 'wechat': return <WeChatSettings />
      default: return <LLMSettings />
    }
  }

  return (
    <>
      {/* 遮罩 */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/50 z-40"
        onClick={() => setSettingsPanelOpen(false)}
      />

      {/* 设置抽屉 */}
      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 38 }}
        className="fixed right-0 top-0 bottom-0 w-[680px] bg-bg-secondary border-l border-bg-border z-50 flex flex-col shadow-2xl"
      >
        {/* 头部 */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-bg-border shrink-0">
          <h2 className="text-base font-semibold text-text-primary">系统配置</h2>
          <button
            onClick={() => setSettingsPanelOpen(false)}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* 左侧标签导航 */}
          <div className="w-40 border-r border-bg-border p-3 space-y-0.5 shrink-0">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveSettingsTab(tab.key)}
                className={cn(
                  'nav-item w-full text-left',
                  activeSettingsTab === tab.key ? 'active bg-bg-hover text-text-primary' : ''
                )}
              >
                <span className={activeSettingsTab === tab.key ? 'text-accent-blue' : ''}>{tab.icon}</span>
                <span className="text-xs">{tab.label}</span>
              </button>
            ))}
          </div>

          {/* 右侧内容区 */}
          <div className="flex-1 overflow-y-auto p-6">
            {renderContent()}
          </div>
        </div>
      </motion.div>
    </>
  )
}
