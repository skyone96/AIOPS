import { motion } from 'framer-motion'
import {
  MessageSquare, Plus, Settings, Inbox, AlertTriangle,
  ChevronLeft, Trash2, Cpu, BarChart2
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAppStore } from '@/store/appStore'
import { cn, timeAgo, truncate } from '@/utils/helpers'

export default function Sidebar() {
  const navigate = useNavigate()
  const {
    mode,
    sessions,
    activeSessionId,
    setActiveSession,
    deleteSession,
    createSession,
    setSidebarOpen,
    setRightPanelOpen,
    setRightPanelEmailFocus,
    setSettingsPanelOpen,
    alerts,
    emails,
  } = useAppStore()

  const unresolvedAlerts = alerts.filter((a) => a.status === 'firing').length
  const unreadEmails = emails.filter((e) => !e.isRead && e.requiresAction).length

  function handleNewSession() {
    const session = createSession(mode)
    navigate(`/chat/${session.id}`)
  }

  function handleSelectSession(id: string) {
    setActiveSession(id)
    navigate(`/chat/${id}`)
  }

  return (
    <motion.aside
      key="sidebar"
      initial={{ x: -240, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: -240, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 400, damping: 40 }}
      className="w-60 flex flex-col bg-bg-secondary border-r border-bg-border shrink-0 overflow-hidden"
    >
      {/* 顶部操作区 */}
      <div className="p-3 flex items-center justify-between border-b border-bg-border">
        <span className="text-xs font-medium text-text-secondary uppercase tracking-wider">会话历史</span>
        <div className="flex items-center gap-1">
          <button
            onClick={handleNewSession}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
            title="新建会话"
          >
            <Plus size={14} />
          </button>
          <button
            onClick={() => setSidebarOpen(false)}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
            title="收起侧边栏"
          >
            <ChevronLeft size={14} />
          </button>
        </div>
      </div>

      {/* 会话列表 */}
      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {sessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-24 text-text-muted text-xs">
            <MessageSquare size={20} className="mb-2 opacity-40" />
            暂无会话，点击 + 新建
          </div>
        ) : (
          sessions.map((session) => (
            <motion.div
              key={session.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              className={cn(
                'group flex items-center gap-2 px-2.5 py-2 rounded-xl cursor-pointer transition-colors',
                activeSessionId === session.id
                  ? 'bg-bg-hover text-text-primary'
                  : 'text-text-secondary hover:bg-bg-hover hover:text-text-primary'
              )}
              onClick={() => handleSelectSession(session.id)}
            >
              <div
                className={cn(
                  'w-1.5 h-1.5 rounded-full shrink-0',
                  session.mode === 'ops' ? 'bg-accent-blue' : 'bg-accent-green'
                )}
              />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-medium truncate">{session.title}</div>
                <div className="text-[10px] text-text-muted mt-0.5">
                  {session.messages.length} 条消息 · {timeAgo(session.updatedAt)}
                </div>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  deleteSession(session.id)
                }}
                className="opacity-0 group-hover:opacity-100 w-5 h-5 flex items-center justify-center rounded text-text-muted hover:text-accent-red transition-all"
              >
                <Trash2 size={11} />
              </button>
            </motion.div>
          ))
        )}
      </div>

      {/* 快捷状态区 */}
      <div className="p-2 border-t border-bg-border space-y-0.5">
        {mode === 'ops' && (
          <>
            <button
              className="nav-item w-full"
              onClick={() => {
                setRightPanelOpen(true)
                setRightPanelEmailFocus(true)
              }}
              title="查看待处理邮件"
            >
              <Inbox size={14} />
              <span className="text-xs flex-1">邮件待处理</span>
              {unreadEmails > 0 && (
                <span className="bg-accent-blue text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                  {unreadEmails}
                </span>
              )}
            </button>
          </>
        )}
        {mode === 'duty' && (
          <button
            className="nav-item w-full"
            onClick={() => {
              setRightPanelOpen(true)
            }}
            title="查看活跃告警"
          >
            <AlertTriangle size={14} />
            <span className="text-xs flex-1">活跃告警</span>
            {unresolvedAlerts > 0 && (
              <span className="bg-accent-red text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full animate-pulse">
                {unresolvedAlerts}
              </span>
            )}
          </button>
        )}
      </div>

      {/* 底部设置 */}
      <div className="p-2 border-t border-bg-border space-y-0.5">
        <button
          onClick={() => navigate('/skills')}
          className="nav-item w-full"
        >
          <Cpu size={14} />
          <span className="text-xs">Skill 专家库</span>
        </button>
        <button
          onClick={() => navigate('/report')}
          className="nav-item w-full"
        >
          <BarChart2 size={14} />
          <span className="text-xs">报表生成</span>
        </button>
        <button
          onClick={() => setSettingsPanelOpen(true)}
          className="nav-item w-full"
        >
          <Settings size={14} />
          <span className="text-xs">系统配置</span>
        </button>
      </div>
    </motion.aside>
  )
}
