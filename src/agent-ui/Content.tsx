import { t, useLocale } from '../i18n'
import { useEffect, useRef } from 'react'
import { Button, Descriptions, Table, Tag, Typography } from 'antd'
import type { Attachment, Block } from './protocol'

export function MediaContent({ block, detail = false }: { block: Block; detail?: boolean }) {
  useLocale()
  const mount = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const parent = mount.current!
    parent.replaceChildren()
    let player: HTMLMediaElement | null = null
    try {
      const value = block.value as Attachment | undefined
      player = block.kind === 'audio' ? window.ToolkitsContent.audio(parent, value, detail ? 'detail' : 'message') : window.ToolkitsContent.video(parent, value, detail ? 'detail' : 'message')
    } catch (error) { parent.textContent = (error as Error).message }
    return () => { player?.pause(); player?.removeAttribute('src'); player?.load(); parent.replaceChildren() }
  }, [block.kind, block.value, detail])
  return <div className="media-mount" ref={mount} />
}
export function BlockContent({ block, detail = false, parameter = false, onInspect }: { block: Block; detail?: boolean; parameter?: boolean; onInspect?: (block: Block) => void }) {
  useLocale()
  const value = block.value
  if (parameter && !['audio', 'video', 'file'].includes(block.kind)) {
    const values = Array.isArray(value) ? value : [value]
    return <Tag>{t(block.label)}: {values.map(v => t(block.labels[String(v)] ?? String(v ?? ''))).join('、')}</Tag>
  }
  const table = block.kind === 'table'
  return <section className={`agent-block ${block.kind}-block`} data-kind={block.kind}>
    {detail && block.label && <Typography.Text type="secondary">{t(block.label)}</Typography.Text>}
    {['audio', 'video'].includes(block.kind) ? <MediaContent block={block} detail={detail} />
      : block.kind === 'file' ? <Typography.Text strong>{(value as Attachment)?.name || t("已附加文件")}</Typography.Text>
      : table ? detail ? <Table size="small" scroll={{ x: 'max-content' }} pagination={{ pageSize: 25 }} columns={block.columns.map((title, i) => ({ title: t(title), dataIndex: String(i), key: String(i), render: cell => String(cell ?? '') }))} dataSource={(Array.isArray(value) ? value : []).map((row, i) => ({ key: i, ...Object.fromEntries((row as unknown[]).map((cell, n) => [String(n), cell])) }))} /> : <Button onClick={() => onInspect?.(block)}>{(block.label && t(block.label)) || t("查看数据")} · {t('{0} 行', [Array.isArray(value) ? value.length : 0])}</Button>
      : ['audio-info', 'video-info'].includes(block.kind) ? <Descriptions size="small" column={1} items={Object.entries((value || {}) as Record<string, unknown>).map(([key, v]) => ({ key, label: key, children: typeof v === 'object' ? JSON.stringify(v) : String(v ?? '') }))} />
      : block.kind === 'number' || block.kind === 'slider' ? <Typography.Text className="number-output">{String(value ?? '')}</Typography.Text>
      : block.kind === 'select' ? <Typography.Text>{(Array.isArray(value) ? value : [value]).map(v => t(block.labels[String(v)] ?? String(v ?? ''))).join('、')}</Typography.Text>
      : <pre>{typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value, null, 2)}</pre>}
    {!detail && !table && onInspect && <Button type="text" size="small" className="inspect-button" aria-label={t("查看{0}详情", [(block.label && t(block.label)) || t("内容")])} onClick={() => onInspect(block)}>{t("查看详情")}</Button>}
    {detail && block.kind === 'text' && <Typography.Paragraph copyable={{ text: String(value ?? '') }}>{t("复制文本")}</Typography.Paragraph>}
  </section>
}
