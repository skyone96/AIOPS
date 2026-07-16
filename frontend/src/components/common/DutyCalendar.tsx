import { useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, ChevronRight, Sun, Moon, RefreshCw } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { loadEccworker, fetchDutySchedule } from '@/utils/api'
import { cn } from '@/utils/helpers'
import type { DutyScheduleItem } from '@/types'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate()
}

function getFirstDayOfWeek(year: number, month: number) {
  return new Date(year, month, 1).getDay()
}

function formatDate(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export default function DutyCalendar() {
  const { dutySchedule, isLoggedIn, authToken, setDutySchedule } = useAppStore()
  const today = new Date()
  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth, setViewMonth] = useState(today.getMonth())
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)

  async function handleSync() {
    if (syncing || !authToken) return
    setSyncing(true)
    try {
      await loadEccworker()                       // 触发后端从远端排班系统同步
      const res = await fetchDutySchedule(authToken)
      setDutySchedule(res.data?.schedule || [])   // 重新拉取并刷新日历
    } catch (e) {
      console.error('同步排班失败', e)
    } finally {
      setSyncing(false)
    }
  }

  // 将排班数据按日期索引
  const scheduleMap = useMemo(() => {
    const map = new Map<string, DutyScheduleItem[]>()
    dutySchedule.forEach((item) => {
      const existing = map.get(item.date) || []
      existing.push(item)
      map.set(item.date, existing)
    })
    return map
  }, [dutySchedule])

  const daysInMonth = getDaysInMonth(viewYear, viewMonth)
  const firstDay = getFirstDayOfWeek(viewYear, viewMonth)
  const todayStr = formatDate(today.getFullYear(), today.getMonth(), today.getDate())

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear(viewYear - 1)
      setViewMonth(11)
    } else {
      setViewMonth(viewMonth - 1)
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear(viewYear + 1)
      setViewMonth(0)
    } else {
      setViewMonth(viewMonth + 1)
    }
  }

  const selectedItems = selectedDate ? (scheduleMap.get(selectedDate) || []) : []

  return (
    <div className="bg-bg-card border border-bg-border rounded-xl p-3">
      {/* 标题 */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-text-primary">📅 值班日历</span>
        {isLoggedIn ? (
          <button
            onClick={handleSync}
            disabled={syncing}
            title="从排班系统同步最新值班数据"
            className="flex items-center gap-1 text-[10px] text-text-muted hover:text-accent-blue transition-colors disabled:opacity-50"
          >
            <RefreshCw size={11} className={cn(syncing && 'animate-spin')} />
            {syncing ? '同步中' : '同步排班'}
          </button>
        ) : (
          <span className="text-[10px] text-text-muted">请先登录</span>
        )}
      </div>

      {/* 月份导航 */}
      <div className="flex items-center justify-between mb-2">
        <button onClick={prevMonth} className="w-5 h-5 flex items-center justify-center rounded text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors">
          <ChevronLeft size={12} />
        </button>
        <span className="text-xs font-medium text-text-secondary">
          {viewYear}年{viewMonth + 1}月
        </span>
        <button onClick={nextMonth} className="w-5 h-5 flex items-center justify-center rounded text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors">
          <ChevronRight size={12} />
        </button>
      </div>

      {/* 星期头 */}
      <div className="grid grid-cols-7 gap-0.5 mb-1">
        {WEEKDAYS.map((d) => (
          <div key={d} className="text-center text-[9px] text-text-muted py-0.5">{d}</div>
        ))}
      </div>

      {/* 日期网格 */}
      <div className="grid grid-cols-7 gap-0.5">
        {Array.from({ length: firstDay }).map((_, i) => (
          <div key={`empty-${i}`} className="h-6" />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1
          const dateStr = formatDate(viewYear, viewMonth, day)
          const isToday = dateStr === todayStr
          const duties = scheduleMap.get(dateStr)
          const hasPrimary = duties?.some((d) => d.type === 'primary')
          const hasBackup = duties?.some((d) => d.type === 'backup')
          const isSelected = dateStr === selectedDate

          return (
            <button
              key={day}
              onClick={() => setSelectedDate(isSelected ? null : dateStr)}
              className={cn(
                'relative h-6 flex items-center justify-center rounded text-[10px] transition-all',
                isToday && !isSelected && 'bg-accent-blue/20 text-accent-blue font-bold',
                isSelected && 'bg-accent-blue text-white font-bold',
                !isToday && !isSelected && 'text-text-secondary hover:bg-bg-hover',
                !isLoggedIn && 'opacity-50 pointer-events-none'
              )}
            >
              {day}
              {/* 值班标识点 */}
              {(hasPrimary || hasBackup) && (
                <div className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 flex gap-0.5">
                  {hasPrimary && <div className="w-1 h-1 rounded-full bg-accent-blue" />}
                  {hasBackup && <div className="w-1 h-1 rounded-full bg-accent-yellow" />}
                </div>
              )}
            </button>
          )
        })}
      </div>

      {/* 图例 */}
      <div className="flex items-center gap-3 mt-2 pt-2 border-t border-bg-border">
        <div className="flex items-center gap-1">
          <div className="w-1.5 h-1.5 rounded-full bg-accent-blue" />
          <span className="text-[9px] text-text-muted">主班</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-1.5 h-1.5 rounded-full bg-accent-yellow" />
          <span className="text-[9px] text-text-muted">备班</span>
        </div>
      </div>

      {/* 选中日期的值班详情 */}
      <AnimatePresence>
        {selectedDate && selectedItems.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="mt-2 pt-2 border-t border-bg-border space-y-1.5">
              <span className="text-[10px] text-text-muted">{selectedDate} 值班安排</span>
              {selectedItems.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    'flex flex-col gap-1 px-2 py-1.5 rounded-lg text-[11px]',
                    item.type === 'primary'
                      ? 'bg-accent-blue/10 border border-accent-blue/20'
                      : 'bg-accent-yellow/10 border border-accent-yellow/20'
                  )}
                >
                  <div className="flex items-center gap-2">
                    {item.type === 'primary' ? (
                      <Sun size={11} className="text-accent-blue shrink-0" />
                    ) : (
                      <Moon size={11} className="text-accent-yellow shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className={cn(
                        'font-medium',
                        item.type === 'primary' ? 'text-accent-blue' : 'text-accent-yellow'
                      )}>
                        {item.type === 'primary' ? '主班' : '备班'} {item.startTime}–{item.endTime}
                      </div>
                    </div>
                  </div>
                  {/* 显示真实 API 返回的值班人员 */}
                  {item.workers && item.workers.length > 0 ? (
                    <div className="flex flex-wrap gap-1 pl-5">
                      {item.workers.map((w, idx) => (
                        <span
                          key={idx}
                          className={cn(
                            'px-1.5 py-0.5 rounded text-[10px] font-medium',
                            item.type === 'primary'
                              ? 'bg-accent-blue/20 text-accent-blue'
                              : 'bg-accent-yellow/20 text-accent-yellow'
                          )}
                        >
                          👤 {w}
                        </span>
                      ))}
                    </div>
                  ) : item.notes ? (
                    <div className="text-text-muted text-[10px] pl-5 truncate">{item.notes}</div>
                  ) : null}
                </div>
              ))}
            </div>
          </motion.div>
        )}
        {selectedDate && selectedItems.length === 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-2 pt-2 border-t border-bg-border">
              <span className="text-[10px] text-text-muted">{selectedDate} 无值班安排</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
