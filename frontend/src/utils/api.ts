import axios from 'axios'
import { useAppStore } from '@/store/appStore'
import { CustomSkill } from '@/types'

let _backendPort = 18765

export function setBackendPort(port: number) {
  _backendPort = port
}

export function getBaseURL() {
  return `http://127.0.0.1:${_backendPort}`
}

// Axios 实例
export const apiClient = axios.create({
  timeout: 60000,
  headers: { 'Content-Type': 'application/json' },
})

// 动态更新 baseURL
apiClient.interceptors.request.use((config) => {
  config.baseURL = getBaseURL()
  return config
})

// 错误处理
apiClient.interceptors.response.use(
  (res) => res,
  (error) => {
    if (axios.isAxiosError(error)) {
      if (!error.response) {
        useAppStore.getState().setBackendConnected(false)
      }
    }
    return Promise.reject(error)
  }
)

// ── API 接口封装 ──────────────────────────────────────────────────────────────

/** 健康检查 */
export async function healthCheck(): Promise<boolean> {
  try {
    await apiClient.get('/health')
    return true
  } catch {
    return false
  }
}

/** 更新后端的 LLM 配置 */
export async function updateBackendLLMConfig(config: Record<string, unknown>) {
  return apiClient.post('/api/settings/llm', config)
}

/** 更新后端的邮件配置 */
export async function updateBackendEmailConfig(configs: Record<string, unknown>[]) {
  return apiClient.post('/api/settings/email', { configs })
}

/** 更新后端的 Skills 配置 */
export async function updateBackendSkillsConfig(skills: CustomSkill[]) {
  return apiClient.post('/api/settings/skills', { skills })
}

/** 更新后端的告警系统配置 */
export async function updateBackendAlertConfig(config: Record<string, unknown>) {
  return apiClient.post('/api/settings/alert', config)
}

/** 更新后端的工单系统配置 */
export async function updateBackendTicketConfig(config: Record<string, unknown>) {
  return apiClient.post('/api/settings/ticket', config)
}

/** 更新后端的开网工单配置（含合肥网段） */
export async function updateBackendOpsOrderConfig(config: Record<string, unknown>) {
  return apiClient.post('/api/settings/ops-order', config)
}

/** 测试开网工单系统登录（明文取 token） */
export async function testOpsOrderLogin(config: Record<string, unknown>) {
  return apiClient.post('/api/settings/ops-order/test', config)
}

/** 发送对话消息 */
export async function updateBackendWeChatConfig(config: Record<string, unknown>) {
  return apiClient.post('/api/wechat/config', config)
}

export async function sendChatMessage(params: {
  sessionId: string
  message: string
  mode: string
}) {
  return apiClient.post('/api/chat/message', {
    session_id: params.sessionId,
    message: params.message,
    mode: params.mode
  })
}

/** 流式对话消息（SSE） - 返回 EventSource URL */
export function getStreamURL(sessionId: string) {
  return `${getBaseURL()}/api/chat/stream/${sessionId}`
}

/** 获取邮件列表 */
export async function fetchEmails(params?: {
  limit?: number
  unreadOnly?: boolean
}) {
  return apiClient.get('/api/ops/emails', { params })
}

/** 分析指定邮件 */
export async function analyzeEmail(emailId: string, sessionId: string) {
  return apiClient.post('/api/ops/emails/analyze', { emailId, sessionId })
}

/** 发送回复邮件 */
export async function sendEmailReply(params: {
  emailId: string
  to: string[]
  subject: string
  body: string
  sessionId: string
  approvalId: string
}) {
  return apiClient.post('/api/ops/emails/reply', params)
}

/** 获取工单列表 */
export async function fetchTickets(params?: {
  status?: string
  assignee?: string
  limit?: number
}) {
  return apiClient.get('/api/ops/tickets', { params })
}

/** 提交变更申请 */
export async function submitChangeRequest(params: {
  ticketId: string
  changeData: Record<string, unknown>
  sessionId: string
  approvalId: string
}) {
  return apiClient.post('/api/ops/change/submit', params)
}

/** 获取告警列表 */
export async function fetchAlerts(params?: {
  status?: string
  severity?: string
  limit?: number
}) {
  return apiClient.get('/api/duty/alerts', { params })
}

/** 启动告警诊断 Agent */
export async function startAlertDiagnosis(params: {
  alertId: string
  sessionId: string
}) {
  return apiClient.post('/api/duty/diagnose', params)
}

/** 审批操作 */
export async function submitApproval(params: {
  approvalId: string
  approved: boolean
  modifiedData?: Record<string, unknown>
}) {
  return apiClient.post('/api/approvals/resolve', {
    approval_id: params.approvalId,
    approved: params.approved,
    modified_data: params.modifiedData
  })
}

/** 停止当前 Agent */
export async function stopAgent(sessionId: string) {
  return apiClient.post('/api/chat/stop', { session_id: sessionId })
}

// ── SSE 流式输出工具 ──────────────────────────────────────────────────────────
export interface StreamEvent {
  type: 'text_delta' | 'tool_start' | 'tool_result' | 'approval_required' | 'done' | 'error'
      | 'orchestration_plan' | 'agent_start' | 'agent_done' | 'agent_error'
      | 'orchestration_done'
  data: unknown
}

export function createEventStream(
  sessionId: string,
  onEvent: (event: StreamEvent) => void,
  onDone?: () => void,
  onError?: (err: Error) => void
): () => void {
  const url = `${getBaseURL()}/api/chat/stream/${sessionId}`
  const es = new EventSource(url)

  es.onmessage = (event) => {
    try {
      const parsed: StreamEvent = JSON.parse(event.data)
      onEvent(parsed)
      if (parsed.type === 'done') {
        es.close()
        onDone?.()
      }
    } catch {
      console.error('Failed to parse SSE event:', event.data)
    }
  }

  es.onerror = (err) => {
    es.close()
    onError?.(new Error('SSE connection error'))
  }

  return () => es.close()
}

// ── 认证 API ─────────────────────────────────────────────────────────────────

/** 用户登录 */
export async function loginApi(username: string, password: string) {
  return apiClient.post('/api/auth/login', { username, password })
}

/** 用户登出 */
export async function logoutApi(token: string) {
  return apiClient.post('/api/auth/logout', {}, {
    headers: { Authorization: `Bearer ${token}` }
  })
}

/** 获取当前用户信息 */
export async function getCurrentUser(token: string) {
  return apiClient.get('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` }
  })
}

// ── 运维面板数据 API ──────────────────────────────────────────────────────────

/** 获取值班排班 */
export async function fetchDutySchedule(token: string) {
  return apiClient.get('/api/ops/duty-schedule', {
    headers: { Authorization: `Bearer ${token}` }
  })
}

/** 手动触发从远端排班系统同步数据到本地 */
export async function loadEccworker() {
  return apiClient.get('/api/ops/load-eccworker')
}

/** 保存值班/变更外部 API 配置（地址+Token） */
export async function updateBackendDutyApiConfig(config: Record<string, unknown>) {
  return apiClient.post('/api/settings/duty-api', config)
}

/** 获取服务请求列表 */
export async function fetchServiceRequests(token: string) {
  return apiClient.get('/api/ops/service-requests', {
    headers: { Authorization: `Bearer ${token}` }
  })
}

/** 获取开网工单列表 */
export async function fetchNetworkTickets(token: string) {
  return apiClient.get('/api/ops/network-tickets', {
    headers: { Authorization: `Bearer ${token}` }
  })
}

/** 获取当日变更列表（无需登录） */
export async function fetchDailyChanges() {
  return apiClient.get('/api/ops/daily-changes')
}

