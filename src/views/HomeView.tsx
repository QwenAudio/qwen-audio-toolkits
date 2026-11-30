import { Button, Card, Empty, Tag, Typography } from 'antd'
import { ArrowRight, AudioLines, FileAudio, Film, HardDrive, Mic2, Radio, Video, Clock3, Box } from 'lucide-react'
import { taskPresets, resolveTaskTarget, type TaskPreset } from '../domain/taskPresets'
import { t, useLocale } from '../i18n'
import type { AgentInstallationState } from '../services/agentInstallState'
import type { HarnessRun, ModelPlugin } from '../types'
import './HomeView.css'

const icons = { transcribe: FileAudio, synthesize: Mic2, meeting: AudioLines, dubbing: Film, podcast: Radio, video: Video }
const statusLabels = { completed: '已完成', failed: '失败', canceled: '已取消', running: '运行中', queued: '排队中', canceling: '取消中' }
const statusColors = { completed: 'success', failed: 'error', canceled: 'default', running: 'processing', queued: 'default', canceling: 'warning' } as const

interface HomeViewProps {
  models: readonly ModelPlugin[]
  agents: readonly AgentInstallationState[]
  runs: readonly HarnessRun[]
  query: string
  desktop: boolean
  onTask(task: TaskPreset): void
  onRun(run: HarnessRun): void
  onModel(id: string): void
  onOpenModels(): void
  onOpenAgents(): void
}

export function HomeView({ models, agents, runs, query, desktop, onTask, onRun, onModel, onOpenModels, onOpenAgents }: HomeViewProps) {
  const locale = useLocale()
  const search = query.trim().toLocaleLowerCase(locale)
  const tasks = taskPresets.filter(task => [task.title, task.description, task.detail, t(task.title), t(task.description), t(task.detail)].join(' ').toLocaleLowerCase(locale).includes(search))
  const availableModels = models.filter(model => model.installed && model.enabled)
  const recent = [...runs].filter(run => run.conversationVisible !== false).sort((a, b) => b.createdAt - a.createdAt).slice(0, 4)

  return <main className="studio-home" aria-labelledby="studio-home-title">
    <header className="studio-home-heading">
      <div>
        <Typography.Title level={1} id="studio-home-title">{t('快速开始')}</Typography.Title>
        <Typography.Paragraph type="secondary">{t('从一个任务开始，模型与 Agent 为你完成余下的工作。')}</Typography.Paragraph>
      </div>
      <Tag icon={<HardDrive size={13} />} className="studio-local-label">{desktop ? t('本地优先 · 桌面工作台') : t('网页预览 · 原生功能请在桌面使用')}</Tag>
    </header>

    <section className="studio-tasks" aria-labelledby="studio-tasks-title">
      <div className="studio-section-heading">
        <Typography.Title level={2} id="studio-tasks-title">{search ? t('搜索结果') : t('你想做什么？')}</Typography.Title>
        <Typography.Text type="secondary">{t('{0} 个任务', [tasks.length])}</Typography.Text>
      </div>
      {tasks.length ? <div className="studio-task-grid">{tasks.map(task => {
        const Icon = icons[task.id]
        const target = resolveTaskTarget(task, models, agents)
        const targetName = target?.kind === 'model' ? models.find(model => model.id === target.id)?.name : agents.find(agent => agent.id === target?.id)?.title
        return <Card key={task.id} size="small" className={`studio-task-card task-${task.id}`}>
          <div className="studio-task-top">
            <span className="studio-task-icon"><Icon size={19} /></span>
            <Tag color={target ? 'success' : 'default'}>{target ? t('可直接运行') : task.agentId ? t('需安装 Agent') : t('需选择模型')}</Tag>
          </div>
          <Typography.Title level={3}>{t(task.title)}</Typography.Title>
          <Typography.Paragraph type="secondary">{t(task.description)}</Typography.Paragraph>
          <Typography.Text type="secondary" className="studio-task-target" title={targetName}>{targetName ? t('使用：{0}', [targetName]) : t('首次使用时选择并配置所需工具')}</Typography.Text>
          <div className="studio-task-footer">
            <Typography.Text type="secondary">{t(task.detail)}</Typography.Text>
            <Button type={target ? 'primary' : 'default'} size="small" icon={<ArrowRight size={14} />} iconPlacement="end" onClick={() => onTask(task)} aria-label={target ? t('开始{0}', [t(task.title)]) : task.agentId ? t('安装{0}', [t(task.title)]) : t('选择模型：{0}', [t(task.title)])}>
              {target ? t('开始') : task.agentId ? t('安装 Agent') : t('选择模型')}
            </Button>
          </div>
        </Card>
      })}</div> : <Empty className="studio-empty" image={<Box size={28} />} styles={{ image: { height: 28 } }} description={<div role="status"><Typography.Text strong>{t('没有找到对应任务')}</Typography.Text><Typography.Paragraph type="secondary">{t('试试“转写”“配音”或“播客”，模型可在模型商店中查找。')}</Typography.Paragraph></div>} />}
    </section>

    {!search && <div className="studio-home-bottom">
      <section aria-labelledby="studio-resources-title">
        <Card size="small" className="studio-resource-panel" title={<span id="studio-resources-title">{t('我的工具')}</span>} extra={<Button type="text" size="small" onClick={onOpenModels} icon={<ArrowRight size={14} />} iconPlacement="end">{t('模型商店')}</Button>}>
          <div className="studio-model-shortcuts">
            {availableModels.slice(0, 3).map(model => <Button type="text" key={model.id} className="studio-model-shortcut" onClick={() => onModel(model.id)}>
              <span className="studio-tool-icon"><AudioLines size={16} /></span>
              <span className="studio-tool-copy"><strong>{model.name}</strong><small>{model.harnessCapabilities.includes('speech.transcribe') ? t('音频转写') : model.capabilities.map(capability => t(capability)).join(' · ')}</small></span>
              <ArrowRight size={15} />
            </Button>)}
            {!availableModels.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} className="studio-panel-empty" description={t('还没有模型，前往模型商店选择适合的工具。')} />}
          </div>
          <Button size="small" onClick={onOpenAgents} icon={<Box size={14} />}>{t('浏览 Agent 目录')}</Button>
        </Card>
      </section>
      <section aria-labelledby="studio-recent-title">
        <Card size="small" className="studio-recent-panel" title={<span id="studio-recent-title">{t('最近运行')}</span>} extra={<Clock3 size={15} aria-hidden="true" />}>
          {recent.length ? <div className="studio-recent-list">{recent.map(run => {
            return <Button key={run.id} type="text" className="studio-recent-run" title={t('打开此次运行结果')} onClick={() => onRun(run)}>
              <span className="studio-run-copy"><strong>{run.title}</strong><small>{new Date(run.createdAt).toLocaleDateString(locale)} · {run.providerName}</small></span>
              <Tag color={statusColors[run.status]}>{t(statusLabels[run.status] ?? run.status)}</Tag>
            </Button>
          })}</div> : <Empty className="studio-panel-empty" image={<Clock3 size={24} />} styles={{ image: { height: 24 } }} description={<><Typography.Text strong>{t('作品，从一次运行开始')}</Typography.Text><Typography.Paragraph type="secondary">{t('运行记录会保留在这里，方便返回查看结果。')}</Typography.Paragraph></>} />}
        </Card>
      </section>
    </div>}
  </main>
}
