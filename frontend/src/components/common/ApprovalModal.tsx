import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertTriangle, ShieldAlert, Mail, Ticket, Terminal, CheckCircle, X, Edit3, Eye
} from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { submitApproval } from '@/utils/api'
import { cn } from '@/utils/helpers'
import type { ApprovalRequest } from '@/types'

interface Props {
  approval: ApprovalRequest
}

const TYPE_CONFIG: Record<ApprovalRequest['type'], { icon: React.ReactNode; label: string; color: string }> = {
  email_send: { icon: <Mail size={16} />, label: '发送邮件', color: 'text-accent-blue' },
  ticket_update: { icon: <Ticket size={16} />, label: '更新工单', color: 'text-accent-purple' },
  change_submit: { icon: <Ticket size={16} />, label: '提交变更申请', color: 'text-accent-yellow' },
  ssh_command: { icon: <Terminal size={16} />, label: '执行远程命令', color: 'text-accent-cyan' },
  resource_dispatch: { icon: <ShieldAlert size={16} />, label: '调度资源', color: 'text-accent-green' },
  escalate: { icon: <AlertTriangle size={16} />, label: '升级上报', color: 'text-accent-red' },
}

const RISK_BADGE: Record<ApprovalRequest['riskLevel'], string> = {
  low: 'text-accent-green bg-accent-green/10 border-accent-green/20',
  medium: 'text-accent-yellow bg-accent-yellow/10 border-accent-yellow/20',
  high: 'text-accent-red bg-accent-red/10 border-accent-red/20',
}

const RISK_LABEL: Record<ApprovalRequest['riskLevel'], string> = {
  low: '低风险',
  medium: '中等风险',
  high: '高风险',
}

export default function ApprovalModal({ approval }: Props) {
  const [editMode, setEditMode] = useState(false)
  const [editedPreview, setEditedPreview] = useState(approval.preview)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { resolveApproval, updateMessage, sessions, activeSessionId } = useAppStore()

  const config = TYPE_CONFIG[approval.type]

  async function handleApprove() {
    setIsSubmitting(true)
    try {
      await submitApproval({
        approvalId: approval.id,
        approved: true,
        modifiedData: editMode ? { content: editedPreview } : undefined,
      })
      resolveApproval(approval.id, true)
      // 标记相关消息已审批
      if (activeSessionId) {
        const session = sessions.find((s) => s.id === activeSessionId)
        const msg = session?.messages.find((m) => m.approvalData?.id === approval.id)
        if (msg) {
          updateMessage(activeSessionId, msg.id, { approved: true, requireApproval: false })
        }
      }
    } catch (e) {
      console.error('Approval submit failed:', e)
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleReject() {
    setIsSubmitting(true)
    try {
      await submitApproval({ approvalId: approval.id, approved: false })
      resolveApproval(approval.id, false)
    } catch (e) {
      console.error('Rejection submit failed:', e)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      {/* 遮罩 */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50"
        onClick={handleReject}
      />

      {/* 弹窗 */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
        className="fixed inset-0 flex items-center justify-center z-50 p-4 pointer-events-none"
      >
        <div className="w-full max-w-lg bg-bg-card border border-bg-border rounded-2xl shadow-2xl pointer-events-auto">
          {/* 头部 */}
          <div className="flex items-start justify-between p-5 border-b border-bg-border">
            <div className="flex items-center gap-3">
              <div className={cn(
                'w-9 h-9 rounded-xl flex items-center justify-center',
                approval.riskLevel === 'high' ? 'bg-accent-red/15' :
                approval.riskLevel === 'medium' ? 'bg-accent-yellow/15' : 'bg-accent-blue/15'
              )}>
                <span className={config.color}>{config.icon}</span>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-text-primary">{config.label}</h3>
                <p className="text-xs text-text-secondary">{approval.title}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={cn('text-[11px] font-medium px-2.5 py-1 rounded-full border', RISK_BADGE[approval.riskLevel])}>
                {RISK_LABEL[approval.riskLevel]}
              </span>
            </div>
          </div>

          {/* 内容 */}
          <div className="p-5 space-y-4">
            {/* 说明 */}
            <p className="text-sm text-text-secondary">{approval.description}</p>

            {/* 操作预览 */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-text-secondary flex items-center gap-1.5">
                  <Eye size={12} /> 执行内容预览
                </span>
                <button
                  onClick={() => setEditMode(!editMode)}
                  className="text-[11px] text-accent-blue hover:underline flex items-center gap-1"
                >
                  <Edit3 size={11} />
                  {editMode ? '查看原始' : '编辑修改'}
                </button>
              </div>
              {editMode ? (
                <textarea
                  value={editedPreview}
                  onChange={(e) => setEditedPreview(e.target.value)}
                  className="w-full bg-bg-primary border border-accent-blue/40 rounded-xl p-3 text-xs font-mono text-text-primary outline-none resize-none min-h-[100px] max-h-[200px]"
                />
              ) : (
                <pre className="bg-bg-primary border border-bg-border rounded-xl p-3 text-xs font-mono text-text-secondary overflow-x-auto max-h-[200px] whitespace-pre-wrap">
                  {approval.preview}
                </pre>
              )}
            </div>

            {/* 高风险警告 */}
            {approval.riskLevel === 'high' && (
              <div className="flex items-start gap-2 bg-accent-red/10 border border-accent-red/20 rounded-xl p-3">
                <AlertTriangle size={13} className="text-accent-red mt-0.5 shrink-0" />
                <p className="text-xs text-accent-red">
                  此操作为高风险操作，将直接影响生产环境。请仔细确认内容后再批准。
                </p>
              </div>
            )}
          </div>

          {/* 操作按钮 */}
          <div className="flex items-center justify-end gap-3 p-5 pt-0">
            <button
              onClick={handleReject}
              disabled={isSubmitting}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm text-text-secondary border border-bg-border hover:border-accent-red/40 hover:text-accent-red transition-colors disabled:opacity-50"
            >
              <X size={14} />
              拒绝
            </button>
            <button
              onClick={handleApprove}
              disabled={isSubmitting}
              className={cn(
                'flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-medium transition-colors disabled:opacity-50',
                approval.riskLevel === 'high'
                  ? 'bg-accent-red text-white hover:bg-accent-red/80'
                  : 'bg-accent-blue text-white hover:bg-accent-blue/80'
              )}
            >
              <CheckCircle size={14} />
              {isSubmitting ? '处理中...' : editMode ? '修改并批准' : '批准执行'}
            </button>
          </div>
        </div>
      </motion.div>
    </>
  )
}
