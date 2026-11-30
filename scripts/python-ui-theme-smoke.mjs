import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'

const root = new URL('../', import.meta.url)
const [ui, css, html, workspace, bridgeSource, streaming, app, fields] = await Promise.all([
  'toolkits/ui.js', 'src/agent-ui/style.css', 'toolkits/ui.html', 'src/views/PythonAgentWorkspace.tsx',
  'src/agent-ui/bridge.ts', 'toolkits/ui-streaming.js', 'src/agent-ui/App.tsx', 'src/agent-ui/Inputs.tsx',
].map(path => readFile(new URL(path, root), 'utf8')))
const bootstrap = ts.transpileModule(bridgeSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
assert(bootstrap.includes('window.ToolkitsHost = exports.host'))

function environment({ dark = false, standalone = false, media = true } = {}) {
  const listeners = new Map()
  const dataset = {}
  const classes = new Set()
  const sent = []
  const parent = { postMessage: (message, origin) => sent.push({ message, origin }) }
  const system = {
    matches: dark,
    addEventListener(type, listener) { assert.equal(type, 'change'); this.change = listener },
  }
  const window = {
    parent,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(listener)
    },
  }
  if (standalone) window.parent = window
  if (media) window.matchMedia = query => {
    assert.equal(query, '(prefers-color-scheme: dark)')
    return system
  }
  const context = vm.createContext({
    window, exports: {},
    require(name) {
      assert.equal(name, '../i18n')
      return { getLocale: () => 'zh-CN', setSessionLocale(value) { window.locale = value }, subscribeLocale: () => () => {}, t: value => value }
    },
    document: { documentElement: { dataset }, body: { classList: { toggle: (value, active) => active ? classes.add(value) : classes.delete(value) } } },
  })
  vm.runInContext(bootstrap, context)
  return {
    window, dataset, classes, sent,
    bridge: window.ToolkitsHost,
    send(data, origin = 'https://toolkits-host.test', source = window.parent) {
      for (const listener of listeners.get('message') ?? []) listener({ data, origin, source })
    },
    systemChange(matches) { system.matches = matches; system.change?.({ matches }) },
  }
}

for (const dark of [false, true]) {
  const standalone = environment({ dark, standalone: true })
  assert.equal(standalone.dataset.theme, dark ? 'dark' : 'light')
  standalone.systemChange(!dark)
  assert.equal(standalone.dataset.theme, dark ? 'light' : 'dark')
  standalone.send({ type: 'toolkits-host-ready', theme: 'dark', accent: 'rose' })
  assert.equal(standalone.classes.has('hosted'), false)
  assert.equal(standalone.dataset.accent, 'mint')
}
assert.deepEqual(environment({ media: false }).dataset, { theme: 'light', accent: 'mint' })

const host = environment()
assert.throws(() => host.bridge.post({ type: 'toolkits-system-audio' }), /宿主尚未准备好/)
host.send({ type: 'toolkits-theme', theme: 'dark', accent: 'rose' })
assert.deepEqual(host.dataset, { theme: 'light', accent: 'mint' })
for (const origin of ['', 'null', undefined]) {
  host.send({ type: 'toolkits-host-ready', theme: 'dark' }, origin === undefined ? null : origin)
  assert.equal(host.classes.has('hosted'), false)
}
host.send({ type: 'toolkits-host-ready', theme: 'dark' }, 'https://toolkits-host.test', {})
assert.equal(host.classes.has('hosted'), false)
host.send({ type: 'toolkits-host-ready', theme: 'dark', accent: 'indigo' })
assert.deepEqual(host.dataset, { theme: 'dark', accent: 'indigo' })
assert.equal(host.classes.has('hosted'), true)
host.systemChange(false)
assert.equal(host.dataset.theme, 'dark')
for (const theme of ['light', 'dark']) {
  for (const accent of ['mint', 'indigo', 'amber', 'rose']) {
    host.send({ type: 'toolkits-theme', theme, accent })
    assert.deepEqual(host.dataset, { theme, accent })
  }
}
for (const type of ['toolkits-host-ready', 'toolkits-theme']) {
  for (const invalid of ['Dark', 'system', 'teal', 'dark; color: red', '#fff', '', null, {}, ['dark'], 1, true]) {
    host.send({ type, theme: invalid, accent: invalid })
    assert.deepEqual(host.dataset, { theme: 'dark', accent: 'rose' })
  }
}
host.send({ type: 'toolkits-theme', theme: 'light', accent: 'mint' }, 'https://attacker.test')
host.send({ type: 'toolkits-theme', theme: 'light', accent: 'mint' }, 'https://toolkits-host.test', {})
host.send({ type: 'toolkits-host-ready', theme: 'light', accent: 'mint' }, 'https://attacker.test')
host.send({ type: 'toolkits-theme', theme: 'light', accent: 'mint' }, 'https://attacker.test')
assert.deepEqual(host.dataset, { theme: 'dark', accent: 'rose' })
for (const type of ['toolkits-system-audio', 'toolkits-conversations-changed', 'toolkits-captions']) {
  host.bridge.post({ type })
  assert.equal(host.sent.at(-1).origin, 'https://toolkits-host.test')
  assert.equal(host.sent.at(-1).message.type, type)
}
assert.equal(host.bridge.isHostEvent({ source: host.window.parent, origin: 'https://toolkits-host.test' }), true)
assert.equal(host.bridge.isHostEvent({ source: {}, origin: 'https://toolkits-host.test' }), false)
assert.equal(host.bridge.isHostEvent({ source: host.window.parent, origin: 'https://attacker.test' }), false)
const legacy = environment({ dark: true })
legacy.send({ type: 'toolkits-host-ready' })
legacy.systemChange(false)
assert.equal(legacy.dataset.theme, 'dark')
assert.equal(legacy.classes.has('hosted'), true)
console.log('Theme bridge: enum validation, source/origin binding, legacy ready and standalone system changes passed')

// Exercise the component's real transpiled onLoad/effect with lightweight React hooks.
const messages = []
const frame = { contentWindow: { postMessage: (message, origin) => messages.push({ message, origin }) } }
const refs = [{ current: frame }, { current: undefined }]
const states = [[], 0, false, { url: 'http://127.0.0.1:4123/?c=conversation', title: 'Python Agent' }, '', 0]
let refIndex, stateIndex, effects
let workspaceLocale = 'zh-CN'
const react = {
  useRef() { return refs[refIndex++] },
  useState() {
    const index = stateIndex++
    return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value }]
  },
  useEffect(callback, dependencies) { effects.push({ callback, dependencies }) },
}
const jsx = (type, props) => ({ type, props })
const exports = {}
vm.runInNewContext(ts.transpileModule(workspace, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText, {
  exports,
  clearInterval() {},
  URL,
  require(name) {
    if (name === 'react') return react
    if (name === 'antd') return { Button: 'button', Card: 'card', Typography: { Title: 'heading', Paragraph: 'paragraph' } }
    if (name === '../i18n') return { t: value => value, useLocale: () => workspaceLocale }
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'fragment' }
    return {}
  },
})
function render(props) {
  refIndex = 0; stateIndex = 0; effects = []
  return exports.PythonAgentWorkspace({ id: 'python.agent', title: 'Python Agent', ...props })
}
function find(node, type) {
  if (!node || typeof node !== 'object') return undefined
  if (node.type === type) return node
  const children = [node.props?.children].flat(Infinity)
  return children.map(child => find(child, type)).find(Boolean)
}
const initial = render({ theme: 'dark', accent: 'indigo' })
effects[0].callback()
assert.equal(messages.length, 0, 'Do not send theme before iframe readiness')
const iframe = find(initial, 'iframe')
assert.equal(iframe.props.sandbox, 'allow-scripts allow-same-origin allow-forms allow-downloads')
assert.equal(iframe.props.referrerPolicy, 'no-referrer')
iframe.props.onLoad()
assert.deepEqual(JSON.parse(JSON.stringify(messages.at(-1))), {
  message: { type: 'toolkits-host-ready', theme: 'dark', accent: 'indigo', locale: 'zh-CN' }, origin: 'http://127.0.0.1:4123',
})
render({ theme: 'dark', accent: 'indigo' })
effects[0].callback()
for (const props of [{ theme: 'light', accent: 'indigo' }, { theme: 'light', accent: 'amber' }]) {
  const previous = effects[0].dependencies
  render(props)
  assert.notDeepEqual(effects[0].dependencies, previous)
  effects[0].callback()
  assert.deepEqual(JSON.parse(JSON.stringify(messages.at(-1))), {
    message: { type: 'toolkits-theme', ...props, locale: 'zh-CN' }, origin: 'http://127.0.0.1:4123',
  })
}
find(render({}), 'iframe').props.onLoad()
assert.equal(messages.at(-1).message.theme, 'light')
assert.equal(messages.at(-1).message.accent, 'mint')
assert(messages.every(({ origin }) => origin !== '*'))
const previousLocaleDependencies = effects[0].dependencies
workspaceLocale = 'en'
render({})
assert.notDeepEqual(effects[0].dependencies, previousLocaleDependencies)
effects[0].callback()
assert.equal(messages.at(-1).message.locale, 'en')
console.log('Workspace: theme/locale onLoad, readiness, prop-change effect, exact origin and sandbox passed')

const tokens = {
  ink: ['#18181b', '#fafafa'], muted: ['#71717a', '#a1a1aa'], surface: ['#fff', '#18181b'],
  'surface-soft': ['#f4f4f5', '#27272a'], line: ['#e4e4e7', '#3f3f46'], accent: ['#0f766e', '#2dd4bf'],
}
for (const [token, [light, dark]] of Object.entries(tokens)) {
  assert(css.includes(`--${token}: light-dark(${light}, ${dark});`), token)
}
assert.match(css, /--content-width:\s*840px/)
assert.match(css, /:root\[data-theme="light"\]\s*\{\s*color-scheme:\s*light/)
assert.match(css, /:root\[data-theme="dark"\]\s*\{\s*color-scheme:\s*dark/)
assert.match(html, /name="color-scheme" content="light dark"/)
assert.match(css, /prefers-reduced-motion: reduce/)
// Component declarations must consume tokens, never reintroduce literal colors.
const components = css.slice(css.indexOf('* { box-sizing:'))
assert.doesNotMatch(components, /#[\da-f]{3,8}\b|\brgba?\(/i)
assert.match(components, /\.audio-waveform canvas[^}]*grayscale\(1\)/)
const licenses = await readFile(new URL('toolkits/ui.LICENSE.txt', root), 'utf8')
assert.ok(licenses.includes('antd@'), 'Bundled Ant Design runtime license')
assert.ok(licenses.includes('react@'), 'Bundled React runtime license')
assert.ok(ui.includes('prefixCls'), 'Bundled Ant Design renderer')
for (const component of ['Input.TextArea', 'InputNumber', 'Select', 'Table', 'Popover']) assert.ok(fields.includes(`<${component}`), `React input component: ${component}`)
assert.ok(app.includes('<UiProvider themeMode={theme.themeMode} accent={theme.accent} locale={theme.locale}>'))
assert.ok(streaming.includes('window.ToolkitsHost?.isHostEvent(event)'))
assert.ok(fields.includes("event.key === 'Escape'"))
console.log('Styles and renderer: semantic themes, 840px content, reduced motion, actual Ant Design components and origin-bound streaming passed')
