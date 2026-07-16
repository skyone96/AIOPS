import { useState } from 'react'
import { motion } from 'framer-motion'
import { AlertCircle, X, Copy, Check } from 'lucide-react'

interface Props {
  title: string
  message: string
  onClose: () => void
}

/** 通用错误详情弹窗 —— 用于"测试连接"类操作失败时展示完整报错，便于排障。 */
export default function ErrorDetailModal({ title, message, onClose }: Props) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* 剪贴板不可用时静默忽略 */
    }
  }

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60]"
        onClick={onClose}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
        className="fixed inset-0 flex items-center justify-center z-[60] p-4 pointer-events-none"
      >
        <div className="w-full max-w-lg bg-bg-card border border-bg-border rounded-2xl shadow-2xl pointer-events-auto">
          <div className="flex items-start justify-between p-5 border-b border-bg-border">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent-red/15 flex items-center justify-center shrink-0">
                <AlertCircle size={16} className="text-accent-red" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
                <p className="text-xs text-text-secondary">连接测试失败，以下是详细报错信息</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-7 h-7 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors shrink-0"
            >
              <X size={14} />
            </button>
          </div>

          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-text-secondary">错误详情</span>
              <button
                onClick={handleCopy}
                className="flex items-center gap-1 text-[11px] text-text-muted hover:text-accent-blue transition-colors"
              >
                {copied ? <Check size={11} className="text-accent-green" /> : <Copy size={11} />}
                {copied ? '已复制' : '复制'}
              </button>
            </div>
            <pre className="bg-bg-primary border border-accent-red/20 rounded-xl p-3 text-xs font-mono text-accent-red overflow-x-auto max-h-[280px] whitespace-pre-wrap break-words">
              {message}
            </pre>
          </div>

          <div className="flex items-center justify-end p-5 pt-0">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm text-text-secondary border border-bg-border hover:border-bg-hover hover:text-text-primary transition-colors"
            >
              关闭
            </button>
          </div>
        </div>
      </motion.div>
    </>
  )
}
