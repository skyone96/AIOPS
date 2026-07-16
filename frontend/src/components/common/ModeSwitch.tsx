import { motion } from 'framer-motion'
import { Wrench, Shield } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { cn } from '@/utils/helpers'
import type { AppMode } from '@/types'

const MODES: { key: AppMode; label: string; icon: React.ReactNode; color: string }[] = [
  {
    key: 'ops',
    label: '运维模式',
    icon: <Wrench size={12} />,
    color: 'text-accent-blue',
  },
  {
    key: 'duty',
    label: '值班模式',
    icon: <Shield size={12} />,
    color: 'text-accent-green',
  },
]

export default function ModeSwitch() {
  const { mode, setMode, createSession } = useAppStore()

  function handleSwitch(newMode: AppMode) {
    if (newMode === mode) return
    setMode(newMode)
    createSession(newMode)
  }

  return (
    <div className="relative flex items-center bg-bg-tertiary border border-bg-border rounded-xl p-0.5 gap-0.5">
      {/* 滑动背景 */}
      <motion.div
        className={cn(
          'absolute top-0.5 bottom-0.5 rounded-[10px]',
          mode === 'ops' ? 'bg-accent-blue/20 border border-accent-blue/40' : 'bg-accent-green/20 border border-accent-green/40'
        )}
        animate={{
          left: mode === 'ops' ? '2px' : '50%',
          width: 'calc(50% - 2px)',
        }}
        transition={{ type: 'spring', stiffness: 500, damping: 35 }}
      />

      {MODES.map(({ key, label, icon, color }) => (
        <button
          key={key}
          onClick={() => handleSwitch(key)}
          className={cn(
            'relative z-10 flex items-center gap-1.5 px-3 py-1 rounded-[10px] text-xs font-medium transition-colors duration-200',
            mode === key ? color : 'text-text-muted hover:text-text-secondary'
          )}
        >
          {icon}
          {label}
        </button>
      ))}
    </div>
  )
}
