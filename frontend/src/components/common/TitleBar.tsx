import { useState, useEffect } from 'react'
import { Minus, Square, X, Maximize2, Minimize2 } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { agentStatusLabel, agentStatusColor, cn } from '@/utils/helpers'
import ModeSwitch from './ModeSwitch'

export default function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false)
  const { agentState, backendConnected } = useAppStore()

  useEffect(() => {
    const electronAPI = (window as any).electronAPI
    if (!electronAPI) return
    electronAPI.window.isMaximized().then((m: boolean) => setIsMaximized(m))
    electronAPI.window.onMaximizeChange((m: boolean) => setIsMaximized(m))
  }, [])

  function handleMinimize() {
    ;(window as any).electronAPI?.window.minimize()
  }
  function handleMaximize() {
    ;(window as any).electronAPI?.window.maximize()
    setIsMaximized(!isMaximized)
  }
  function handleClose() {
    ;(window as any).electronAPI?.window.close()
  }

  return (
    <div
      className="drag-region h-10 flex items-center justify-between px-3 border-b border-bg-border bg-bg-secondary select-none shrink-0"
      style={{ zIndex: 100 }}
    >
      {/* 左侧：Logo + 标题 */}
      <div className="flex items-center gap-2 no-drag">
        <div className="w-5 h-5 rounded-lg bg-gradient-to-br from-accent-blue to-accent-purple flex items-center justify-center">
          <span className="text-xs font-bold text-white leading-none">A</span>
        </div>
        <span className="text-sm font-semibold text-text-primary">AIOps 智能体</span>
      </div>

      {/* 中间：模式切换 + Agent 状态 */}
      <div className="flex items-center gap-4 no-drag">
        <ModeSwitch />
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              'status-dot',
              backendConnected ? 'bg-accent-green' : 'bg-accent-red',
              backendConnected && agentState.status !== 'idle' ? 'animate-pulse' : ''
            )}
          />
          <span className={cn('text-xs', agentStatusColor(agentState.status))}>
            {agentState.status === 'using_tool' && agentState.currentToolName
              ? `调用: ${agentState.currentToolName}`
              : agentStatusLabel(agentState.status)}
          </span>
        </div>
      </div>

      {/* 右侧：窗口控制按钮 */}
      <div className="flex items-center no-drag">
        <button
          onClick={handleMinimize}
          className="w-10 h-8 flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-bg-hover rounded transition-colors"
        >
          <Minus size={14} />
        </button>
        <button
          onClick={handleMaximize}
          className="w-10 h-8 flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-bg-hover rounded transition-colors"
        >
          {isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
        <button
          onClick={handleClose}
          className="w-10 h-8 flex items-center justify-center text-text-muted hover:text-white hover:bg-accent-red rounded transition-colors"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
