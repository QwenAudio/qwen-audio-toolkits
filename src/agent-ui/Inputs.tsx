import { t, useLocale } from '../i18n'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button, Checkbox, Form, Input, InputNumber, Popover, Select, Slider, Space, Table, Tabs, Typography } from 'antd'
import { host, systemAudio } from './bridge'
import { attachment, recordAudio } from './media'
import { content, request } from './protocol'
import type { Attachment, Component, StreamCallbacks } from './protocol'
import { MediaContent } from './Content'

interface FieldProps {
  component: Component
  index: number
  value: unknown
  disabled: boolean
  main?: boolean
  onChange(value: unknown): void
  onRefresh(index: number, component: Component): void
  onError(message: string): void
  onAutoSubmit?(value: Attachment): void
  onRecording(index: number, active: boolean): void
  beginStream(index: number): StreamCallbacks
}
export function AttachmentField(props: FieldProps) {
  useLocale()
  const { component: c, index, value, disabled, onChange, onError, onRecording, beginStream } = props
  const fileInput = useRef<HTMLInputElement>(null)
  const generation = useRef(0)
  const capture = useRef<{ stop(): Promise<void>; cancel(): Promise<void> } | null>(null)
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [metadata, setMetadata] = useState('')
  const [audioInfo, setAudioInfo] = useState<{ duration: string; sampleRate: number; channels: number } | null>(null)
  const [source, setSource] = useState((c.sources || []).includes('microphone') ? 'microphone' : (c.sources || []).includes('system') ? 'system' : 'upload')
  const active = useRef(false)
  const file = value as Attachment | null
  const setActive = (next: boolean) => { active.current = next; setRecording(next); onRecording(index, next) }
  useEffect(() => () => { generation.current++; void capture.current?.cancel(); onRecording(index, false) }, [index, onRecording])
  const onSystemEnded = useEffectEvent(() => { if (source === 'system') void stop() })
  useEffect(() => {
    const receive = (event: MessageEvent) => { if (host.isHostEvent(event) && event.data?.type === 'toolkits-system-audio-ended') onSystemEnded() }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [])
  const accept = async (input: File) => {
    const current = ++generation.current
    setBusy(true); setMetadata(''); setAudioInfo(null); onChange(null)
    try {
      const result = await attachment(input)
      if (current !== generation.current) return
      if (c.transcript) result.transcript = ''
      onChange(result)
      const info = `${input.name} · ${(input.size / 1024).toFixed(1)} KiB`
      if (c.kind === 'audio' && typeof AudioContext !== 'undefined') {
        const context = new AudioContext()
        try {
          const decoded = await context.decodeAudioData(await input.arrayBuffer())
          if (current === generation.current) setAudioInfo({ duration: decoded.duration.toFixed(2), sampleRate: decoded.sampleRate, channels: decoded.numberOfChannels })
        } catch { /* Playback remains available for browser-unsupported codecs. */ }
        finally { await context.close() }
      }
      if (current !== generation.current) return
      setMetadata(info)
      setBusy(false)
      props.onAutoSubmit?.(result)
    } catch (error) { if (current === generation.current) onError((error as Error).message) }
    finally { if (current === generation.current) setBusy(false) }
  }
  const finish = () => { capture.current = null; setActive(false); setBusy(false) }
  const start = async () => {
    setBusy(true)
    onChange(null)
    onRecording(index, true)
    try {
      if (c.streaming) {
        const callbacks = beginStream(index)
        capture.current = await window.ToolkitsStreaming.capture({
          source, systemAudio,
          onStart: () => { callbacks.onStart(); setActive(true) },
          onUpdate: callbacks.onUpdate,
          onFinish: async data => { try { await callbacks.onFinish(data) } finally { finish() } },
          onError: async (error, data) => { try { await callbacks.onError(error, data) } finally { finish() } },
        })
        setBusy(false)
      } else {
        capture.current = await recordAudio(source, async input => { setActive(false); await accept(input); finish() }, error => { onError(error.message); finish() })
        setActive(true); setBusy(false)
      }
    } catch (error) { onError(t("录音失败：{0}", [(error as Error).message])); finish() }
  }
  const stop = async () => { setBusy(true); try { await capture.current?.stop() } finally { finish() } }
  const cancel = async () => { setBusy(true); try { await capture.current?.cancel() } finally { finish() } }
  const sources = (c.sources || (c.kind === 'audio' ? ['upload', 'microphone', 'system'] : ['upload']))
  const labels: Record<string, string> = { upload: '上传音频', microphone: '麦克风', system: '电脑音频' }
  return <div className="attachment-field">
    {file && c.kind !== 'file' && <MediaContent block={content(c, file)} />}
    {!file && <Typography.Text type="secondary">{c.kind === 'audio' ? t("上传音频文件，或直接录制一段声音。") : c.required === false ? t("可先说明需求，需要时再上传文件。") : t("上传{0}供 Agent 处理。", [c.kind === 'video' ? t("视频") : t("文件")])}</Typography.Text>}
    <input ref={fileInput} hidden type="file" accept={c.kind === 'audio' ? 'audio/*' : c.kind === 'video' ? 'video/*' : c.accept || '*/*'} aria-label={(c.label && t(c.label)) || t("上传文件")} onChange={event => { const input = event.currentTarget.files?.[0]; if (input) void accept(input); event.currentTarget.value = '' }} />
    <Space wrap>
      {c.kind === 'audio' && sources.some(item => item !== 'upload') && <Popover trigger="click" title={t("选择音频输入")} content={<Tabs activeKey={source} onChange={setSource} items={sources.map(item => ({ key: item, label: t(labels[item]), children: <Typography.Text type="secondary">{item === 'system' ? t("桌面宿主使用原生电脑音频；浏览器使用屏幕共享音轨。") : item === 'microphone' ? t("需要浏览器麦克风权限。") : t("选择本地音频文件。") } </Typography.Text> }))} />}><Button disabled={disabled || recording || busy}>{t(labels[source])}</Button></Popover>}
      {(c.kind !== 'audio' || sources.includes('upload')) && <Button disabled={disabled || recording || busy} loading={busy && !recording} onClick={() => fileInput.current?.click()}>{t(c.kind === 'audio' ? '上传音频' : c.kind === 'video' ? '上传视频' : '上传文件')}</Button>}
      {c.kind === 'audio' && source !== 'upload' && <Button type={recording ? 'default' : 'primary'} danger={recording} disabled={busy || (disabled && !recording)} loading={busy && recording} aria-label={recording ? t("停止录音") : t("开始录音")} onClick={() => void (recording ? stop() : start())}>{recording ? t("停止录音") : t("开始录音")}</Button>}
      {recording && c.streaming && <Button danger disabled={busy} onClick={() => void cancel()}>{t("取消识别")}</Button>}
      {file && <Button disabled={disabled || recording || busy} onClick={() => { generation.current++; onChange(null); setMetadata('') }}>{t(c.kind === 'audio' ? '移除音频' : c.kind === 'video' ? '移除视频' : '移除文件')}</Button>}
    </Space>
    {file && <Typography.Text type="secondary" className="attachment-info">{metadata || file.name}{audioInfo && ` · ${t('{0} 秒 · {1} Hz（浏览器解码） · {2} 声道', [audioInfo.duration, audioInfo.sampleRate, audioInfo.channels])}`}</Typography.Text>}
    {c.transcript && <Form.Item label={t("参考文本")}><Input.TextArea value={file?.transcript || ''} disabled={disabled || !file || recording} aria-label={t("{0}的参考文本", [(c.label && t(c.label)) || t("音频")])} placeholder={t("填写音频中实际说出的内容，可在这里校正")} onChange={event => { if (file) onChange({ ...file, transcript: event.target.value }) }} /><Typography.Text type="secondary">{t("尚未接入自动识别，请填写与录音对应的文本。")}</Typography.Text></Form.Item>}
  </div>
}
export function InputField(props: FieldProps) {
  useLocale()
  const { component: c, value, disabled, onChange } = props
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState('')
  const label = t(c.label || '输入')
  let field
  if (c.kind === 'text') field = <Input.TextArea aria-label={label} value={String(value ?? '')} placeholder={(c.placeholder && t(c.placeholder)) || `${label}…`} autoSize={{ minRows: props.main ? 2 : 3, maxRows: 7 }} onChange={event => onChange(event.target.value)} />
  else if (c.kind === 'number') field = <InputNumber aria-label={label} value={value as number | null} min={c.minimum ?? undefined} max={c.maximum ?? undefined} step={c.step} onChange={onChange} style={{ width: '100%' }} />
  else if (c.kind === 'checkbox') field = <Checkbox checked={Boolean(value)} onChange={event => onChange(event.target.checked)}>{label}</Checkbox>
  else if (c.kind === 'slider') field = <Slider aria-label={label} value={value as number} min={c.minimum ?? undefined} max={c.maximum ?? undefined} step={c.step} onChange={onChange} />
  else if (c.kind === 'select') field = <Space orientation="vertical" style={{ width: '100%' }}>
    <Select aria-label={label} value={value as string | string[] | null} mode={c.multiple ? 'multiple' : undefined} placeholder={(c.placeholder && t(c.placeholder)) || t("暂无可选项")} disabled={disabled || !c.choices?.length} style={{ width: '100%', minWidth: 180 }} options={(c.choices || []).map(choice => ({ value: choice, label: t(c.labels?.[choice] ?? choice) }))} onChange={onChange} showSearch={{ optionFilterProp: 'label' }} />
    {c.refreshable && <Button loading={refreshing} disabled={disabled} onClick={async () => { setRefreshing(true); setRefreshError(''); try { const updated = await request<Component>('refresh', { index: props.index }); props.onRefresh(props.index, updated); onChange(updated.value) } catch (error) { setRefreshError((error as Error).message) } finally { setRefreshing(false) } }}>{t("刷新音色 / 选项")}</Button>}
    {refreshError && <Typography.Text type="danger">{refreshError}</Typography.Text>}
  </Space>
  else if (c.kind === 'table') {
    const rows = (Array.isArray(value) ? value : []) as unknown[][]
    field = <Space orientation="vertical" style={{ width: '100%' }}><Table size="small" pagination={false} scroll={{ x: 'max-content', y: 240 }} dataSource={rows.map((row, i) => ({ key: i, row }))} columns={[...(c.columns || []).map((title, col) => ({ title: t(title), key: String(col), render: (_: unknown, record: { key: number; row: unknown[] }) => <Input aria-label={`${title} ${record.key + 1}`} value={String(record.row[col] ?? '')} disabled={disabled} onChange={event => onChange(rows.map((row, n) => n === record.key ? row.map((cell, j) => j === col ? event.target.value : cell) : row))} /> })), { title: t("操作"), key: 'action', render: (_: unknown, record: { key: number }) => <Button disabled={disabled} onClick={() => onChange(rows.filter((_, n) => n !== record.key))}>{t("删除")}</Button> }]} /><Button disabled={disabled} onClick={() => onChange([...rows, (c.columns || []).map(() => '')])}>{t("添加一行")}</Button></Space>
  } else if (['audio', 'video', 'file'].includes(c.kind)) field = <AttachmentField {...props} />
  else field = <Typography.Text type="danger">{t("不支持的输入类型：")}{c.kind}</Typography.Text>
  return <Form.Item label={label} className="agent-form-item">{field}</Form.Item>
}
function chipValue(c: Component, value: unknown) {
  if (value == null || value === '') return t(c.kind === 'select' && !c.choices?.length ? '暂无选项' : '未设置')
  if (Array.isArray(value)) return t('{0} 项', [value.length])
  if (typeof value === 'object') return (value as Attachment).name || t('已添加')
  return t(c.labels?.[String(value)] ?? String(value))
}
export function AdditionalInput(props: FieldProps) {
  useLocale()
  const [open, setOpen] = useState(false)
  useEffect(() => { if (props.disabled) setOpen(false) }, [props.disabled])
  useEffect(() => {
    if (!open) return
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [open])
  const c = props.component
  return <Popover trigger="click" open={open} onOpenChange={setOpen} placement="topLeft" title={(c.label && t(c.label)) || t("编辑选项")} content={<div className="chip-editor"><InputField {...props} /></div>}><Button size="small" disabled={props.disabled} className="input-chip" aria-label={`${(c.label && t(c.label)) || t("选项")}：${chipValue(c, props.value)}`} aria-expanded={open} aria-haspopup="dialog">{(c.label && t(c.label)) || t("选项")} · {chipValue(c, props.value)}</Button></Popover>
}
