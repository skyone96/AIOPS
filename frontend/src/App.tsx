import { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import TitleBar from '@/components/common/TitleBar'
import Sidebar from '@/components/common/Sidebar'
import ChatPanel from '@/components/common/ChatPanel'
import OpsRightPanel from '@/components/common/OpsRightPanel'
import DutyRightPanel from '@/components/common/DutyRightPanel'
import SettingsPanel from '@/components/settings/SettingsPanel'
import ApprovalModal from '@/components/common/ApprovalModal'
import SkillLibrary from '@/components/skills/SkillLibrary'
import ReportPage from '@/components/report/ReportPage'
import { useAppStore } from '@/store/appStore'
import { healthCheck, setBackendPort, updateBackendSkillsConfig } from '@/utils/api'
import { sleep } from '@/utils/helpers'

export default function App() {
  const {
    settingsPanelOpen,
    sidebarOpen,
    pendingApprovals,
    backendConnected,
    setBackendConnected,
    setBackendPort: storeSetBackendPort,
    settings,
    setSettingsLoaded,
    sessions,
    createSession,
    mode,
    rightPanelOpen,
  } = useAppStore()

  // 初始化：从 Electron Store 读取设置
  useEffect(() => {
    async function init() {
      // 获取后端端口
      let port = 18765
      try {
        const electronAPI = (window as any).electronAPI
        if (electronAPI) {
          port = await electronAPI.backend.getPort()
          storeSetBackendPort(port)
          setBackendPort(port)

          // 读取存储的设置
          const saved = await electronAPI.store.getAll()
          if (saved?.settings) {
            useAppStore.getState().updateSettings(saved.settings)
          }
        }
      } catch (e) {
        console.warn('Not in Electron context, using defaults')
      }

      setSettingsLoaded(true)

      // 轮询检查后端连接
      let retries = 0
      while (retries < 20) {
        const ok = await healthCheck()
        if (ok) {
          setBackendConnected(true)
          break
        }
        await sleep(1000)
        retries++
      }
    }
    init()
  }, [])

  // 自动保存设置到 Electron Store 和后端
  useEffect(() => {
    const electronAPI = (window as any).electronAPI
    if (useAppStore.getState().settingsLoaded) {
      if (electronAPI) {
        electronAPI.store.set('settings', settings).catch(console.warn)
      }
      // 每次 settings 变化时，将 skills 同步给后端，使自定义技能生效
      updateBackendSkillsConfig(settings.skills).catch(console.warn)
    }
  }, [settings])

  // 如果没有任何会话，自动创建一个
  useEffect(() => {
    if (sessions.length === 0) {
      createSession(mode)
    }
  }, [])

  return (
    <div className="flex flex-col h-screen bg-bg-primary overflow-hidden">
      {/* 自定义标题栏 */}
      <TitleBar />

      {/* 主体区域 */}
      <div className="flex flex-1 overflow-hidden">
        {/* 侧边栏 */}
        <AnimatePresence initial={false}>
          {sidebarOpen && <Sidebar />}
        </AnimatePresence>

        {/* 中央对话区 */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <Routes>
            <Route path="/" element={<Navigate to="/chat" replace />} />
            <Route path="/chat" element={<ChatPanel />} />
            <Route path="/chat/:sessionId" element={<ChatPanel />} />
            <Route path="/skills" element={<SkillLibrary />} />
            <Route path="/report" element={<ReportPage />} />
          </Routes>
        </div>

        {/* 右侧信息面板（根据模式切换） */}
        <AnimatePresence initial={false}>
          {mode === 'ops' && rightPanelOpen && <OpsRightPanel />}
          {mode === 'duty' && rightPanelOpen && <DutyRightPanel />}
        </AnimatePresence>
      </div>

      {/* 设置面板（抽屉） */}
      <AnimatePresence>
        {settingsPanelOpen && <SettingsPanel />}
      </AnimatePresence>

      {/* 人工审批弹窗 */}
      <AnimatePresence>
        {pendingApprovals.length > 0 && (
          <ApprovalModal approval={pendingApprovals[0]} />
        )}
      </AnimatePresence>
    </div>
  )
}
