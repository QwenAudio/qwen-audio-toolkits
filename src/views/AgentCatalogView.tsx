import { Alert, Button, Card, Empty, Flex, Spin, Tag, Typography } from 'antd'
import { Bot, RefreshCw } from 'lucide-react'
import { t, useLocale } from '../i18n'
import { isTauriRuntime, type AgentCatalogEntry } from '../services/harness'
import type { AgentInstallationState } from '../services/agentInstallState'

interface AgentCatalogViewProps {
  agents: readonly AgentCatalogEntry[]
  installations: readonly AgentInstallationState[]
  category: string
  secondary: string
  refreshing: boolean
  error: string | null
  onRefresh(): void
  onInstall(id: string, update?: boolean): void
  onUninstall(id: string): void
}

function stateFor(
  entry: AgentCatalogEntry,
  installations: readonly AgentInstallationState[],
): AgentInstallationState | undefined {
  return installations.find((installation) => installation.id === entry.id)
}

export function AgentCatalogView({
  agents,
  installations,
  category,
  secondary,
  refreshing,
  error,
  onRefresh,
  onInstall,
  onUninstall,
}: AgentCatalogViewProps) {
  useLocale()
  const desktop = isTauriRuntime()
  const visible = agents.filter((entry) => {
    const primary = category === 'all' || entry.category.toLowerCase() === category.toLowerCase()
    const secondaryMatches = secondary === 'all' || entry.category === secondary
    return primary && secondaryMatches
  })
  const emptyTitle = !desktop ? '在桌面应用中探索 Agents' : refreshing ? '正在读取 Agent 目录…' : error ? '暂时无法读取目录' : category !== 'all' ? '这个分类还没有 Agent' : '暂时没有可安装的 Agent'
  const emptyDescription = !desktop ? '网页预览用于查看界面；Agent 安装、运行与录音由桌面应用提供。' : refreshing ? '正在获取已发布的 Agent，请稍候。' : error ? '检查网络连接后，点击刷新目录重试。' : category !== 'all' ? '选择左侧“全部”查看其他 Agent。' : '新的 Agent 发布后会出现在这里。'

  return <section className="agent-catalog" aria-labelledby="agent-catalog-title">
    <header className="agent-catalog-heading">
      <div>
        <Typography.Title level={1} id="agent-catalog-title">{t('Agent 目录')}</Typography.Title>
        <Typography.Paragraph type="secondary">{t('为工作台添加专用能力。安装后可从左侧打开，部分任务需要配置云端服务。')}</Typography.Paragraph>
      </div>
      <Button size="small" loading={refreshing} disabled={refreshing || !desktop} onClick={onRefresh} icon={<RefreshCw size={14} />}>{refreshing ? t('正在刷新…') : t('刷新目录')}</Button>
    </header>
    {error && <Alert type="error" showIcon title={t('目录加载失败')} description={error} role="status" style={{ marginBottom: 16, overflowWrap: 'anywhere' }} />}
    {visible.length === 0 ? <Spin spinning={refreshing && desktop}>
      <Empty image={<Bot size={32} />} styles={{ image: { height: 32 } }} description={<div role="status"><Typography.Title level={3} style={{ fontSize: 18 }}>{t(emptyTitle)}</Typography.Title><Typography.Paragraph type="secondary">{t(emptyDescription)}</Typography.Paragraph></div>} style={{ padding: '32px 12px' }} />
    </Spin> : <div className="agent-catalog-grid">
      {visible.map((entry) => {
        const installation = stateFor(entry, installations)
        const installed = installation?.status === 'installed'
        const updating = installed && installation?.revision !== entry.sha256
        const busy = installation?.status === 'installing' || installation?.status === 'uninstalling'
        const busyLabel = installation?.status === 'uninstalling' ? t('卸载中…') : t('安装中…')
        return <Card key={entry.id} size="small" className="agent-catalog-entry" styles={{ body: { display: 'flex', flexDirection: 'column', height: '100%', gap: 12 } }}>
          <Flex wrap gap={6}><Tag>{t(entry.category)}</Tag><Tag>v{entry.version}</Tag>{installed && <Tag color="success">{t('已安装')}</Tag>}</Flex>
          <div>
            <Typography.Title level={2} style={{ margin: '0 0 6px', fontSize: 16 }}>{entry.name}</Typography.Title>
            <Typography.Paragraph type="secondary" style={{ margin: 0, fontSize: 13 }}>{t(entry.description)}</Typography.Paragraph>
          </div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{entry.publisher}</Typography.Text>
          {installation?.status === 'error' && <Alert type="error" showIcon title={t('安装失败')} description={installation.error} role="status" style={{ overflowWrap: 'anywhere' }} />}
          {busy && <Flex align="center" gap={8} role="status" aria-live="polite"><Spin size="small" /><Typography.Text type="secondary">{busyLabel}</Typography.Text></Flex>}
          <Flex justify="end" gap={8} style={{ marginTop: 'auto' }}>
            {installed ? <>
              <Button size="small" danger disabled={busy || !desktop} onClick={() => onUninstall(entry.id)}>{t('卸载')}</Button>
              {updating && <Button type="primary" size="small" disabled={busy || !desktop} onClick={() => onInstall(entry.id, true)}>{t('更新')}</Button>}
            </> : <Button type="primary" size="small" loading={busy} disabled={busy || !desktop} onClick={() => onInstall(entry.id)}>{busy ? busyLabel : t('安装')}</Button>}
          </Flex>
        </Card>
      })}
    </div>}
  </section>
}
