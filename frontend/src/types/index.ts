// ── 应用全局类型定义 ──────────────────────────────────────────────────────────

export type AppMode = 'ops' | 'duty'

export type MessageRole = 'user' | 'assistant' | 'tool' | 'system'

export interface ToolCall {
  id: string
  name: string
  args: Record<string, unknown>
  result?: string
  status: 'pending' | 'running' | 'success' | 'error'
  startTime?: number
  endTime?: number
}

export interface ChatMessage {
  id: string
  role: MessageRole
  content: string
  toolCalls?: ToolCall[]
  timestamp: number
  streaming?: boolean
  requireApproval?: boolean
  approvalData?: ApprovalRequest
  approved?: boolean
}

export interface ChatSession {
  id: string
  title: string
  mode: AppMode
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
}

// ── 审批机制 ──────────────────────────────────────────────────────────────────
export interface ApprovalRequest {
  id: string
  type: 'email_send' | 'ticket_update' | 'change_submit' | 'ssh_command' | 'resource_dispatch' | 'escalate'
  title: string
  description: string
  preview: string              // 将要执行的操作预览（如邮件内容、命令）
  riskLevel: 'low' | 'medium' | 'high'
  metadata?: Record<string, unknown>
}

// ── LLM 配置 ─────────────────────────────────────────────────────────────────
export interface LLMConfig {
  provider: 'openai_compatible' | 'azure_openai' | 'anthropic' | 'local'
  baseUrl: string
  apiKey: string
  modelName: string
  temperature: number
  maxTokens: number
  contextWindow: number
  enableStreaming: boolean
  label?: string              // 自定义名称
}

// ── 邮件系统配置 ──────────────────────────────────────────────────────────────
export type EmailProtocol = 'imap_smtp' | 'exchange_ews' | 'exchange_graph' | 'webhook' | 'richmail_web'

export interface EmailConfig {
  protocol: EmailProtocol
  label: string
  // IMAP/SMTP
  imapHost?: string
  imapPort?: number
  imapSSL?: boolean
  smtpHost?: string
  smtpPort?: number
  smtpSSL?: boolean
  // Exchange
  exchangeServer?: string
  exchangeDomain?: string
  // Graph API
  tenantId?: string
  clientId?: string
  clientSecret?: string
  // Common
  username: string
  password?: string
  // Webhook
  webhookUrl?: string
  webhookSecret?: string
  // RichMail 网页模拟登录 (IMAP 关闭时)
  webmailUrl?: string
  webmailVerifySsl?: boolean
  webmailExtra?: string      // 高级：覆盖默认选择器/编码的 JSON
  // Polling
  pollingInterval: number    // seconds
  enabled: boolean
}

// ── 工单/变更系统配置 ─────────────────────────────────────────────────────────
export type TicketSystemType = 'jira' | 'servicenow' | 'custom_rest' | 'mock'

export interface TicketSystemConfig {
  type: TicketSystemType
  label: string
  baseUrl: string
  apiToken?: string
  username?: string
  password?: string
  projectKey?: string
  defaultAssignee?: string
  customHeaders?: Record<string, string>
  enabled: boolean
}

// ── 告警系统配置 ──────────────────────────────────────────────────────────────
export type AlertSystemType = 'zabbix' | 'prometheus_alertmanager' | 'grafana' | 'custom_webhook' | 'mock'

export interface AlertSystemConfig {
  type: AlertSystemType
  label: string
  baseUrl: string
  apiToken?: string
  username?: string
  password?: string
  pollingInterval: number
  severityFilter?: string[]
  enabled: boolean
}

// ── 开网工单配置 (NASP-ACL 防火墙工单) ─────────────────────────────────────────
export interface OpsOrderConfig {
  baseUrl: string
  username: string
  password: string
  verifySsl: boolean
  cidrSegments: string[]        // 合肥网段 (CIDR)，命中源/目的 IP 即判定合肥相关
  hefeiProcessGroup: string     // 合肥工单受理处理组，默认「合肥网络」
  changeName: string            // 非合肥提交配置就绪的变更类型，默认「生产例行变更」
  executeManner: string         // 非合肥提交配置就绪的执行方式，默认「立即执行」
  pendingStatus: string         // 待处理状态匹配子串，默认「待处理」
  enabled: boolean
}

// ── SSH 配置 ──────────────────────────────────────────────────────────────────
export interface SSHHostProfile {
  id: string
  label: string
  host: string
  port: number
  username: string
  authType: 'password' | 'key'
  password?: string
  privateKeyPath?: string
  tags?: string[]
}

// ── 值班配置 ──────────────────────────────────────────────────────────────────
export interface DutyConfig {
  personName: string
  personContact: string
  dutyStartTime?: string
  dutyEndTime?: string
  autoEscalateAfterMinutes: number
  escalateContacts: string[]
}

// 值班/变更外部 API 配置（覆盖后端内置默认；留空则用默认）
export interface DutyApiConfig {
  dutyApiUrl: string
  dutyApiToken: string
  changeApiUrl: string
  changeApiToken: string
}

// ── App 全局设置 ──────────────────────────────────────────────────────────────
export interface AppSettings {
  llm: LLMConfig
  email: EmailConfig[]
  ticketSystem: TicketSystemConfig
  alertSystem: AlertSystemConfig
  opsOrder: OpsOrderConfig
  sshProfiles: SSHHostProfile[]
  duty: DutyConfig
  dutyApi: DutyApiConfig
  theme: 'dark'
  language: 'zh-CN'
  backendPort: number
  autoStart: boolean
  minimizeToTray: boolean
  skills: CustomSkill[]
}

// ── 告警 ──────────────────────────────────────────────────────────────────────
export type AlertSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info'
export type AlertStatus = 'firing' | 'resolved' | 'suppressed' | 'acknowledged'

export interface Alert {
  id: string
  title: string
  description: string
  source: string
  severity: AlertSeverity
  status: AlertStatus
  host?: string
  service?: string
  tags?: Record<string, string>
  startsAt: number
  endsAt?: number
  handledBy?: string
  diagnosis?: string
}

// ── 邮件 ──────────────────────────────────────────────────────────────────────
export interface Email {
  id: string
  from: string
  to: string[]
  cc?: string[]
  subject: string
  body: string
  receivedAt: number
  labels?: string[]
  isRead: boolean
  requiresAction?: boolean
  analysis?: EmailAnalysis
}

export interface EmailAnalysis {
  intent: string
  urgency: 'urgent' | 'normal' | 'low'
  needsCurrentUser: boolean
  requiredResources?: string[]
  suggestedAction?: string
  draftReply?: string
}

// ── 工单 ──────────────────────────────────────────────────────────────────────
export type TicketStatus = 'open' | 'in_progress' | 'pending' | 'resolved' | 'closed'
export type TicketPriority = 'critical' | 'high' | 'medium' | 'low'

export interface Ticket {
  id: string
  key: string
  title: string
  description: string
  status: TicketStatus
  priority: TicketPriority
  assignee?: string
  reporter?: string
  createdAt: number
  updatedAt: number
  dueDate?: number
  tags?: string[]
  comments?: TicketComment[]
}

export interface TicketComment {
  id: string
  author: string
  body: string
  createdAt: number
}

// ── Agent 状态 ─────────────────────────────────────────────────────────────────
export type AgentStatus = 'idle' | 'thinking' | 'using_tool' | 'awaiting_approval' | 'error'

export interface AgentState {
  status: AgentStatus
  currentToolName?: string
  currentToolArgs?: string
  sessionId?: string
}

// ── 多 Agent 调度类型 ──────────────────────────────────────────────────────────
export type SubAgentStatus = 'pending' | 'running' | 'done' | 'error'
export type OrchestrationType = 'single' | 'parallel'
export type TaskComplexity = 'simple' | 'moderate' | 'complex'

export interface SubAgentInfo {
  agent_id: string
  name: string
  icon?: string
  description: string
  color?: string
}

export interface OrchestrationPlan {
  strategy: OrchestrationType
  reason: string
  complexity: TaskComplexity
  agents?: SubAgentInfo[]
}

export interface SubAgentState {
  agentId: string
  info: SubAgentInfo
  status: SubAgentStatus
  content: string          // 实时输出文本
  toolCalls: ToolCall[]
  startTime?: number
  endTime?: number
  summary?: string         // 完成时的摘要
}

export interface OrchestrationState {
  active: boolean
  strategy: OrchestrationType
  complexity: TaskComplexity
  reason: string
  subAgents: SubAgentState[]
  aggregatorContent: string  // 汇总 Agent 的输出
  aggregatorDone: boolean
  totalAgents: number
  completedAgents: number
}

// ── 值班排班 ──────────────────────────────────────────────────────────────────
export interface DutyScheduleItem {
  id: string
  date: string          // 'YYYY-MM-DD'
  startTime: string     // 'HH:mm'
  endTime: string       // 'HH:mm'
  type: 'primary' | 'backup'
  notes?: string
  workers?: string[]    // 真实 API 返回的值班人员列表
}

// ── 当日变更 ──────────────────────────────────────────────────────────────────
export interface DailyChange {
  ticketId: string
  description: string
  statusDescription: string
  lastName: string       // 负责人姓名
  changeType: string     // 变更类型：Standard / Emergency 等
  scheduleStartDate: string  // 'YYYY-MM-DD'
  scheduleEndDate: string
  requestType: string    // 请求类型：数据库变更 / 网络变更 等
}

// ── 服务请求 ──────────────────────────────────────────────────────────────────
export type ServiceRequestType = 'port_allocation' | 'line_connection' | 'resource_change' | 'other'
export type ServiceRequestStatus = 'pending' | 'processing' | 'completed' | 'rejected'

export interface ServiceRequest {
  id: string
  title: string
  type: ServiceRequestType
  status: ServiceRequestStatus
  priority: 'high' | 'medium' | 'low'
  requester: string
  description: string
  createdAt: number
  details?: Record<string, unknown>
}

// ── 开网工单 ──────────────────────────────────────────────────────────────────
export type NetworkTicketStatus = 'pending' | 'approved' | 'implemented' | 'rejected'

export interface NetworkTicket {
  id: string
  title: string
  status: NetworkTicketStatus
  priority: 'high' | 'medium' | 'low'
  sourceIp: string
  destIp: string
  sourcePort: string
  destPort: string
  protocol: 'TCP' | 'UDP' | 'ICMP' | 'ANY'
  firewallDevice?: string
  requester: string
  createdAt: number
  notes?: string
}

// ── 用户信息 ──────────────────────────────────────────────────────────────────
export interface UserInfo {
  username: string
  displayName: string
  role: string
  avatar?: string
}

// ── 技能专家库 (Skills) ───────────────────────────────────────────────────────
export interface SkillTool {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

export interface CustomSkill {
  id: string
  name: string
  description: string
  author?: string
  version?: string
  endpoint?: string       // 外部 API Endpoint (例如 MCP 服务器地址)
  tools: SkillTool[]
  enabled: boolean
  createdAt: number
}
