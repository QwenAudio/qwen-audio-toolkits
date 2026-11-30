import assert from 'node:assert/strict'
import { resolveTaskTarget, taskPresets } from '../src/domain/taskPresets.ts'
import { createAgentInstallRegistry } from '../src/services/agentInstallState.ts'
import type { ModelPlugin } from '../src/types.ts'

const [transcribe, synthesize, meeting, dubbing, podcast, video] = taskPresets
const model = (id: string, capability: 'speech.transcribe' | 'speech.synthesize', installed = true, enabled = true) => ({
  id, harnessCapabilities: [capability], installed, enabled,
}) as ModelPlugin
const models = [
  model('missing', 'speech.transcribe', false),
  model('disabled', 'speech.transcribe', true, false),
  model('asr', 'speech.transcribe'),
  model('tts', 'speech.synthesize'),
]
assert.equal(new Set(taskPresets.map(task => task.id)).size, 6)
for (const task of taskPresets) assert.equal(resolveTaskTarget(task, [], []), null)
assert.deepEqual(resolveTaskTarget(transcribe, models, []), { kind: 'model', id: 'asr' })
assert.deepEqual(resolveTaskTarget(synthesize, models, []), { kind: 'model', id: 'tts' })
assert.equal(resolveTaskTarget(transcribe, models.slice(0, 2), []), null)
assert.equal(resolveTaskTarget(synthesize, models.slice(0, 3), []), null)

const agentTasks = [meeting, dubbing, podcast, video]
const registry = createAgentInstallRegistry(agentTasks.map(task => ({ id: task.agentId, title: task.title })))
for (const task of agentTasks) {
  for (const status of ['uninstalled', 'installing', 'error', 'uninstalling'] as const) {
    registry.transition(task.agentId, status)
    assert.equal(resolveTaskTarget(task, models, registry.snapshot()), null)
  }
  registry.transition(task.agentId, 'installed')
  assert.deepEqual(resolveTaskTarget(task, models, registry.snapshot()), { kind: 'agent', id: task.agentId })
}
registry.transition(meeting.agentId, 'uninstalled')
assert.equal(resolveTaskTarget(meeting, models, registry.snapshot()), null)
assert.deepEqual(resolveTaskTarget(dubbing, models, registry.snapshot()), { kind: 'agent', id: dubbing.agentId })
console.log('Task presets: installed and enabled capability matching, Agent lifecycle, missing targets and stable task IDs passed.')
