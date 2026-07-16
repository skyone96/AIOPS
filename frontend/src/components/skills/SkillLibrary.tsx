import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { 
  Plus, 
  Trash2, 
  Cpu, 
  Globe, 
  Power,
  PowerOff,
  Code2,
  AlertCircle,
  XCircle
} from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { CustomSkill, SkillTool } from '@/types'
import { cn, timeAgo } from '@/utils/helpers'

export default function SkillLibrary() {
  const { settings, addSkill, removeSkill, updateSkill } = useAppStore()
  const { skills } = settings
  
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)

  return (
    <div className="flex-1 flex flex-col h-full bg-bg-primary overflow-hidden relative">
      {/* Header */}
      <div className="flex-shrink-0 border-b border-bg-border p-6 flex justify-between items-center bg-bg-secondary/30 backdrop-blur-sm z-10">
        <div>
          <h1 className="text-2xl font-bold text-text-primary flex items-center gap-2">
            <Cpu className="text-accent-blue" />
            Skill 专家库
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            导入并管理自定义的 Agent 技能，扩展您的智能助理能力。
          </p>
        </div>
        <button
          onClick={() => setIsImportModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2 bg-accent-blue hover:bg-blue-600 text-white rounded-lg transition-colors shadow-lg shadow-blue-500/20 font-medium"
        >
          <Plus size={18} />
          导入 Skill
        </button>
      </div>

      {/* Grid Content */}
      <div className="flex-1 overflow-y-auto p-6 relative">
        {skills.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-text-muted">
            <div className="w-24 h-24 mb-4 rounded-full bg-bg-secondary flex items-center justify-center">
              <Cpu size={40} className="opacity-40" />
            </div>
            <p className="text-lg font-medium text-text-secondary">暂无已安装的 Skill</p>
            <p className="text-sm mt-1">点击右上角导入符合规范的 Skill JSON 定义</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            <AnimatePresence>
              {skills.map(skill => (
                <SkillCard 
                  key={skill.id} 
                  skill={skill} 
                  onToggle={() => updateSkill(skill.id, { enabled: !skill.enabled })}
                  onDelete={() => removeSkill(skill.id)}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Import Modal */}
      <AnimatePresence>
        {isImportModalOpen && (
          <ImportModal 
            onClose={() => setIsImportModalOpen(false)}
            onImport={(skill) => {
              addSkill(skill)
              setIsImportModalOpen(false)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function SkillCard({ skill, onToggle, onDelete }: { skill: CustomSkill, onToggle: () => void, onDelete: () => void }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className={cn(
        "group relative flex flex-col bg-bg-secondary border rounded-xl overflow-hidden transition-all duration-300 hover:shadow-lg",
        skill.enabled ? "border-accent-blue/30 shadow-blue-500/5" : "border-bg-border opacity-75 grayscale-[0.2]"
      )}
    >
      <div className="p-5 flex-1">
        <div className="flex justify-between items-start mb-3">
          <div className={cn("p-2 rounded-lg", skill.enabled ? "bg-blue-500/10 text-accent-blue" : "bg-bg-primary text-text-muted")}>
            <Code2 size={24} />
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onToggle}
              className={cn(
                "p-1.5 rounded-md transition-colors",
                skill.enabled ? "text-accent-green hover:bg-green-500/10" : "text-text-muted hover:bg-bg-hover"
              )}
              title={skill.enabled ? "点击禁用" : "点击启用"}
            >
              {skill.enabled ? <Power size={18} /> : <PowerOff size={18} />}
            </button>
            <button
              onClick={onDelete}
              className="p-1.5 rounded-md text-text-muted hover:text-accent-red hover:bg-red-500/10 opacity-0 group-hover:opacity-100 transition-all"
              title="删除此 Skill"
            >
              <Trash2 size={18} />
            </button>
          </div>
        </div>
        
        <h3 className="text-lg font-bold text-text-primary line-clamp-1 mb-1" title={skill.name}>
          {skill.name}
        </h3>
        <p className="text-sm text-text-secondary line-clamp-2 min-h-[40px] mb-4">
          {skill.description}
        </p>
        
        <div className="flex flex-wrap gap-2">
          {skill.tools.slice(0, 2).map((t, idx) => (
            <span key={idx} className="inline-flex items-center text-[10px] bg-bg-primary border border-bg-border px-2 py-1 rounded-md text-text-secondary">
              {t.name}
            </span>
          ))}
          {skill.tools.length > 2 && (
            <span className="inline-flex items-center text-[10px] bg-bg-primary border border-bg-border px-2 py-1 rounded-md text-text-muted">
              +{skill.tools.length - 2}
            </span>
          )}
        </div>
      </div>
      
      <div className="bg-bg-primary/50 px-5 py-3 border-t border-bg-border flex justify-between items-center">
        <div className="flex items-center gap-1.5 text-xs text-text-muted">
          {skill.endpoint ? <Globe size={12} /> : <Cpu size={12} />}
          <span className="truncate max-w-[120px]">
            {skill.endpoint ? new URL(skill.endpoint).host : '本地执行'}
          </span>
        </div>
        <span className="text-[10px] text-text-muted">
          {timeAgo(skill.createdAt)}
        </span>
      </div>
    </motion.div>
  )
}

function ImportModal({ onClose, onImport }: { onClose: () => void, onImport: (skill: CustomSkill) => void }) {
  const [jsonStr, setJsonStr] = useState('')
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  /** 从文本中提取 JSON：支持纯 JSON 或 Markdown 代码块包裹的 JSON */
  const extractJson = (text: string): string => {
    const mdMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/)
    if (mdMatch) return mdMatch[1].trim()
    return text.trim()
  }

  const handleImport = () => {
    try {
      const rawJson = extractJson(jsonStr)
      const parsed = JSON.parse(rawJson)
      if (!parsed.name || !parsed.description || !Array.isArray(parsed.tools)) {
        throw new Error("格式无效：缺少必要的 name, description 或 tools 数组。")
      }
      
      const newSkill: CustomSkill = {
        id: `skill_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name: parsed.name,
        description: parsed.description,
        author: parsed.author || '未知作者',
        version: parsed.version || '1.0.0',
        endpoint: parsed.endpoint,
        tools: parsed.tools.map((t: any) => ({
          name: t.name,
          description: t.description,
          input_schema: t.input_schema || t.parameters || {}
        })),
        enabled: true,
        createdAt: Date.now()
      }
      
      onImport(newSkill)
    } catch (e: any) {
      setError(e.message || "无效的 JSON / Markdown 格式")
    }
  }

  /** 处理本地文件上传（支持 .json 和 .md） */
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const content = ev.target?.result as string
      setJsonStr(content)
      setError(null)
    }
    reader.readAsText(file, 'utf-8')
    // 重置 input 以允许重复选择同一文件
    e.target.value = ''
  }

  const mockTemplate = {
    "name": "天气查询助手",
    "description": "提供全球各地实时天气查询功能",
    "author": "AIOps Team",
    "endpoint": "https://api.weather.mock/v1/tools",
    "tools": [
      {
        "name": "get_current_weather",
        "description": "获取指定城市的当前天气情况",
        "input_schema": {
          "type": "object",
          "properties": {
            "location": { "type": "string", "description": "城市名称，如北京" }
          },
          "required": ["location"]
        }
      }
    ]
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        className="bg-bg-secondary w-full max-w-2xl rounded-2xl shadow-2xl border border-bg-border overflow-hidden flex flex-col"
      >
        <div className="px-6 py-4 border-b border-bg-border flex justify-between items-center">
          <h2 className="text-lg font-bold text-text-primary">导入自定义 Skill</h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary">
            <XCircle size={20} />
          </button>
        </div>
        
        <div className="p-6 flex-1 overflow-y-auto">
          <p className="text-sm text-text-secondary mb-3">
            支持粘贴 JSON 配置，或从本地导入 <code className="text-accent-blue bg-bg-primary px-1 rounded">.json</code> / <code className="text-accent-blue bg-bg-primary px-1 rounded">.md</code> 文件（Markdown 代码块中的 JSON 将自动提取）。
          </p>
          {/* 本地文件导入 */}
          <div className="flex items-center gap-2 mb-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.md"
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-bg-primary border border-bg-border rounded-lg text-text-secondary hover:text-text-primary hover:border-accent-blue/40 transition-colors"
            >
              📂 选择 .json / .md 文件
            </button>
            {jsonStr && (
              <span className="text-xs text-accent-green">✓ 已加载文件内容，可预览后确认导入</span>
            )}
          </div>
          
          <div className="relative group">
            <textarea
              className="w-full h-64 bg-bg-primary text-text-primary font-mono text-sm p-4 rounded-xl border border-bg-border focus:border-accent-blue focus:ring-1 focus:ring-accent-blue outline-none resize-none"
              placeholder="在这里粘贴 JSON..."
              value={jsonStr}
              onChange={(e) => { setJsonStr(e.target.value); setError(null) }}
              spellCheck={false}
            />
            <button 
              onClick={() => setJsonStr(JSON.stringify(mockTemplate, null, 2))}
              className="absolute top-3 right-3 text-xs bg-bg-secondary border border-bg-border px-2 py-1 rounded text-text-secondary hover:text-text-primary opacity-0 group-hover:opacity-100 transition-opacity"
            >
              插入模板示例
            </button>
          </div>
          
          <AnimatePresence>
            {error && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }} 
                animate={{ opacity: 1, height: 'auto' }} 
                exit={{ opacity: 0, height: 0 }}
                className="mt-3 text-accent-red text-sm flex items-center gap-1.5"
              >
                <AlertCircle size={14} /> {error}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        
        <div className="px-6 py-4 border-t border-bg-border bg-bg-primary/50 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-text-secondary hover:text-text-primary transition-colors"
          >
            取消
          </button>
          <button
            onClick={handleImport}
            className="px-6 py-2 bg-accent-blue hover:bg-blue-600 text-white text-sm font-medium rounded-lg transition-colors shadow-md"
          >
            确认导入
          </button>
        </div>
      </motion.div>
    </div>
  )
}
