import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import type {
  AppMode,
  AppSettings,
  ChatSession,
  ChatMessage,
  AgentState,
  Alert,
  Email,
  Ticket,
  ApprovalRequest,
  LLMConfig,
  EmailConfig,
  TicketSystemConfig,
  AlertSystemConfig,
  OpsOrderConfig,
  DutyApiConfig,
  UserInfo,
  DutyScheduleItem,
  DailyChange,
  ServiceRequest,
  NetworkTicket,
  CustomSkill,
  OrchestrationState,
  SubAgentState,
  OrchestrationPlan,
  ToolCall,
} from '@/types'

// ── 默认设置 ──────────────────────────────────────────────────────────────────
const defaultSettings: AppSettings = {
  llm: {
    provider: 'openai_compatible',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    modelName: 'gpt-4o',
    temperature: 0.1,
    maxTokens: 4096,
    contextWindow: 128000,
    enableStreaming: true,
    label: '默认模型',
  },
  email: [],
  ticketSystem: {
    type: 'mock',
    label: '工单系统',
    baseUrl: '',
    enabled: false,
  },
  alertSystem: {
    type: 'mock',
    label: '告警系统',
    baseUrl: '',
    pollingInterval: 30,
    enabled: false,
  },
  opsOrder: {
    baseUrl: '',
    username: '',
    password: '',
    verifySsl: false,
    cidrSegments: [],
    hefeiProcessGroup: '合肥网络',
    changeName: '生产例行变更',
    executeManner: '立即执行',
    pendingStatus: '待处理',
    enabled: false,
  },
  sshProfiles: [],
  duty: {
    personName: '',
    personContact: '',
    autoEscalateAfterMinutes: 30,
    escalateContacts: [],
  },
  dutyApi: {
    dutyApiUrl: '',
    dutyApiToken: '',
    changeApiUrl: '',
    changeApiToken: '',
  },
  theme: 'dark',
  language: 'zh-CN',
  backendPort: 18765,
  autoStart: false,
  minimizeToTray: true,
  skills: [],
}

// ── Store Interface ───────────────────────────────────────────────────────────
interface AppStore {
  // 应用模式
  mode: AppMode
  setMode: (mode: AppMode) => void

  // 设置
  settings: AppSettings
  updateSettings: (partial: Partial<AppSettings>) => void
  updateLLMConfig: (config: Partial<LLMConfig>) => void
  addEmailConfig: (config: EmailConfig) => void
  updateEmailConfig: (index: number, config: Partial<EmailConfig>) => void
  removeEmailConfig: (index: number) => void
  updateTicketConfig: (config: Partial<TicketSystemConfig>) => void
  updateAlertConfig: (config: Partial<AlertSystemConfig>) => void
  updateOpsOrderConfig: (config: Partial<OpsOrderConfig>) => void
  updateDutyApiConfig: (config: Partial<DutyApiConfig>) => void
  settingsLoaded: boolean
  setSettingsLoaded: (loaded: boolean) => void

  // 技能专家库
  addSkill: (skill: CustomSkill) => void
  removeSkill: (id: string) => void
  updateSkill: (id: string, partial: Partial<CustomSkill>) => void

  // 对话会话
  sessions: ChatSession[]
  activeSessionId: string | null
  createSession: (mode: AppMode) => ChatSession
  setActiveSession: (id: string) => void
  addMessage: (sessionId: string, message: ChatMessage) => void
  updateMessage: (sessionId: string, messageId: string, update: Partial<ChatMessage>) => void
  appendMessageContent: (sessionId: string, messageId: string, chunk: string) => void
  updateSessionTitle: (sessionId: string, title: string) => void
  clearSession: (sessionId: string) => void
  deleteSession: (sessionId: string) => void

  // Agent 状态
  agentState: AgentState
  setAgentState: (state: Partial<AgentState>) => void

  // 待审批队列
  pendingApprovals: ApprovalRequest[]
  addApproval: (req: ApprovalRequest) => void
  resolveApproval: (id: string, approved: boolean) => void

  // 告警（值班模式）
  alerts: Alert[]
  setAlerts: (alerts: Alert[]) => void
  updateAlert: (id: string, update: Partial<Alert>) => void

  // 邮件（运维模式）
  emails: Email[]
  setEmails: (emails: Email[]) => void
  updateEmail: (id: string, update: Partial<Email>) => void

  // 工单（运维模式）
  tickets: Ticket[]
  setTickets: (tickets: Ticket[]) => void
  updateTicket: (id: string, update: Partial<Ticket>) => void

  // 用户认证
  currentUser: UserInfo | null
  authToken: string | null
  isLoggedIn: boolean
  setCurrentUser: (user: UserInfo | null) => void
  setAuthToken: (token: string | null) => void
  login: (user: UserInfo, token: string) => void
  logout: () => void

  // 右侧面板数据
  dutySchedule: DutyScheduleItem[]
  setDutySchedule: (items: DutyScheduleItem[]) => void
  serviceRequests: ServiceRequest[]
  setServiceRequests: (items: ServiceRequest[]) => void
  networkTickets: NetworkTicket[]
  setNetworkTickets: (items: NetworkTicket[]) => void
  dailyChanges: DailyChange[]
  setDailyChanges: (items: DailyChange[]) => void

  // UI 状态
  sidebarOpen: boolean
  setSidebarOpen: (open: boolean) => void
  rightPanelOpen: boolean
  setRightPanelOpen: (open: boolean) => void
  rightPanelEmailFocus: boolean
  setRightPanelEmailFocus: (v: boolean) => void
  settingsPanelOpen: boolean
  setSettingsPanelOpen: (open: boolean) => void
  activeSettingsTab: string
  setActiveSettingsTab: (tab: string) => void
  backendConnected: boolean
  setBackendConnected: (connected: boolean) => void
  backendPort: number
  setBackendPort: (port: number) => void

  // 多 Agent 调度状态
  orchestration: OrchestrationState | null
  initOrchestration: (plan: OrchestrationPlan) => void
  startSubAgent: (agentId: string, info: any) => void
  appendSubAgentContent: (agentId: string, chunk: string) => void
  addSubAgentToolCall: (agentId: string, toolCall: ToolCall) => void
  updateSubAgentToolCall: (agentId: string, toolCallId: string, update: Partial<ToolCall>) => void
  completeSubAgent: (agentId: string, summary?: string) => void
  appendAggregatorContent: (chunk: string) => void
  finishOrchestration: (totalAgents: number) => void
  resetOrchestration: () => void
}

// ── Store Implementation ──────────────────────────────────────────────────────
export const useAppStore = create<AppStore>()(
  subscribeWithSelector((set, get) => ({
    // 模式
    mode: 'ops',
    setMode: (mode) => set({ mode }),

    // 设置
    settings: defaultSettings,
    settingsLoaded: false,
    setSettingsLoaded: (loaded) => set({ settingsLoaded: loaded }),
    updateSettings: (partial) =>
      set((state) => ({ settings: { ...state.settings, ...partial } })),
    updateLLMConfig: (config) =>
      set((state) => ({
        settings: {
          ...state.settings,
          llm: { ...state.settings.llm, ...config },
        },
      })),
    addEmailConfig: (config) =>
      set((state) => ({
        settings: {
          ...state.settings,
          email: [...state.settings.email, config],
        },
      })),
    updateEmailConfig: (index, config) =>
      set((state) => {
        const emails = [...state.settings.email]
        emails[index] = { ...emails[index], ...config }
        return { settings: { ...state.settings, email: emails } }
      }),
    removeEmailConfig: (index) =>
      set((state) => {
        const emails = state.settings.email.filter((_, i) => i !== index)
        return { settings: { ...state.settings, email: emails } }
      }),
    updateTicketConfig: (config) =>
      set((state) => ({
        settings: {
          ...state.settings,
          ticketSystem: { ...state.settings.ticketSystem, ...config },
        },
      })),
    updateAlertConfig: (config) =>
      set((state) => ({
        settings: {
          ...state.settings,
          alertSystem: { ...state.settings.alertSystem, ...config },
        },
      })),
    updateOpsOrderConfig: (config) =>
      set((state) => ({
        settings: {
          ...state.settings,
          opsOrder: { ...state.settings.opsOrder, ...config },
        },
      })),
    updateDutyApiConfig: (config) =>
      set((state) => ({
        settings: {
          ...state.settings,
          dutyApi: { ...state.settings.dutyApi, ...config },
        },
      })),
    addSkill: (skill) =>
      set((state) => ({
        settings: {
          ...state.settings,
          skills: [...state.settings.skills, skill],
        },
      })),
    removeSkill: (id) =>
      set((state) => ({
        settings: {
          ...state.settings,
          skills: state.settings.skills.filter((s) => s.id !== id),
        },
      })),
    updateSkill: (id, partial) =>
      set((state) => ({
        settings: {
          ...state.settings,
          skills: state.settings.skills.map((s) =>
            s.id === id ? { ...s, ...partial } : s
          ),
        },
      })),

    // 会话
    sessions: [],
    activeSessionId: null,
    createSession: (mode) => {
      const session: ChatSession = {
        id: `session_${Date.now()}`,
        title: mode === 'ops' ? '运维任务' : '值班巡检',
        mode,
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }
      set((state) => ({
        sessions: [session, ...state.sessions],
        activeSessionId: session.id,
      }))
      return session
    },
    setActiveSession: (id) => set({ activeSessionId: id }),
    addMessage: (sessionId, message) =>
      set((state) => ({
        sessions: state.sessions.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: [...s.messages, message],
                updatedAt: Date.now(),
              }
            : s
        ),
      })),
    updateMessage: (sessionId, messageId, update) =>
      set((state) => ({
        sessions: state.sessions.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: s.messages.map((m) =>
                  m.id === messageId ? { ...m, ...update } : m
                ),
              }
            : s
        ),
      })),
    appendMessageContent: (sessionId, messageId, chunk) =>
      set((state) => ({
        sessions: state.sessions.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: s.messages.map((m) =>
                  m.id === messageId
                    ? { ...m, content: m.content + chunk }
                    : m
                ),
              }
            : s
        ),
      })),
    updateSessionTitle: (sessionId, title) =>
      set((state) => ({
        sessions: state.sessions.map((s) =>
          s.id === sessionId ? { ...s, title } : s
        ),
      })),
    clearSession: (sessionId) =>
      set((state) => ({
        sessions: state.sessions.map((s) =>
          s.id === sessionId ? { ...s, messages: [] } : s
        ),
      })),
    deleteSession: (sessionId) =>
      set((state) => ({
        sessions: state.sessions.filter((s) => s.id !== sessionId),
        activeSessionId:
          state.activeSessionId === sessionId
            ? state.sessions[0]?.id || null
            : state.activeSessionId,
      })),

    // Agent 状态
    agentState: { status: 'idle' },
    setAgentState: (update) =>
      set((state) => ({ agentState: { ...state.agentState, ...update } })),

    // 审批
    pendingApprovals: [],
    addApproval: (req) =>
      set((state) => ({ pendingApprovals: [...state.pendingApprovals, req] })),
    resolveApproval: (id, _approved) =>
      set((state) => ({
        pendingApprovals: state.pendingApprovals.filter((a) => a.id !== id),
      })),

    // 告警
    alerts: [],
    setAlerts: (alerts) => set({ alerts }),
    updateAlert: (id, update) =>
      set((state) => ({
        alerts: state.alerts.map((a) => (a.id === id ? { ...a, ...update } : a)),
      })),

    // 邮件
    emails: [],
    setEmails: (emails) => set({ emails }),
    updateEmail: (id, update) =>
      set((state) => ({
        emails: state.emails.map((e) => (e.id === id ? { ...e, ...update } : e)),
      })),

    // 工单
    tickets: [],
    setTickets: (tickets) => set({ tickets }),
    updateTicket: (id, update) =>
      set((state) => ({
        tickets: state.tickets.map((t) => (t.id === id ? { ...t, ...update } : t)),
      })),

    // 用户认证
    currentUser: null,
    authToken: null,
    isLoggedIn: false,
    setCurrentUser: (user) => set({ currentUser: user, isLoggedIn: !!user }),
    setAuthToken: (token) => set({ authToken: token }),
    login: (user, token) => set({ currentUser: user, authToken: token, isLoggedIn: true }),
    logout: () => set({
      currentUser: null,
      authToken: null,
      isLoggedIn: false,
      dutySchedule: [],
      serviceRequests: [],
      networkTickets: [],
      dailyChanges: [],
    }),

    // 右侧面板数据
    dutySchedule: [],
    setDutySchedule: (items) => set({ dutySchedule: items }),
    serviceRequests: [],
    setServiceRequests: (items) => set({ serviceRequests: items }),
    networkTickets: [],
    setNetworkTickets: (items) => set({ networkTickets: items }),
    dailyChanges: [],
    setDailyChanges: (items) => set({ dailyChanges: items }),

    // UI
    sidebarOpen: true,
    setSidebarOpen: (open) => set({ sidebarOpen: open }),
    rightPanelOpen: true,
    setRightPanelOpen: (open) => set({ rightPanelOpen: open }),
    rightPanelEmailFocus: false,
    setRightPanelEmailFocus: (v) => set({ rightPanelEmailFocus: v }),
    settingsPanelOpen: false,
    setSettingsPanelOpen: (open) => set({ settingsPanelOpen: open }),
    activeSettingsTab: 'llm',
    setActiveSettingsTab: (tab) => set({ activeSettingsTab: tab }),
    backendConnected: false,
    setBackendConnected: (connected) => set({ backendConnected: connected }),
    backendPort: 18765,
    setBackendPort: (port) => set({ backendPort: port }),

    // 多 Agent 调度状态
    orchestration: null,
    initOrchestration: (plan) => set({
      orchestration: {
        active: true,
        strategy: plan.strategy,
        complexity: plan.complexity,
        reason: plan.reason,
        subAgents: (plan.agents || []).map((info) => ({
          agentId: info.agent_id,
          info,
          status: 'pending',
          content: '',
          toolCalls: [],
          startTime: undefined,
        })),
        aggregatorContent: '',
        aggregatorDone: false,
        totalAgents: (plan.agents || []).length,
        completedAgents: 0,
      }
    }),
    startSubAgent: (agentId, info) => set((state) => {
      if (!state.orchestration) return {}
      const exists = state.orchestration.subAgents.find((a) => a.agentId === agentId)
      const newAgent: SubAgentState = {
        agentId,
        info,
        status: 'running',
        content: '',
        toolCalls: [],
        startTime: Date.now(),
      }
      return {
        orchestration: {
          ...state.orchestration,
          subAgents: exists
            ? state.orchestration.subAgents.map((a) =>
                a.agentId === agentId ? { ...a, status: 'running', startTime: Date.now() } : a
              )
            : [...state.orchestration.subAgents, newAgent],
        }
      }
    }),
    appendSubAgentContent: (agentId, chunk) => set((state) => {
      if (!state.orchestration) return {}
      return {
        orchestration: {
          ...state.orchestration,
          subAgents: state.orchestration.subAgents.map((a) =>
            a.agentId === agentId ? { ...a, content: a.content + chunk } : a
          ),
        }
      }
    }),
    addSubAgentToolCall: (agentId, toolCall) => set((state) => {
      if (!state.orchestration) return {}
      return {
        orchestration: {
          ...state.orchestration,
          subAgents: state.orchestration.subAgents.map((a) =>
            a.agentId === agentId
              ? { ...a, toolCalls: [...a.toolCalls, toolCall] }
              : a
          ),
        }
      }
    }),
    updateSubAgentToolCall: (agentId, toolCallId, update) => set((state) => {
      if (!state.orchestration) return {}
      return {
        orchestration: {
          ...state.orchestration,
          subAgents: state.orchestration.subAgents.map((a) =>
            a.agentId === agentId
              ? {
                  ...a,
                  toolCalls: a.toolCalls.map((tc) =>
                    tc.id === toolCallId ? { ...tc, ...update } : tc
                  ),
                }
              : a
          ),
        }
      }
    }),
    completeSubAgent: (agentId, summary) => set((state) => {
      if (!state.orchestration) return {}
      return {
        orchestration: {
          ...state.orchestration,
          completedAgents: state.orchestration.completedAgents + 1,
          subAgents: state.orchestration.subAgents.map((a) =>
            a.agentId === agentId
              ? { ...a, status: 'done', endTime: Date.now(), summary }
              : a
          ),
        }
      }
    }),
    appendAggregatorContent: (chunk) => set((state) => {
      if (!state.orchestration) return {}
      return {
        orchestration: {
          ...state.orchestration,
          aggregatorContent: state.orchestration.aggregatorContent + chunk,
        }
      }
    }),
    finishOrchestration: (totalAgents) => set((state) => {
      if (!state.orchestration) return {}
      return {
        orchestration: {
          ...state.orchestration,
          active: false,
          aggregatorDone: true,
          totalAgents,
        }
      }
    }),
    resetOrchestration: () => set({ orchestration: null }),
  }))
)
