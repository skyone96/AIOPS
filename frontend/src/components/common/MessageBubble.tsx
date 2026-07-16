import { memo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism'
import { Bot, Clock } from 'lucide-react'
import { cn, formatTime } from '@/utils/helpers'
import type { ChatMessage } from '@/types'

interface Props {
  message: ChatMessage
}

const MessageBubble = memo(function MessageBubble({ message }: Props) {
  const isUser = message.role === 'user'
  const isAssistant = message.role === 'assistant'

  if (isUser) {
    return (
      <div className="flex justify-end animate-fade-in">
        <div className="max-w-[78%]">
          <div className="message-user text-sm text-text-primary leading-relaxed whitespace-pre-wrap">
            {message.content}
          </div>
          <div className="text-[10px] text-text-muted mt-1 text-right pr-1">
            {formatTime(message.timestamp, 'HH:mm')}
          </div>
        </div>
      </div>
    )
  }

  if (isAssistant) {
    return (
      <div className="flex gap-2.5 animate-fade-in">
        {/* Avatar：赤陶橙圆角方块，与整体暖色主题一致 */}
        <div className="w-7 h-7 rounded-lg bg-accent-blue flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
          <Bot size={14} className="text-white" />
        </div>

        <div className="flex-1 min-w-0">
          <div className={cn(
            'message-assistant text-sm text-text-primary leading-relaxed prose max-w-none',
            message.streaming && message.content === '' ? 'min-h-[2rem]' : ''
          )}>
            {message.content ? (
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  code(props) {
                    const { children, className, node, ...rest } = props
                    const match = /language-(\w+)/.exec(className || '')
                    return match ? (
                      <SyntaxHighlighter
                        style={oneLight as any}
                        language={match[1]}
                        PreTag="div"
                        customStyle={{
                          margin: '0.5rem 0',
                          borderRadius: '0.625rem',
                          fontSize: '0.78rem',
                          background: '#FBFAF6',
                          border: '1px solid #E2DFD2',
                        }}
                      >
                        {String(children).replace(/\n$/, '')}
                      </SyntaxHighlighter>
                    ) : (
                      <code
                        {...rest}
                        className="bg-bg-tertiary text-accent-cyan px-1.5 py-0.5 rounded text-[0.8em] font-mono"
                      >
                        {children}
                      </code>
                    )
                  },
                  table: ({ children }) => (
                    <div className="overflow-x-auto my-2">
                      <table className="text-xs border-collapse w-full">{children}</table>
                    </div>
                  ),
                  th: ({ children }) => (
                    <th className="border border-bg-border bg-bg-tertiary px-3 py-1.5 text-left text-text-secondary font-medium">
                      {children}
                    </th>
                  ),
                  td: ({ children }) => (
                    <td className="border border-bg-border px-3 py-1.5 text-text-primary">{children}</td>
                  ),
                  blockquote: ({ children }) => (
                    <blockquote className="border-l-2 border-accent-blue/40 pl-3 text-text-secondary italic my-2">
                      {children}
                    </blockquote>
                  ),
                  h1: ({ children }) => <h1 className="text-base font-bold text-text-primary mt-3 mb-1">{children}</h1>,
                  h2: ({ children }) => <h2 className="text-sm font-semibold text-text-primary mt-2 mb-1">{children}</h2>,
                  h3: ({ children }) => <h3 className="text-sm font-medium text-text-primary mt-2 mb-1">{children}</h3>,
                  ul: ({ children }) => <ul className="list-disc list-inside space-y-0.5 my-1 text-text-primary">{children}</ul>,
                  ol: ({ children }) => <ol className="list-decimal list-inside space-y-0.5 my-1 text-text-primary">{children}</ol>,
                  li: ({ children }) => <li className="text-sm">{children}</li>,
                  p: ({ children }) => <p className="my-1 text-sm">{children}</p>,
                  a: ({ href, children }) => (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="text-accent-blue hover:underline">
                      {children}
                    </a>
                  ),
                  strong: ({ children }) => <strong className="font-semibold text-text-primary">{children}</strong>,
                }}
              >
                {message.content}
              </ReactMarkdown>
            ) : (
              message.streaming && (
                <span className="inline-flex gap-1 items-center text-text-muted text-xs">
                  <span className="loading-dot w-1 h-1 bg-text-muted rounded-full" />
                  <span className="loading-dot w-1 h-1 bg-text-muted rounded-full" />
                  <span className="loading-dot w-1 h-1 bg-text-muted rounded-full" />
                </span>
              )
            )}
            {/* 流式光标 */}
            {message.streaming && message.content && (
              <span className="inline-block w-0.5 h-3.5 bg-accent-blue ml-0.5 animate-pulse" />
            )}
          </div>

          {/* 审批等待提示 */}
          {message.requireApproval && !message.approved && (
            <div className="mt-2 flex items-center gap-2 text-xs text-accent-yellow">
              <Clock size={12} className="animate-pulse" />
              <span>等待您的审批确认...</span>
            </div>
          )}

          <div className="text-[10px] text-text-muted mt-1">
            {formatTime(message.timestamp, 'HH:mm')}
          </div>
        </div>
      </div>
    )
  }

  return null
})

export default MessageBubble
