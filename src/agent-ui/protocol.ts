export type Kind = 'text' | 'number' | 'select' | 'table' | 'audio' | 'video' | 'file' | 'audio-info' | 'video-info' | 'checkbox' | 'slider'
export interface Component {
  kind: Kind
  label?: string
  value?: unknown
  placeholder?: string
  minimum?: number | null
  maximum?: number | null
  step?: number
  choices?: string[]
  labels?: Record<string, string>
  multiple?: boolean
  refreshable?: boolean
  columns?: string[]
  required?: boolean
  accept?: string
  sources?: ('upload' | 'microphone' | 'system')[]
  transcript?: boolean
  streaming?: boolean
}
export interface Schema {
  title: string
  description: string
  inputs: { main: Component; additional: Component[] }[]
  outputs: Component[]
  input_mode: 'legacy' | 'grouped'
  submit: 'manual' | 'audio' | 'auto'
  streaming?: boolean
}
export interface Attachment { name: string; mimeType: string; data: string; dataUrl?: string; transcript?: string }
export interface Block { kind: Kind; label: string; value: unknown; columns: string[]; labels: Record<string, string> }
export interface Message { role: 'user' | 'assistant'; content: Block[] }
export interface Turn { id?: string; inputs: unknown[]; outputs: unknown[] | null; error?: string; messages?: [Message, Message]; pending?: boolean; capture?: string }
export interface StreamSnapshot { chunks: Float32Array[]; sampleRate: number; outputs?: unknown[] }
export interface StreamCallbacks {
  onStart(): void
  onUpdate(outputs: unknown[]): void
  onFinish(data: StreamSnapshot): Promise<void>
  onError(error: Error, data: StreamSnapshot): Promise<void>
}
export function components(schema: Schema): Component[] { return schema.inputs.flatMap(group => [group.main, ...group.additional]) }
export function initialValue(c: Component): unknown {
  if (['audio', 'video', 'file'].includes(c.kind)) return null
  if (c.kind === 'table') return c.value ?? []
  if (c.kind === 'text') return c.value ?? ''
  if (c.kind === 'checkbox') return c.value ?? false
  if (c.kind === 'select' && c.multiple) return c.value ?? []
  return c.value ?? null
}
export function content(c: Component, value: unknown): Block { return { kind: c.kind, label: c.label || '', value, columns: c.columns || [], labels: c.labels || {} } }
export function message(role: Message['role'], list: Component[], values: unknown[]): Message {
  if (!['user', 'assistant'].includes(role)) throw Error('Invalid message role')
  if (list.length !== values.length) throw Error('Content count does not match components')
  return { role, content: list.map((c, i) => content(c, values[i])) }
}
export function pairedMessages(schema: Schema, values: unknown[], outputs: unknown[] | null): [Message, Message] {
  return [message('user', components(schema), values), message('assistant', schema.outputs, outputs ?? schema.outputs.map(c => c.kind === 'table' ? [] : ''))]
}
export function pack(schema: Schema, values: unknown[]) {
  if (schema.input_mode === 'legacy') return values
  let offset = 0
  return schema.inputs.map(group => {
    const main = values[offset++]
    const additional = values.slice(offset, offset + group.additional.length)
    offset += group.additional.length
    return { main, additional }
  })
}
export function snapshot(values: unknown[]) { return structuredClone(Array.from(values)) }
export function captionText(turn: Turn): string { return turn.messages?.[1].content.filter(block => block.kind === 'text').map(block => String(block.value || '')).join('\n') || '' }
export const conversationId = (() => {
  const value = new URLSearchParams(location.search).get('c') || 'default'
  return /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : 'default'
})()
export async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || '请求失败')
  return result as T
}

declare global {
  interface Window {
    ToolkitsHost: import('./bridge').HostBridge
    ToolkitsContent: {
      audio(parent: HTMLElement, value?: Attachment, context?: string): HTMLAudioElement
      video(parent: HTMLElement, value?: Attachment, context?: string): HTMLVideoElement | null
    }
    ToolkitsStreaming: { capture(options: StreamCallbacks & { source: string; systemAudio: typeof import('./bridge').systemAudio }): Promise<{ stop(): Promise<void>; cancel(): Promise<void> }> }
  }
}
