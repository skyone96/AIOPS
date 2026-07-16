import { motion } from 'framer-motion'
import { Wrench, Shield, Mail, Ticket, AlertTriangle, Terminal, FileText, Zap } from 'lucide-react'
import type { AppMode } from '@/types'

interface Props {
  mode: AppMode
  onSend: (text: string) => void
}

const OPS_SUGGESTIONS = [
  { icon: <Mail size={14} />, text: '检查今天的待处理邮件并分析优先级', tag: '邮件处理' },
  { icon: <Ticket size={14} />, text: '查看所有未完成工单并生成处理方案', tag: '工单管理' },
  { icon: <FileText size={14} />, text: '分析最新邮件是否需要我处理，如需要请起草回复', tag: '邮件分析' },
  { icon: <Zap size={14} />, text: '处理 OPS-2024 工单并提交对应变更申请', tag: '变更管理' },
]

const DUTY_SUGGESTIONS = [
  { icon: <AlertTriangle size={14} />, text: '获取当前所有严重告警并分析影响范围', tag: '告警分析' },
  { icon: <Terminal size={14} />, text: '登录告警主机排查服务器资源使用情况', tag: '故障排查' },
  { icon: <Shield size={14} />, text: '分析最新告警并给出处理还是升级上报的建议', tag: '决策建议' },
  { icon: <Zap size={14} />, text: '生成当前值班周期的告警统计与处置报告', tag: '值班报告' },
]

export default function WelcomeScreen({ mode, onSend }: Props) {
  const isOps = mode === 'ops'
  const suggestions = isOps ? OPS_SUGGESTIONS : DUTY_SUGGESTIONS

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center h-full min-h-[400px] px-6"
    >
      {/* Logo & Greeting */}
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.1 }}
        className="mb-6 text-center"
      >
        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg ${
          isOps ? 'bg-accent-blue shadow-accent-blue/25' : 'bg-accent-green shadow-accent-green/25'
        }`}>
          {isOps ? (
            <Wrench size={24} className="text-white" />
          ) : (
            <Shield size={24} className="text-white" />
          )}
        </div>
        <h2 className="font-serif text-[1.7rem] font-semibold text-text-primary mb-2 tracking-wide">
          {isOps ? '运维智能助手' : '值班智能助手'}
        </h2>
        <p className="text-sm text-text-secondary max-w-md">
          {isOps
            ? '我可以帮您处理邮件、管理工单、自动填写变更申请，让运维工作更高效。'
            : '我可以获取告警、登录设备排查故障、分析影响范围，并为您提供处理或升级建议。'}
        </p>
      </motion.div>

      {/* 能力标签 */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.2 }}
        className="flex gap-2 flex-wrap justify-center mb-8"
      >
        {isOps ? (
          <>
            <CapabilityBadge color="blue" text="邮件智能分析" />
            <CapabilityBadge color="purple" text="工单自动处理" />
            <CapabilityBadge color="cyan" text="变更申请生成" />
            <CapabilityBadge color="green" text="资源自动调度" />
          </>
        ) : (
          <>
            <CapabilityBadge color="green" text="多系统告警接入" />
            <CapabilityBadge color="blue" text="SSH 自动登录" />
            <CapabilityBadge color="yellow" text="故障智能分析" />
            <CapabilityBadge color="red" text="升级上报建议" />
          </>
        )}
      </motion.div>

      {/* 快速指令 */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="w-full max-w-2xl"
      >
        <p className="text-xs text-text-muted text-center mb-3">快速开始</p>
        <div className="grid grid-cols-2 gap-2">
          {suggestions.map((s, i) => (
            <motion.button
              key={i}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 + i * 0.05 }}
              whileHover={{ scale: 1.01, backgroundColor: 'rgba(201,100,66,0.06)' }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onSend(s.text)}
              className="flex items-start gap-3 p-3.5 rounded-xl2 bg-bg-card border border-bg-border shadow-[0_1px_6px_rgba(42,40,35,0.05)] hover:border-accent-blue/30 hover:shadow-[0_3px_14px_rgba(42,40,35,0.08)] transition-all text-left group"
            >
              <span className="w-7 h-7 rounded-lg bg-bg-tertiary flex items-center justify-center text-text-muted group-hover:text-accent-blue group-hover:bg-accent-blue/10 transition-colors shrink-0">
                {s.icon}
              </span>
              <div className="min-w-0">
                <div className="text-xs text-text-secondary group-hover:text-text-primary transition-colors leading-relaxed">
                  {s.text}
                </div>
                <span className="text-[10px] text-text-muted mt-1 inline-block">{s.tag}</span>
              </div>
            </motion.button>
          ))}
        </div>
      </motion.div>
    </motion.div>
  )
}

function CapabilityBadge({ color, text }: { color: string; text: string }) {
  const colorMap: Record<string, string> = {
    blue: 'text-accent-blue bg-accent-blue/10 border-accent-blue/20',
    green: 'text-accent-green bg-accent-green/10 border-accent-green/20',
    purple: 'text-accent-purple bg-accent-purple/10 border-accent-purple/20',
    cyan: 'text-accent-cyan bg-accent-cyan/10 border-accent-cyan/20',
    yellow: 'text-accent-yellow bg-accent-yellow/10 border-accent-yellow/20',
    red: 'text-accent-red bg-accent-red/10 border-accent-red/20',
  }
  return (
    <span className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${colorMap[color] || ''}`}>
      {text}
    </span>
  )
}
