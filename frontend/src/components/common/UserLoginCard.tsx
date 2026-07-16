import { useState } from 'react'
import { motion } from 'framer-motion'
import { User, LogIn, LogOut, Loader2, AlertCircle } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { loginApi, logoutApi, fetchDutySchedule, fetchServiceRequests, fetchNetworkTickets, fetchDailyChanges } from '@/utils/api'
import { cn } from '@/utils/helpers'

export default function UserLoginCard() {
  const {
    isLoggedIn,
    currentUser,
    authToken,
    login,
    logout,
    setDutySchedule,
    setServiceRequests,
    setNetworkTickets,
    setDailyChanges,
  } = useAppStore()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function loadPanelData(token: string) {
    try {
      const [dutyRes, srRes, ntRes, changeRes] = await Promise.all([
        fetchDutySchedule(token),
        fetchServiceRequests(token),
        fetchNetworkTickets(token),
        fetchDailyChanges(),
      ])
      setDutySchedule(dutyRes.data.schedule || [])
      setServiceRequests(srRes.data.requests || [])
      setNetworkTickets(ntRes.data.tickets || [])
      setDailyChanges(changeRes.data.changes || [])
    } catch (e) {
      console.warn('Failed to load panel data:', e)
    }
  }

  async function handleLogin() {
    if (!username.trim() || !password.trim()) {
      setError('请输入用户名和密码')
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await loginApi(username.trim(), password.trim())
      const { token, user } = res.data
      login(user, token)
      setUsername('')
      setPassword('')
      // 登录成功后加载面板数据
      await loadPanelData(token)
    } catch (err: any) {
      setError(err?.response?.data?.detail || '登录失败')
    } finally {
      setLoading(false)
    }
  }

  async function handleLogout() {
    if (authToken) {
      try {
        await logoutApi(authToken)
      } catch (e) {
        // ignore
      }
    }
    logout()
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') {
      handleLogin()
    }
  }

  if (isLoggedIn && currentUser) {
    return (
      <div className="bg-bg-card border border-bg-border rounded-xl p-3">
        <div className="flex items-center gap-2.5">
          {/* 头像 */}
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-accent-blue to-accent-purple flex items-center justify-center shrink-0">
            <span className="text-white text-xs font-bold">
              {currentUser.displayName.charAt(0)}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-medium text-text-primary truncate">
              {currentUser.displayName}
            </div>
            <div className="text-[10px] text-text-muted">
              {currentUser.role === 'admin' ? '管理员' :
               currentUser.role === 'duty_officer' ? '值班员' : '工程师'}
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-6 h-6 flex items-center justify-center rounded-lg text-text-muted hover:text-accent-red hover:bg-accent-red/10 transition-colors"
            title="退出登录"
          >
            <LogOut size={12} />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-bg-card border border-bg-border rounded-xl p-3">
      <div className="flex items-center gap-1.5 mb-2.5">
        <User size={12} className="text-text-muted" />
        <span className="text-xs font-semibold text-text-primary">用户登录</span>
      </div>
      <div className="space-y-2">
        <input
          type="text"
          placeholder="用户名"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
          className="w-full bg-bg-tertiary border border-bg-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary placeholder:text-text-muted outline-none focus:border-accent-blue/50 transition-colors disabled:opacity-50"
        />
        <input
          type="password"
          placeholder="密码"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
          className="w-full bg-bg-tertiary border border-bg-border rounded-lg px-2.5 py-1.5 text-xs text-text-primary placeholder:text-text-muted outline-none focus:border-accent-blue/50 transition-colors disabled:opacity-50"
        />
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-1 text-[10px] text-accent-red"
          >
            <AlertCircle size={10} />
            {error}
          </motion.div>
        )}
        <button
          onClick={handleLogin}
          disabled={loading}
          className={cn(
            'w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-all',
            loading
              ? 'bg-accent-blue/30 text-accent-blue cursor-wait'
              : 'bg-accent-blue text-white hover:bg-accent-blue/80'
          )}
        >
          {loading ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <LogIn size={12} />
          )}
          {loading ? '登录中...' : '登录'}
        </button>
        <div className="text-[9px] text-text-muted text-center">
          登录后可查看值班、工单及服务请求
        </div>
      </div>
    </div>
  )
}
