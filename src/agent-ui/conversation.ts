import { host, sendCaption } from './bridge'
import { attachment, wav } from './media'
import { captionText, components, conversationId, initialValue, pack, pairedMessages, request, snapshot } from './protocol'
import type { Attachment, Component, Schema, StreamCallbacks, StreamSnapshot, Turn } from './protocol'

export interface ConversationState { schema?: Schema; values: unknown[]; turns: Turn[]; running: boolean; status: string; recording: number[] }
export class Conversation {
  private state: ConversationState = { values: [], turns: [], running: false, status: '', recording: [] }
  private listeners = new Set<() => void>()
  private historySave: Promise<void> = Promise.resolve()
  private captionTarget?: string
  getSnapshot = () => this.state
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private update(patch: Partial<ConversationState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach(listener => listener()) }
  status = (status: string) => this.update({ status })
  async load() {
    try {
      const schema = await request<Schema>('schema')
      this.update({ schema, values: components(schema).map(initialValue) })
      const saved = await request<{ turns: Turn[] }>(`history?c=${conversationId}`)
      this.update({ turns: (saved.turns || []).filter(turn => Array.isArray(turn.inputs)).map(turn => ({ ...turn, id: crypto.randomUUID(), messages: turn.messages || pairedMessages(schema, turn.inputs, turn.outputs) })) })
    } catch (error) { this.status((error as Error).message) }
  }
  setValue = (index: number, value: unknown) => this.update({ values: this.state.values.map((v, i) => i === index ? value : v) })
  setRecording = (index: number, active: boolean) => this.update({ recording: active ? [...new Set([...this.state.recording, index])] : this.state.recording.filter(i => i !== index) })
  refresh = (index: number, updated: Component) => {
    let offset = 0
    const schema = this.state.schema!
    this.update({ schema: { ...schema, inputs: schema.inputs.map(group => ({ main: offset++ === index ? updated : group.main, additional: group.additional.map(c => offset++ === index ? updated : c) })) } })
  }
  private replace(id: string, turn: Partial<Turn>) {
    this.update({ turns: this.state.turns.map(current => current.id === id ? { ...current, ...turn } : current) })
    if (this.captionTarget === id) void sendCaption('update', captionText(this.state.turns.find(turn => turn.id === id)!)).catch(error => this.status(error.message))
  }
  saveHistory() {
    const body = { turns: this.state.turns.filter(turn => !turn.pending).map(({ id: _id, pending: _pending, capture: _capture, ...record }) => record) }
    this.historySave = this.historySave.catch(() => {}).then(async () => {
      await request(`history?c=${conversationId}`, body)
      if (body.turns.length && host.getSnapshot().hosted) host.post({ type: 'toolkits-conversations-changed' })
    })
    return this.historySave
  }
  async clear() {
    if (this.state.running || this.state.recording.length) return
    if (this.captionTarget) await sendCaption('stop', '').catch(error => this.status(error.message))
    this.captionTarget = undefined
    this.update({ turns: [], status: '对话已清空' })
    try { await this.saveHistory() } catch (error) { this.status((error as Error).message) }
  }
  async openCaptions(id: string) {
    if (window.parent === window) { this.status('置顶字幕请在 Toolkits 桌面中打开'); return }
    this.captionTarget = id
    try { await sendCaption('open', captionText(this.state.turns.find(turn => turn.id === id)!)) } catch (error) { this.status((error as Error).message) }
  }
  async submit(values = snapshot(this.state.values), existing?: string) {
    const schema = this.state.schema
    if (!schema || this.state.running || this.state.recording.length) return
    const list = components(schema)
    if (list.some((c, i) => c.required !== false && (values[i] === null || values[i] === undefined))) { this.status('请先补充输入内容'); return }
    const id = existing || crypto.randomUUID()
    const turn: Turn = { id, inputs: snapshot(values), outputs: null, messages: pairedMessages(schema, values, null), pending: true }
    this.update({ running: true, status: '正在处理…', turns: existing ? this.state.turns.map(current => current.id === id ? turn : current) : [...this.state.turns, turn] })
    if (!existing) {
      let offset = 0
      for (const group of schema.inputs) { if (group.main.kind === 'audio') this.setValue(offset, null); offset += 1 + group.additional.length }
    }
    try {
      const result = await request<{ outputs: unknown[] }>('run', { inputs: pack(schema, values) })
      if (!Array.isArray(result.outputs) || result.outputs.length !== schema.outputs.length) throw Error('返回结果与组件定义不一致')
      this.replace(id, { outputs: result.outputs, messages: pairedMessages(schema, values, result.outputs), pending: false })
      if (!existing) { let offset = 0; for (const group of schema.inputs) { if (group.main.kind === 'text') this.setValue(offset, ''); offset += 1 + group.additional.length } }
      this.status('处理完成')
    } catch (error) {
      this.replace(id, { outputs: null, error: `处理失败：${(error as Error).message}`, pending: false })
      this.status('处理失败，可在消息中重试')
    } finally {
      try { await this.saveHistory() } catch (error) { this.status((error as Error).message) }
      this.update({ running: false })
    }
  }
  autoSubmit = (index: number, value: Attachment) => { const values = snapshot(this.state.values); values[index] = value; void this.submit(values) }
  beginStream = (index: number): StreamCallbacks => {
    const schema = this.state.schema!
    const id = crypto.randomUUID()
    let outputs: unknown[] | null = null, finished = false
    this.update({ running: true, status: '', turns: [...this.state.turns, { id, inputs: [null], outputs: null, pending: true, capture: '正在连接麦克风与识别服务…' }] })
    const finish = async (data: StreamSnapshot, error?: Error) => {
      if (finished) return
      finished = true
      try {
        const file = await attachment(wav(data.chunks, data.sampleRate))
        const values = snapshot(this.state.values); values[index] = file
        outputs = data.outputs || outputs
        this.replace(id, { inputs: values, outputs, error: error?.message, messages: pairedMessages(schema, values, outputs), pending: false, capture: undefined })
        await this.saveHistory()
        this.status(error ? '识别中断，已保留录音和已有结果' : '')
      } catch (failure) { this.status((failure as Error).message) }
      finally { this.update({ running: false, recording: this.state.recording.filter(i => i !== index) }) }
    }
    return {
      onStart: () => { this.replace(id, { capture: '正在录音…' }); this.status('') },
      onUpdate: next => { outputs = next; this.replace(id, { outputs: next, messages: pairedMessages(schema, [null], next) }) },
      onFinish: data => finish(data),
      onError: (error, data) => finish(data, error),
    }
  }
}
export const conversation = new Conversation()
