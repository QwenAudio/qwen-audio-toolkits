import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import ts from 'typescript'

// Use isolated storage: no app preferences or model data are touched.
const values = new Map()
const events = new Map()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  },
})
globalThis.window = {
  addEventListener: (name, callback) => events.set(name, callback),
}
globalThis.document = { documentElement: { lang: '' } }

const {
  getLocale,
  formatUiTime,
  normalizeLocale,
  setSessionLocale,
  setLocale,
  t,
  translate,
  subscribeLocale,
  LANGUAGE_STORAGE_KEY,
} = await import('../src/i18n/index.ts')
const en = JSON.parse(
  readFileSync(new URL('../src/i18n/en.json', import.meta.url), 'utf8'),
)

assert.equal(getLocale(), 'zh-CN', 'Boss first launch remains Chinese')
assert.equal(document.documentElement.lang, 'zh-CN')
assert.equal(t('模型商店'), '模型商店')
for (const value of ['en', 'en-US', 'EN_gb', ' en-AU ']) assert.equal(normalizeLocale(value), 'en')
for (const value of ['zh-CN', 'zh-Hans', null, 'invalid']) assert.equal(normalizeLocale(value), 'zh-CN')
setSessionLocale('en-US')
assert.equal(t('模型商店'), 'Model Store')
assert.equal(values.has(LANGUAGE_STORAGE_KEY), false, 'Hosted language synchronization must not overwrite standalone preferences')
setSessionLocale('zh-CN')

let notifications = 0
const unsubscribe = subscribeLocale(() => notifications++)
setLocale('en')
assert.equal(getLocale(), 'en')
assert.equal(values.get(LANGUAGE_STORAGE_KEY), 'en')
assert.equal(document.documentElement.lang, 'en')
assert.equal(t('模型商店'), 'Model Store')
assert.equal(t('设置'), 'Settings')
assert.equal(t('版本 {0} 已可用', ['1.2.3']), 'Version 1.2.3 is available')
assert.equal(t('Unknown message'), 'Unknown message', 'Unknown text falls back safely')
assert.equal(
  t('版本 {0} 已可用', ['<script>{1}</script>']),
  'Version <script>{1}</script> is available',
  'Interpolation is single-pass plain text',
)
setLocale('en')
assert.equal(notifications, 1, 'Repeated selection does not notify listeners')
values.set(LANGUAGE_STORAGE_KEY, 'zh-CN')
events.get('storage')({ key: LANGUAGE_STORAGE_KEY })
assert.equal(getLocale(), 'zh-CN', 'Storage changes synchronize locale')
values.set(LANGUAGE_STORAGE_KEY, 'invalid')
events.get('storage')({ key: LANGUAGE_STORAGE_KEY })
assert.equal(getLocale(), 'zh-CN', 'Invalid locale falls back to Chinese')
values.set(LANGUAGE_STORAGE_KEY, 'en')
events.get('storage')({ key: null })
assert.equal(getLocale(), 'en')
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  get() {
    throw new Error('Storage disabled')
  },
})
assert.doesNotThrow(() => setLocale('zh-CN'))
assert.equal(getLocale(), 'zh-CN', 'Locale still changes without persistence')
unsubscribe()

const placeholders = (value) =>
  [...value.matchAll(/\{\d+\}/g)].map((match) => match[0]).sort()
for (const [source, english] of Object.entries(en)) {
  assert.ok(english.trim(), `Empty translation: ${source}`)
  assert.deepEqual(
    placeholders(english),
    placeholders(source),
    `Interpolation mismatch: ${source}`,
  )
  assert.equal(translate(source, [], 'zh-CN'), source)
}

const storeSource = readFileSync(
  new URL('../src/views/ExtensionModelStoreView.tsx', import.meta.url),
  'utf8',
)
const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
assert.match(storeSource, /t\('模型与运行环境'\)/u)
for (const text of ['账号与服务', '保存账号', '结果详情', '预置音色']) assert.ok(Object.hasOwn(en, text), `Missing shared UI translation: ${text}`)
assert.match(appSource, /setLocale/u)
assert.match(appSource, /useLocale/u)
assert.match(appSource, /<strong>\{t\('界面语言'\)\}<\/strong>/u)
assert.match(appSource, /\['zh-CN', '简体中文'\]/u)
assert.match(appSource, /\['en', 'English'\]/u)
assert.match(appSource, /<Segmented<Locale>[\s\S]*?value=\{locale\}[\s\S]*?onChange=\{setLocale\}/u)
assert.ok(
  Object.hasOwn(en, '{0} 尚未配置；请完成账号配置后返回当前模型商店。'),
  'Missing provider-configuration notification English translation',
)
assert.match(
  appSource,
  /notify\(\s*t\('\{0\} 尚未配置；请完成账号配置后返回当前模型商店。',\s*\[providerName\],?\s*\)\s*\)/u,
)
assert.match(
  storeSource,
  /selectedApiModel \? t\('服务商'\) : t\('运行环境'\)/u,
)
for (const match of storeSource.matchAll(/\bt\((['"])(.*?)\1/g)) {
  assert.ok(
    Object.hasOwn(en, match[2]),
    `Missing model-store translation: ${match[2]}`,
  )
}

const homeSource = readFileSync(
  new URL('../src/views/HomeView.tsx', import.meta.url),
  'utf8',
)
assert.match(homeSource, /useLocale\(\)/u)
assert.match(homeSource, /toLocaleDateString\(locale\)/u)
const homeMessages = [...homeSource.matchAll(/\bt\((['"])(.*?)\1/g)]
assert.ok(homeMessages.length, 'Home view must translate its static messages')
for (const match of homeMessages) {
  assert.ok(
    Object.hasOwn(en, match[2]),
    `Missing home-view translation: ${match[2]}`,
  )
}

const { taskPresets } = await import('../src/domain/taskPresets.ts')
for (const task of taskPresets) {
  for (const field of ['title', 'description', 'detail']) {
    const source = task[field]
    if (!/\p{Script=Han}/u.test(source)) continue
    assert.ok(
      Object.hasOwn(en, source),
      `Missing task-preset translation (${task.id}.${field}): ${source}`,
    )
    assert.equal(translate(source, [], 'zh-CN'), source)
    assert.equal(translate(source, [], 'en'), en[source])
    assert.notEqual(en[source], source, `Untranslated task preset: ${source}`)
  }
}

console.log(
  `i18n home: ${homeMessages.length} static messages and ${taskPresets.length} task presets covered.`,
)

console.log(
  `i18n: ${Object.keys(en).length} translations, Chinese default, live switching, persistence, and model-store coverage passed.`,
)

// Audit actual JSX and every static translation branch, not just the home page.
function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory)
    return entry.isDirectory() ? files(url) : [url]
  })
}
let messages = 0
for (const file of files(new URL('../src/', import.meta.url)).filter(file => /\.tsx?$/.test(file.pathname))) {
  const source = readFileSync(file, 'utf8')
  const ast = ts.createSourceFile(file.pathname, source, ts.ScriptTarget.Latest, true, file.pathname.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  function checkMessage(node) {
    if (ts.isStringLiteral(node) && /\p{Script=Han}/u.test(node.text)) {
      assert.ok(Object.hasOwn(en, node.text), `${file.pathname}: missing translation: ${node.text}`)
      messages++
    } else if (ts.isConditionalExpression(node)) {
      checkMessage(node.whenTrue); checkMessage(node.whenFalse)
    } else if (ts.isBinaryExpression(node)) {
      checkMessage(node.left); checkMessage(node.right)
    }
  }
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 't' && node.arguments[0]) checkMessage(node.arguments[0])
    if (ts.isJsxText(node)) assert.ok(!/\p{Script=Han}/u.test(node.text), `${file.pathname}: untranslated JSX: ${node.text.trim()}`)
    if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)) assert.ok(!/\p{Script=Han}/u.test(node.initializer.text), `${file.pathname}: untranslated attribute: ${node.name.getText(ast)}`)
    ts.forEachChild(node, visit)
  }
  visit(ast)
}
const { modelDirectionLabel, modelCategoryLabel, modelTaxonomy } = await import('../src/domain/modelTaxonomy.ts')
const taxonomyModel = { harnessCapabilities: ['speech.transcribe'] }
const before = modelTaxonomy(taxonomyModel)
assert.equal(modelDirectionLabel('Audio-to-Text'), '语音转文字')
assert.equal(modelCategoryLabel('Audio'), '音频')
setSessionLocale('en')
assert.equal(modelDirectionLabel('Audio-to-Text'), 'Audio-to-Text')
assert.equal(modelDirectionLabel('已置顶'), 'Pinned')
assert.equal(modelCategoryLabel('Audio'), 'Audio')
assert.equal(formatUiTime(0), new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(new Date(0)))
assert.deepEqual(modelTaxonomy(taxonomyModel), before, 'Language must not change taxonomy IDs or saved filter keys')
setSessionLocale('zh-CN')
console.log(`i18n full UI: ${messages} static messages, JSX and attributes, locale aliases, hosted preferences and stable taxonomy passed.`)
