import { getLocale, setSessionLocale, subscribeLocale, t } from '../i18n'

export type ThemeState = { themeMode: 'light' | 'dark'; accent: 'mint' | 'indigo' | 'amber' | 'rose'; locale: 'zh-CN' | 'en'; hosted: boolean }
export interface HostBridge {
  isHostEvent(event: MessageEvent): boolean
  post(message: unknown): void
  subscribe(listener: () => void): () => void
  getSnapshot(): ThemeState
}
export function createHostBridge(): HostBridge {
  let origin: string | undefined
  const system = window.matchMedia?.('(prefers-color-scheme: dark)')
  let state: ThemeState = { themeMode: system?.matches ? 'dark' : 'light', accent: 'mint', locale: getLocale(), hosted: false }
  const listeners = new Set<() => void>()
  const publish = () => {
    document.documentElement.dataset.theme = state.themeMode
    document.documentElement.dataset.accent = state.accent
    setSessionLocale(state.locale)
    document.documentElement.lang = state.locale
    document.body.classList.toggle('hosted', state.hosted)
    listeners.forEach(listener => listener())
  }
  const apply = (data: Record<string, unknown>) => {
    if (data.theme === 'light' || data.theme === 'dark') state = { ...state, themeMode: data.theme }
    if (data.accent === 'mint' || data.accent === 'indigo' || data.accent === 'amber' || data.accent === 'rose') state = { ...state, accent: data.accent }
    if (data.locale === 'zh-CN' || data.locale === 'en') state = { ...state, locale: data.locale }
    publish()
  }
  const bridge: HostBridge = {
    isHostEvent: event => !!origin && window.parent !== window && event.source === window.parent && event.origin === origin,
    post: message => {
      if (!origin) throw Error('Toolkits 宿主尚未准备好')
      window.parent.postMessage(message, origin)
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    getSnapshot: () => state,
  }
  system?.addEventListener('change', event => {
    if (!origin) { state = { ...state, themeMode: event.matches ? 'dark' : 'light' }; publish() }
  })
  window.addEventListener('message', event => {
    if (window.parent === window || event.source !== window.parent || !event.origin || event.origin === 'null') return
    const data = event.data
    if (!data || typeof data !== 'object') return
    if (data.type === 'toolkits-host-ready') {
      if (origin && event.origin !== origin) return
      origin = event.origin
      state = { ...state, hosted: true }
      apply(data)
    } else if (data.type === 'toolkits-theme' && bridge.isHostEvent(event)) apply(data)
    else if (data.type === 'toolkits-conversations-request' && bridge.isHostEvent(event)) {
      void fetch('conversations').then(response => response.ok ? response.json() : { conversations: [] }).then(result => {
        bridge.post({ type: 'toolkits-conversations', conversations: Array.isArray(result.conversations) ? result.conversations : [] })
      }).catch(() => {})
    }
  })
  publish()
  return bridge
}
export const host = createHostBridge()
window.ToolkitsHost = host
Object.assign(window, { ToolkitsI18n: { t, subscribe: subscribeLocale } })

export function hostRequest(type: 'toolkits-system-audio' | 'toolkits-captions', payload: Record<string, unknown>, timeoutMs = 60000): Promise<Record<string, any>> {
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID()
    const timer = setTimeout(() => { cleanup(); reject(Error(type === 'toolkits-captions' ? '字幕窗口未响应，请更新 Toolkits 桌面' : '电脑音频请求超时，请在 Toolkits 中打开此 Agent')) }, timeoutMs)
    const cleanup = () => { clearTimeout(timer); window.removeEventListener('message', receive) }
    function receive(event: MessageEvent) {
      if (!host.isHostEvent(event) || event.data?.type !== `${type}-result` || event.data.requestId !== requestId) return
      cleanup()
      if (event.data.error) reject(Error(event.data.error))
      else resolve(event.data)
    }
    window.addEventListener('message', receive)
    try { host.post({ type, ...payload, requestId }) } catch (error) { cleanup(); reject(error) }
  })
}
export function systemAudio(action: string, streaming = false) { return hostRequest('toolkits-system-audio', { action, streaming }) }
export function sendCaption(action: 'open' | 'update' | 'stop', text: string) {
  if (action === 'open') return hostRequest('toolkits-captions', { action, text }, 5000).then(() => {})
  host.post({ type: 'toolkits-captions', action, text, requestId: crypto.randomUUID() })
  return Promise.resolve()
}
