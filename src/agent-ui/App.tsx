import { t, useLocale } from '../i18n'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Alert, Button, Card, Drawer, Empty, Form, Modal, Slider, Space, Spin, Typography } from 'antd'
import { UiProvider } from '../components/UiProvider'
import { host } from './bridge'
import { conversation } from './conversation'
import type { Conversation } from './conversation'
import { BlockContent } from './Content'
import { AdditionalInput, InputField } from './Inputs'
import { snapshot } from './protocol'
import type { Block } from './protocol'

export function AgentWorkspace({ controller = conversation }: { controller?: Conversation }) {
  useLocale()
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
  const theme = useSyncExternalStore(host.subscribe, host.getSnapshot, host.getSnapshot)
  const [detail, setDetail] = useState<Block | null>(null)
  const [detailWidth, setDetailWidth] = useState(480)
  const [clearOpen, setClearOpen] = useState(false)
  const history = useRef<HTMLDivElement>(null)
  const lastVideo = useRef<unknown>(undefined)
  const schema = state.schema
  useEffect(() => { if (schema) document.title = schema.title }, [schema])
  useEffect(() => { if (history.current) history.current.scrollTop = history.current.scrollHeight }, [state.turns])
  useEffect(() => {
    const video = state.turns.at(-1)?.messages?.[1].content.find(block => block.kind === 'video' && block.value)
    if (video && video.value !== lastVideo.current) { lastVideo.current = video.value; setDetail(video) }
  }, [state.turns])
  if (!schema) return <div className="agent-loading">{state.status ? <Alert type="error" title={t(state.status)} /> : <Spin description={t("正在加载 Agent…")} />}</div>
  let offset = 0
  const disabled = state.running || state.recording.length > 0
  const fields = schema.inputs.map((group, groupIndex) => {
    const index = offset++
    const props = (c: typeof group.main, i: number, main = false) => ({ component: c, index: i, value: state.values[i], disabled, main, onChange: (value: unknown) => controller.setValue(i, value), onRefresh: controller.refresh, onError: controller.status, onRecording: controller.setRecording, beginStream: controller.beginStream, onAutoSubmit: main && group.main.kind === 'audio' && schema.submit === 'audio' && !schema.streaming ? (value: Parameters<typeof controller.autoSubmit>[1]) => controller.autoSubmit(i, value) : undefined })
    const additional = group.additional.map(c => { const i = offset++; return <AdditionalInput key={i} {...props(c, i)} /> })
    return <Card key={groupIndex} size="small" className="input-group" role="group" aria-label={(group.main.label && t(group.main.label)) || t("输入 {0}", [groupIndex + 1])}>
      {additional.length > 0 && <Space wrap className="additional-inputs">{additional}</Space>}
      <div className="main-input"><InputField {...props(group.main, index, true)} /></div>
    </Card>
  })
  const mainIndexes: number[] = []
  let componentIndex = 0
  for (const group of schema.inputs) { mainIndexes.push(componentIndex); componentIndex += 1 + group.additional.length }
  return <div className="agent-workspace">
    {!theme.hosted && <header className="agent-header"><div><Typography.Title level={4}>{schema.title}</Typography.Title><Typography.Text type="secondary">{schema.description}</Typography.Text></div></header>}
    <div className="agent-toolbar"><Button type="text" disabled={disabled || !state.turns.length} onClick={() => setClearOpen(true)}>{t("清空对话")}</Button></div>
    <main className="agent-main">
      <div id="history" className="agent-history" aria-label={t("对话记录")} ref={history}>
        {!state.turns.length && <Empty description={<><Typography.Title level={4}>{t("开始一次对话")}</Typography.Title><Typography.Text type="secondary">{t("在下方输入内容，处理结果将显示在这里。")}</Typography.Text></>} image={Empty.PRESENTED_IMAGE_SIMPLE} />}
        {state.turns.map(turn => <article className="turn" key={turn.id}>
          <div className="message user" aria-label={t("用户消息")}>{turn.capture ? <Typography.Text type="secondary">{t(turn.capture)}</Typography.Text> : turn.messages?.[0].content.map((block, i) => <BlockContent key={i} block={block} parameter={!mainIndexes.includes(i)} onInspect={setDetail} />)}</div>
          <Card size="small" className="message assistant" aria-label={t("Agent 消息")} aria-busy={turn.pending}>
            {turn.pending && !turn.outputs && <Space><Spin size="small" /><Typography.Text type="secondary">{schema.streaming ? t("等待语音…") : t("正在处理…")}</Typography.Text></Space>}
            {turn.messages?.[1].content.map((block, i) => <BlockContent key={i} block={block} onInspect={setDetail} />)}
            {schema.streaming && <Button type="text" size="small" aria-label={t("打开实时字幕")} onClick={() => void controller.openCaptions(turn.id!)}>{t("置顶实时字幕")}</Button>}
            {!turn.pending && (turn.error || !turn.outputs) && <Alert type="error" title={turn.error ? t(turn.error) : t("上次处理已中断，请重新提交")} action={!schema.streaming && <Button disabled={disabled} onClick={() => void controller.submit(snapshot(turn.inputs), turn.id)}>{t("重试")}</Button>} />}
          </Card>
        </article>)}
      </div>
      <footer className="agent-composer">
        <Form layout="vertical" disabled={disabled} onFinish={() => void controller.submit()} onKeyDown={event => {
          const native = event.nativeEvent
          if ((event.target as HTMLElement).tagName === 'TEXTAREA' && (event.target as HTMLElement).closest('.main-input') && event.key === 'Enter' && !event.shiftKey && !native.isComposing && native.keyCode !== 229) { event.preventDefault(); if (!disabled) void controller.submit() }
        }}>
          <div className={`agent-inputs ${schema.inputs.length > 1 && schema.inputs.every(group => group.main.kind === 'audio' && !group.additional.length) ? 'audio-primary-grid' : ''}`}>{fields}</div>
          <div className="composer-bar"><Typography.Text id="status" role="status" aria-live="polite" type="secondary">{t(state.status)}</Typography.Text>
            {!schema.streaming && schema.submit !== 'audio' && <Button type="primary" htmlType="submit" disabled={disabled} loading={state.running} aria-label={t("发送")} title={t("发送 · Enter；Shift+Enter 换行")}>{t("发送")}</Button>}
          </div>
        </Form>
      </footer>
    </main>
    <Drawer title={(detail?.label && t(detail.label)) || t("结果详情")} open={!!detail} onClose={() => setDetail(null)} size={detailWidth} mask={false} destroyOnHidden className="agent-detail" extra={<PopoverWidth width={detailWidth} onChange={setDetailWidth} />}>
      {detail && <BlockContent block={detail} detail />}
    </Drawer>
    <Modal title={t("清空对话？")} open={clearOpen} onCancel={() => setClearOpen(false)} okText={t("清空")} cancelText={t("取消")} okButtonProps={{ danger: true, disabled }} onOk={async () => { await controller.clear(); setDetail(null); setClearOpen(false) }}>{t("将清空当前对话中的消息和结果。")}</Modal>
  </div>
}
function PopoverWidth({ width, onChange }: { width: number; onChange(value: number): void }) {
  useLocale()
  return <div className="detail-width-control"><Slider aria-label={t("调整详情宽度")} min={280} max={840} value={width} onChange={onChange} /></div>
}
export function AgentUi() {
  useLocale()
  const theme = useSyncExternalStore(host.subscribe, host.getSnapshot, host.getSnapshot)
  useEffect(() => { void conversation.load() }, [])
  return <UiProvider themeMode={theme.themeMode} accent={theme.accent} locale={theme.locale}><AgentWorkspace /></UiProvider>
}
