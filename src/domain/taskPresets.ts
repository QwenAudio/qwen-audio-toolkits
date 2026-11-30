import type { ModelPlugin } from '../types'
import type { AgentInstallationState } from '../services/agentInstallState'

export const taskPresets = [
  { id: 'transcribe', title: '音频转写', description: '把录音变成文字，识别语种与语音片段。', detail: '录音 → 转写文本', capability: 'speech.transcribe', agentId: null },
  { id: 'synthesize', title: '语音合成', description: '输入文稿，选择模型和音色，生成自然语音。', detail: '文稿 → 语音', capability: 'speech.synthesize', agentId: null },
  { id: 'meeting', title: '会议纪要', description: '整理会议录音，提炼讨论要点与待办事项。', detail: '录音 → 纪要与待办', capability: null, agentId: 'meeting-notes' },
  { id: 'dubbing', title: '视频配音', description: '导入视频，转写与改稿，生成配音预览。', detail: '视频 → 配音与时间线', capability: null, agentId: 'video-dubbing' },
  { id: 'podcast', title: '播客创作', description: '从一个主题出发，准备脚本并生成播客。', detail: '主题 → 脚本与音频', capability: null, agentId: 'ai-podcast' },
  { id: 'video', title: '视频编辑', description: '用自然语言描述剪辑要求，处理视频素材。', detail: '素材 → 剪辑视频', capability: null, agentId: 'video-editor' },
] as const

export type TaskPreset = typeof taskPresets[number]

export function resolveTaskTarget(
  task: TaskPreset,
  models: readonly ModelPlugin[],
  agents: readonly AgentInstallationState[],
): { kind: 'model' | 'agent'; id: string } | null {
  if (task.agentId) {
    const agent = agents.find(entry => entry.id === task.agentId && entry.status === 'installed')
    return agent ? { kind: 'agent', id: agent.id } : null
  }
  const model = models.find(entry => entry.installed && entry.enabled && entry.harnessCapabilities.includes(task.capability))
  return model ? { kind: 'model', id: model.id } : null
}
