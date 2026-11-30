import { useEffect, useRef, useState } from 'react'
import { Button, Card, Typography } from 'antd'
import { t, useLocale } from '../i18n'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { attachAgentAudioBridge } from '../services/agentAudioBridge'
import { agentInstallRegistry } from '../services/agentInstallState'
import { LoaderCircle, Check } from 'lucide-react'
import { openAgentUi } from '../services/harness'

type PythonAgentWorkspaceProps = {
  id: string
  title: string
  theme?: 'light' | 'dark'
  accent?: 'mint' | 'indigo' | 'amber' | 'rose'
}

export function PythonAgentWorkspace({ id, title, theme = 'light', accent = 'mint' }: PythonAgentWorkspaceProps) {
  const locale = useLocale()
  const frameRef = useRef<HTMLIFrameElement>(null)
  const timerRef = useRef<number | undefined>(undefined)
  const [stages, setStages] = useState<{ message: string; elapsedMs: number }[]>([])
  const [elapsed, setElapsed] = useState(0)
  const [pageReady, setPageReady] = useState(false)
  const [session, setSession] = useState<{ url: string; title: string } | null>(null)
  useEffect(() => {
    if (!session || !pageReady) return
    frameRef.current?.contentWindow?.postMessage({ type: 'toolkits-theme', theme, accent, locale }, new URL(session.url).origin)
  }, [session, pageReady, theme, accent, locale])
  useEffect(() => {
    if (session && frameRef.current) {
      return attachAgentAudioBridge({ id: id, session, frame: frameRef.current })
    }
    return undefined
  }, [id, session])
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let canceled = false
    let unlisten: UnlistenFn | undefined
    const started = Date.now()
    const timer = window.setInterval(() => setElapsed((Date.now() - started) / 1000), 250)
    timerRef.current = timer
    setSession(null); setError(''); setPageReady(false); setElapsed(0)
    setStages([{ message: '检查账号与启动条件', elapsedMs: 0 }])
    const start = async () => {
      const agentId = agentInstallRegistry.resolve(id).id
      unlisten = await listen<{ id: string; message: string; elapsedMs: number }>('agent-ui-progress', event => {
        if (!canceled && event.payload.id === agentId) setStages(current => [...current.slice(-19), { message: event.payload.message, elapsedMs: Date.now() - started }])
      })
      if (canceled) { unlisten(); return }
      if (canceled) return
      const value = await openAgentUi(agentId)

      if (canceled) return
      setSession(value)
    }
    void start().catch(e => { clearInterval(timer); if (!canceled) setError(String(e)) })
    return () => { canceled = true; clearInterval(timer); unlisten?.() }
  }, [id, attempt])
  return <section className="agent-browser" aria-label={t("本地 Agent")}>
    <div className="agent-browser-content">
      <>{session && <iframe ref={frameRef} src={session.url} title={session.title} allow="microphone" sandbox="allow-scripts allow-same-origin allow-forms allow-downloads" referrerPolicy="no-referrer" onLoad={() => { frameRef.current?.contentWindow?.postMessage({ type: 'toolkits-host-ready', theme, accent, locale }, new URL(session.url).origin); clearInterval(timerRef.current); setPageReady(true) }} />}
        {!pageReady && <div className="agent-browser-status" role={error ? 'alert' : 'status'}><Card size="small" className="agent-startup-card">
          <Typography.Title level={3}>{error ? t('Agent 未能启动') : t('正在启动 {0}', [title])}</Typography.Title>
          <Typography.Paragraph type="secondary">{error ? t('未能连接本地 Agent。请查看下方错误与启动步骤后重试。') : t('已等待 {0} 秒', [elapsed.toFixed(1)])}</Typography.Paragraph>
          <ol>{stages.map((stage, index) => <li key={index}>
            {index === stages.length - 1 && !error ? <LoaderCircle size={15} className="model-spin" /> : <Check size={15} />}
            <span>{t(stage.message)}</span><time>{((stages[index + 1]?.elapsedMs ?? elapsed * 1000) - stage.elapsedMs > 0 ? ((stages[index + 1]?.elapsedMs ?? elapsed * 1000) - stage.elapsedMs) / 1000 : 0).toFixed(1)}s</time>
          </li>)}</ol>
          {error && <><Typography.Paragraph type="danger" className="agent-startup-error">{error}</Typography.Paragraph><Button onClick={() => setAttempt(n => n + 1)}>{t('重试')}</Button></>}
        </Card></div>}</>
    </div>
  </section>
}
