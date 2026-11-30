const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict'), ts = require('typescript');
const React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
const root = path.resolve(__dirname, '..');
const listeners = new Map(), sent = [];
const parent = { postMessage(message, origin) { sent.push({ message, origin }); if (message.type === 'toolkits-captions' && message.action === 'open') dispatch({ source: parent, origin, data: { type: 'toolkits-captions-result', requestId: message.requestId } }); } };
global.window = { parent, addEventListener(type, listener) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(listener); }, removeEventListener(type, listener) { listeners.get(type)?.delete(listener); } };
global.document = { documentElement: { dataset: {} }, body: { classList: { toggle() {} } } };
global.location = { search: '?c=smoke' };
global.FileReader = class { readAsDataURL(file) { file.arrayBuffer().then(bytes => { this.result = `data:${file.type};base64,${Buffer.from(bytes).toString('base64')}`; this.onload(); }); } };
function dispatch(event) { for (const listener of listeners.get('message') || []) listener(event); }
const modules = new Map();
function load(file) {
  file = path.resolve(file);
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  if (file.endsWith('.json')) { module.exports = JSON.parse(fs.readFileSync(file, 'utf8')); return module.exports; }
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localRequire = name => {
    if (!name.startsWith('.')) return require(name);
    const base = path.resolve(path.dirname(file), name);
    return load([base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile()));
  };
  new Function('require', 'module', 'exports', compiled)(localRequire, module, module.exports);
  return module.exports;
}
const protocol = load(path.join(root, 'src/agent-ui/protocol.ts'));
const { Conversation } = load(path.join(root, 'src/agent-ui/conversation.ts'));
const { BlockContent } = load(path.join(root, 'src/agent-ui/Content.tsx'));
const { InputField, AdditionalInput } = load(path.join(root, 'src/agent-ui/Inputs.tsx'));
const { AgentWorkspace } = load(path.join(root, 'src/agent-ui/App.tsx'));
const { UiProvider } = load(path.join(root, 'src/components/UiProvider.tsx'));
const media = load(path.join(root, 'src/agent-ui/media.ts'));
const render = element => renderToStaticMarkup(React.createElement(UiProvider, { themeMode: 'light', accent: 'mint', locale: 'zh-CN' }, element));
const audio = { name: 'one.wav', mimeType: 'audio/wav', data: 'AAAA' };

// Model workspace coverage is independent of the Python Agent controller above.
// Native capture, file IO and inference are explicitly unavailable in this fixture.
(function modelWorkspaceSmoke() {
  const modelPath = path.join(root, 'src/views/ModelWorkspaceView.tsx');
  const modelSource = fs.readFileSync(modelPath, 'utf8');
  const ast = ts.createSourceFile(modelPath, modelSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const imported = new Set();
  for (const statement of ast.statements) {
    if (ts.isImportDeclaration(statement) && statement.moduleSpecifier.text === 'antd') {
      for (const element of statement.importClause.namedBindings.elements) imported.add(element.name.text);
    }
  }
  for (const name of ['Button', 'Input', 'Select', 'InputNumber', 'Switch', 'Radio', 'Segmented', 'Tabs', 'Popover', 'Modal', 'Drawer', 'Tag', 'Alert', 'Progress']) assert(imported.has(name), `Missing actual antd import: ${name}`);
  let nativeFileInputs = 0;
  function inspect(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = node.tagName.getText(ast);
      assert(!['button', 'select', 'textarea'].includes(name), `Legacy model UI control: ${name}`);
      if (name === 'input') {
        assert(node.attributes.properties.some(attribute => ts.isJsxAttribute(attribute) && attribute.name.text === 'type' && attribute.initializer.text === 'file'), 'Only native file-picker inputs may remain');
        nativeFileInputs++;
      }
    }
    ts.forEachChild(node, inspect);
  }
  inspect(ast); assert.equal(nativeFileInputs, 4, 'All four file picker targets remain available');
  for (const invariant of [
    'run.conversationVisible !== false', 'conversationProviderId', 'run.modelId === plugin.version',
    'onClearConversation(modelRuns.map', 'setConversationBreaks', 'releaseStreamingAudio',
    'startSystemRecording', 'stopSystemRecording', 'startStreamingRecording', 'stopStreamingRecording',
    'startEnhancementStream', 'finishEnhancementStream', 'cancelActiveRecording', 'stopStreamingTtsPlayback',
    'showCaptionOutput', 'publishCaptionOutput', 'stopCaptionOutput',
    'downloadAudioResult', 'dependencyExecutions', 'comparisonAttachments',
    'InlineAudioPlayer', 'AudioAssetPreview', 'RecordingWaveform',
    'onPointerDown={beginDetailResize}', 'DETAIL_WIDTH_STORAGE_KEY', 'pointercancel',
    'setAsrPlayRange', 'activeAsrTokenKey', '!event.nativeEvent.isComposing',
  ]) assert(modelSource.includes(invariant), `Model behavior must remain: ${invariant}`);
  assert.match(modelSource, /<Drawer[\s\S]*getContainer=\{false\}/);
  assert.match(modelSource, /<Popover[\s\S]*<Radio\.Group/);
  const dropSource = fs.readFileSync(path.join(root, 'src/components/AudioFileDropZone.tsx'), 'utf8');
  assert.match(dropSource, /<Upload\.Dragger/);
  assert.match(dropSource, /beforeUpload=\{\(file\) => \{\s*deliverFile\(file\)\s*return false/);
  for (const invariant of ['onDragDropEvent', 'readDroppedAudioFile', 'DUPLICATE_FILE_WINDOW_MS', 'unlisten?.()', 'onInvalidFileRef.current']) assert(dropSource.includes(invariant), invariant);
  const voiceSource = fs.readFileSync(path.join(root, 'src/components/VoiceCombobox.tsx'), 'utf8');
  for (const invariant of ['<Select', 'showSearch', 'toLocaleLowerCase(locale)', 'option.description', "t('预置音色')", "t('自定义音色')", 'onDelete(voiceOption)', 'onCreate()']) assert(voiceSource.includes(invariant), invariant);

  // Exercise Upload.Dragger's actual adapter callback without mounting a DOM.
  const deliveries = [], invalid = [];
  const dropModule = { exports: {} };
  const compiledDrop = ts.transpileModule(dropSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const dropRequire = name => {
    if (name === 'react') return { ...React, useRef: current => ({ current }), useState: initial => [initial, () => {}], useEffect() {}, useCallback: callback => callback };
    if (name === '../i18n') return { t: text => text, useLocale: () => 'zh-CN' };
    if (name === '../services/harness') return { isTauriRuntime: () => false, readDroppedAudioFile() { throw Error('No native file IO in smoke'); } };
    if (name === '../utils/audioFiles') return load(path.join(root, 'src/utils/audioFiles.ts'));
    return require(name);
  };
  new Function('require', 'module', 'exports', compiledDrop)(dropRequire, dropModule, dropModule.exports);
  const dropElement = dropModule.exports.AudioFileDropZone({ children: null, onFile: file => deliveries.push(file), onInvalidFile: message => invalid.push(message) });
  const uploadElement = dropElement.props.children[0];
  const dropped = new File(['audio'], 'original.wav', { type: 'audio/wav' });
  assert.equal(uploadElement.props.beforeUpload(dropped), false, 'Dragger must never auto-upload');
  assert.equal(deliveries[0], dropped, 'Deliver the original File, not an UploadFile wrapper');
  uploadElement.props.beforeUpload(dropped); assert.equal(deliveries.length, 1, 'Duplicate browser/native delivery is suppressed');
  uploadElement.props.beforeUpload(new File(['not audio'], 'invalid.txt', { type: 'text/plain' })); assert.equal(invalid.length, 1);
  const disabledUpload = dropModule.exports.AudioFileDropZone({ children: null, disabled: true, onFile: file => deliveries.push(file) }).props.children[0];
  assert.equal(disabledUpload.props.beforeUpload(new File(['other'], 'disabled.wav', { type: 'audio/wav' })), false); assert.equal(deliveries.length, 1);

  const itemOnlyFile = new File(['webkit'], 'webkit.wav', { type: 'audio/wav' });
  dropElement.props.onDrop({ preventDefault() {}, dataTransfer: { files: [], items: [{ kind: 'file', getAsFile: () => itemOnlyFile }] } });
  assert.equal(deliveries.at(-1), itemOnlyFile, 'WebKit item-only drops still deliver the original File');

  let voiceStates = [], voiceStateIndex = 0;
  const voiceModule = { exports: {} };
  const compiledVoice = ts.transpileModule(voiceSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const voiceRequire = name => {
    if (name === 'react') return { ...React, useMemo: factory => factory(), useState: initial => [voiceStates[voiceStateIndex++] ?? initial, () => {}] };
    if (name === '../i18n') return { t: text => text, useLocale: () => 'zh-CN' };
    return require(name);
  };
  new Function('require', 'module', 'exports', compiledVoice)(voiceRequire, voiceModule, voiceModule.exports);
  const options = [
    { id: 'preset-id', name: 'Preset', description: 'Warm bilingual voice' },
    { id: 'custom-id', name: 'Custom', description: 'Warm cloned voice', custom: true },
  ];
  let created = 0, deleted, selected;
  const voiceProps = { value: 'preset-id', options, placeholder: 'voice', onChange: value => { selected = value; }, onCreate: () => created++, onDelete: option => { deleted = option; } };
  voiceStates = [true, 'WARM']; voiceStateIndex = 0;
  const voiceSelect = voiceModule.exports.VoiceCombobox(voiceProps).props.children;
  assert.equal(voiceSelect.props.options[0].label, '预置音色');
  assert.equal(voiceSelect.props.options[1].label, '自定义音色');
  assert.equal(voiceSelect.props.options[0].options[0].value, 'preset-id', 'Search includes case-insensitive descriptions');
  assert.equal(voiceSelect.props.options.length, 2, 'Matching voices do not gain a fabricated search-value ID');
  voiceSelect.props.showSearch.onSearch('pasted-custom-id'); assert.equal(selected, undefined, 'Searching must not overwrite the selected voice');
  voiceStates = [true, 'pasted-custom-id']; voiceStateIndex = 0;
  const customSelect = voiceModule.exports.VoiceCombobox(voiceProps).props.children;
  assert.equal(customSelect.props.options[0].options[0].value, 'pasted-custom-id', 'Unmatched custom IDs remain selectable');
  customSelect.props.onChange('pasted-custom-id'); assert.equal(selected, 'pasted-custom-id');
  voiceStates = [true, 'Preset']; voiceStateIndex = 0;
  const presetSelect = voiceModule.exports.VoiceCombobox(voiceProps).props.children;
  assert.equal(presetSelect.props.options[0].options[0].value, 'preset-id', 'Searching by display name selects the actual preset ID');
  voiceSelect.props.onChange('custom-id'); assert.equal(selected, 'custom-id');
  const popup = voiceSelect.props.popupRender(React.createElement('div'));
  popup.props.children[0].props.onClick(); assert.equal(created, 1);
  const customOption = voiceSelect.props.optionRender({ value: 'custom-id' });
  customOption.props.children.at(-1).props.onClick({ stopPropagation() {} }); assert.equal(deleted, options[1]);

  const modelModules = new Map();
  const noIO = () => { throw Error('Model smoke must never invoke inference, capture or file IO'); };
  function loadModel(file) {
    file = path.resolve(file);
    if (modelModules.has(file)) return modelModules.get(file).exports;
    if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'));
    const module = { exports: {} }; modelModules.set(file, module);
    const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
    const localRequire = name => {
      if (name.startsWith('@tauri-apps/')) return new Proxy({}, { get: () => noIO });
      if (!name.startsWith('.')) return require(name);
      const base = path.resolve(path.dirname(file), name);
      if (base.includes(`${path.sep}services${path.sep}`) || base.endsWith('utils/fileExport')) return new Proxy({}, { get: () => noIO });
      const resolved = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
      assert(resolved, `Cannot resolve model fixture module: ${name}`);
      return loadModel(resolved);
    };
    new Function('require', 'module', 'exports', compiled)(localRequire, module, module.exports);
    return module.exports;
  }
  const previousStorage = window.localStorage;
  window.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
  try {
    const { ModelWorkspaceView } = loadModel(modelPath);
    const cases = [
      ['speech.synthesize', 'bailian-cosyvoice', 'cosyvoice-v3.5-flash', 'api.bailian', ['ant-select', 'ant-input']],
      ['speech.synthesize', 'kokoro', 'kokoro', 'local', ['ant-input-number', 'ant-select']],
      ['speech.synthesize', 'supertonic', 'supertonic', 'local', ['ant-select']],
      ['speech.synthesize', 'cosyvoice-local', 'cosyvoice-local', 'local', ['ant-upload-drag', '参考文本']],
      ['text.generate', 'compatible-llm', 'llm', 'api.compatible', ['ant-input-number', '系统提示']],
      ['text.normalize', 'wetext', 'wetext', 'local', ['ant-segmented', 'ant-switch', 'ant-select']],
      ['speech.transcribe', 'bailian-funasr', 'fun-asr-realtime', 'api.bailian', ['ant-select', 'ant-switch']],
      ['speech.transcribe', 'bailian-qwen-audio-asr', 'qwen-audio', 'api.bailian', ['ant-select', '上下文']],
      ['speech.transcribe', 'bailian-asr', 'qwen3-asr-flash', 'api.bailian', ['ant-select', '数字格式化']],
      ['speech.transcribe', 'compatible-asr', 'asr', 'api.compatible', ['ant-select', '识别提示']],
      ['speech.transcribe', 'qwen3-asr', 'qwen3-asr', 'local', ['ant-input', '热词']],
      ['speech.transcribe', 'nemo-canary', 'canary', 'local', ['ant-select', 'ant-switch']],
      ['speech.detect', 'silero-vad', 'silero', 'local', ['ant-input-number', '最短语音']],
      ['audio.enhance', 'gtcrn', 'gtcrn', 'local', ['ant-input-number', '降噪强度']],
      ['speech.keyword', 'kws', 'kws', 'local', ['ant-input', '关键词']],
      ['speaker.embed', 'speaker', 'speaker', 'local', ['ant-upload-drag', '对比音频']],
      ['audio.classify', 'tagging', 'tagging', 'local', ['ant-upload-drag']],
      ['speaker.diarize', 'diarize', 'diarize', 'local', ['ant-upload-drag']],
      ['audio.separate', 'separate', 'separate', 'local', ['ant-upload-drag']],
      ['speech.language', 'language', 'language', 'local', ['ant-upload-drag']],
      ['text.punctuate', 'punctuate', 'punctuate', 'local', ['ant-input']],
    ];
    const modelI18n = loadModel(path.join(root, 'src/i18n/index.ts'));
    for (const [capability, adapter, version, providerId, controls] of cases) {
      const plugin = { id: `smoke.${adapter}`, name: adapter, description: 'smoke fixture', adapter, version, providerId, installed: true, tone: 'green', harnessCapabilities: [capability], streamingMode: 'streaming' };
      const props = { plugin, plugins: [], modelBindings: {}, catalog: null, runs: [], onRunText: noIO, onRunAudio: noIO, onOpenStore: noIO, onConfigureProvider: noIO, onAction: noIO, onClearTextHistory() {}, onClearConversation: noIO };
      const html = render(React.createElement(ModelWorkspaceView, props));
      assert.match(html, /ant-btn/);
      for (const control of controls) assert(html.includes(control), `${adapter}: ${control}`);
      const ownRun = { id: 'own', providerId, modelId: version, conversationVisible: true, capability, inputSummary: 'visible input', status: 'running', progress: 37, createdAt: 1, artifacts: [] };
      const history = render(React.createElement(ModelWorkspaceView, { ...props, runs: [ownRun, { ...ownRun, id: 'hidden', conversationVisible: false }, { ...ownRun, id: 'other', providerId: 'unrelated', modelId: 'unrelated' }] }));
      assert.match(history, /model-exchange-own/); assert.doesNotMatch(history, /model-exchange-hidden|model-exchange-other/);
      assert.match(history, /ant-tag/); assert.match(history, /ant-progress/);
      modelI18n.setSessionLocale('en');
      assert.equal(modelI18n.t('查看详情'), 'View details');
      const english = render(React.createElement(ModelWorkspaceView, { ...props, runs: [ownRun] }));
      assert.match(english, /View details/);
      assert.doesNotMatch(english, /查看详情|新对话|对话记录导航|打开扩展|参考文本|识别提示/);
      assert.match(english, /visible input/);
      modelI18n.setSessionLocale('zh-CN');
    }
    console.log(`Model workspace: ${cases.length} capability/adapter render cases, actual antd controls, scoped history and media/stream/resize invariants passed`);
  } finally {
    window.localStorage = previousStorage;
  }
})();
let schema, saved = [], calls = [], fail = false, output = ['recognized', [[0, 1, 'recognized']]];
global.fetch = async (url, options) => {
  const body = options ? JSON.parse(options.body) : undefined;
  calls.push({ url, body });
  if (url === 'schema') return { ok: true, json: async () => schema };
  if (url === 'history?c=smoke' && !options) return { ok: true, json: async () => ({ turns: saved }) };
  if (url === 'history?c=smoke') { saved = body.turns; return { ok: true, json: async () => ({ ok: true }) }; }
  if (url === 'run') return { ok: !fail, json: async () => fail ? { error: 'offline' } : { outputs: output } };
  if (url === 'conversations') return { ok: true, json: async () => ({ conversations: [] }) };
  throw Error(`Unexpected endpoint: ${url}`);
};
function makeSchema(input = 'audio', outputKind = 'text') {
  return { title: 'ASR', description: '', input_mode: 'legacy', submit: 'manual', inputs: [{ main: { kind: input, label: '输入', sources: ['upload', 'microphone', 'system'] }, additional: [] }], outputs: [{ kind: outputKind, label: '输出' }, { kind: 'table', columns: ['start', 'end', 'text'] }] };
}
(async () => {
  dispatch({ source: parent, origin: 'https://toolkits-host.test', data: { type: 'toolkits-host-ready', theme: 'light', accent: 'mint' } });
  schema = makeSchema(); const controller = new Conversation(); await controller.load();
  controller.setValue(0, audio); let notifications = 0; const unsubscribe = controller.subscribe(() => notifications++);
  const pending = controller.submit(); assert.equal(controller.getSnapshot().running, true); assert.equal(controller.getSnapshot().values[0], null, 'Main audio resets immediately');
  await pending; assert.equal(controller.getSnapshot().turns.length, 1); assert(notifications > 0); unsubscribe();
  assert.equal(controller.getSnapshot().turns[0].messages.length, 2);
  assert.deepEqual(controller.getSnapshot().turns[0].messages.map(message => message.role), ['user', 'assistant']);
  assert.equal(saved[0].messages[1].content[0].value, 'recognized');
  await controller.submit([{ ...audio, name: 'two.wav' }]); assert.equal(controller.getSnapshot().turns.length, 2);
  const workspace = render(React.createElement(AgentWorkspace, { controller }));
  assert.equal((workspace.match(/aria-label="用户消息"/g) || []).length, 2);
  assert.equal((workspace.match(/aria-label="Agent 消息"/g) || []).length, 2);
  assert.match(workspace, /ant-card/); assert.match(workspace, /ant-form/); assert.match(workspace, /查看详情/);
  fail = true; await controller.submit([audio]); const failed = controller.getSnapshot().turns.at(-1); assert.match(failed.error, /offline/);
  fail = false; await controller.submit(failed.inputs, failed.id); assert.equal(controller.getSnapshot().turns.length, 3); assert.equal(controller.getSnapshot().turns.at(-1).error, undefined);
  const localeModule = load(path.join(root, 'src/i18n/index.ts'));
  const beforeLanguageSwitch = controller.getSnapshot();
  dispatch({ source: parent, origin: 'https://toolkits-host.test', data: { type: 'toolkits-theme', theme: 'light', accent: 'mint', locale: 'en' } });
  assert.equal(localeModule.getLocale(), 'en');
  const englishWorkspace = render(React.createElement(AgentWorkspace, { controller }));
  assert.match(englishWorkspace, /Clear conversation|View details/);
  assert.doesNotMatch(englishWorkspace, /清空对话|查看详情|用户消息|Agent 消息|发送 ·/);
  const chineseContent = protocol.content({ kind: 'text', label: '输出' }, '开始一次对话');
  assert.match(render(React.createElement(BlockContent, { block: chineseContent })), /开始一次对话/, 'Model output must remain unchanged even when it matches a UI key');
  assert.match(render(React.createElement(InputField, { index: 0, component: { kind: 'text', label: '输入' }, value: '用户原稿', disabled: false, onChange() {} })), /用户原稿/);
  assert.equal(controller.getSnapshot(), beforeLanguageSwitch, 'Language switching must not mutate conversations or inputs');
  dispatch({ source: parent, origin: 'https://attacker.test', data: { type: 'toolkits-theme', locale: 'zh-CN' } });
  assert.equal(localeModule.getLocale(), 'en', 'An untrusted parent cannot change the language');
  dispatch({ source: parent, origin: 'https://toolkits-host.test', data: { type: 'toolkits-theme', locale: 'zh-CN' } });
  assert.match(render(React.createElement(AgentWorkspace, { controller })), /清空对话/);
  console.log('React conversation: paired messages, immutable audio snapshots, reset, history, retry and real Ant Design markup passed');
  for (const [input, result] of [['audio', 'text'], ['text', 'audio'], ['text', 'text'], ['audio', 'audio']]) {
    for (const [role, kind] of [['user', input], ['assistant', result]]) {
      const message = protocol.message(role, [{ kind }], [kind === 'audio' ? audio : '<script>hello</script>']);
      const markup = render(React.createElement(BlockContent, { block: message.content[0], onInspect() {} }));
      assert.match(markup, new RegExp(`data-kind="${kind}"`));
      if (kind === 'text') { assert.match(markup, /&lt;script&gt;/); assert.doesNotMatch(markup, /<script>/); }
    }
  }
  assert.throws(() => protocol.message('invalid', [], []));
  const table = protocol.content({ kind: 'table', columns: ['value'] }, [['<script>']]);
  const tableSummary = render(React.createElement(BlockContent, { block: table, onInspect() {} })); assert.match(tableSummary, /查看数据/); assert.doesNotMatch(tableSummary, /<table/);
  const tableDetail = render(React.createElement(BlockContent, { block: table, detail: true })); assert.match(tableDetail, /ant-table/); assert.match(tableDetail, /&lt;script&gt;/);
  const detailSources = fs.readFileSync(path.join(root, 'src/agent-ui/App.tsx'), 'utf8'); assert.match(detailSources, /<Drawer[\s\S]*onClose=\{\(\) => setDetail\(null\)\}/); assert.match(detailSources, /block=\{detail\} detail/);
  const proxied = new Proxy([{ main: 'test', additional: [1] }], {}), cloned = protocol.snapshot(proxied); proxied[0].main = 'changed'; assert.equal(cloned[0].main, 'test');
  assert.deepEqual(protocol.pack({ inputs: [{ main: {}, additional: [{}, {}] }, { main: {}, additional: [] }] }, ['a', 1, 2, 'b']), [{ main: 'a', additional: [1, 2] }, { main: 'b', additional: [] }]);
  assert.deepEqual(protocol.pack({ input_mode: 'legacy' }, ['a', 1]), ['a', 1]);
  console.log('React content: ASR/TTS/text/S2S, isolated Drawer details, table escaping and grouped/legacy serialization passed');
  const fieldProps = { index: 0, value: '', disabled: false, onChange() {}, onRefresh() {}, onError() {}, onRecording() {}, beginStream() {} };
  for (const component of [{ kind: 'text' }, { kind: 'number', value: 2 }, { kind: 'select', choices: ['one', 'two'], labels: { one: 'One' }, multiple: true, refreshable: true }, { kind: 'checkbox' }, { kind: 'slider' }, { kind: 'table', columns: ['one'] }, { kind: 'audio', sources: ['upload', 'microphone', 'system'], transcript: true }, { kind: 'video' }, { kind: 'file' }]) {
    const value = protocol.initialValue(component);
    const markup = render(React.createElement(InputField, { ...fieldProps, component, value })); assert(markup.length > 20);
  }
  assert.match(render(React.createElement(AdditionalInput, { ...fieldProps, component: { kind: 'select', label: '音色', choices: ['one'], labels: { one: 'One' } }, value: 'one' })), /音色 · One/);
  const wavFile = media.wav([new Float32Array([0, 1, -1])], 16000); const wavBytes = new DataView(await wavFile.arrayBuffer()); assert.equal(wavBytes.getUint32(24, true), 16000); assert.equal(wavBytes.getUint32(40, true), 6);
  assert.equal((await media.attachment(wavFile)).mimeType, 'audio/wav');
  console.log('React schema fields: every kind, chips, refresh controls, transcript and WAV serialization passed');
  schema = { ...makeSchema(), streaming: true }; saved = []; const live = new Conversation(); await live.load();
  const callbacks = live.beginStream(0); callbacks.onStart(); callbacks.onUpdate(['第一句', []]);
  const liveId = live.getSnapshot().turns[0].id; await live.openCaptions(liveId); assert.equal(sent.at(-1).message.action, 'open'); assert.equal(sent.at(-1).message.text, '第一句');
  callbacks.onUpdate(['第一句，第二句', []]); assert.equal(sent.at(-1).message.action, 'update'); assert.equal(sent.at(-1).message.text, '第一句，第二句');
  await callbacks.onError(Error('cancelled'), { chunks: [new Float32Array([0.1])], sampleRate: 16000, outputs: ['第一句，第二句', []] });
  assert.equal(saved.length, 1); assert.equal(saved[0].messages[0].content[0].kind, 'audio'); assert.equal(saved[0].messages[1].content[0].value, '第一句，第二句'); assert.equal(live.getSnapshot().running, false);
  await live.clear(); assert.equal(saved.length, 0); assert.equal(sent.findLast(item => item.message.type === 'toolkits-captions').message.action, 'stop'); assert(sent.every(item => item.origin === 'https://toolkits-host.test'));
  console.log('Streaming: captions open/update/stop, cancel retains audio and partial outputs, history and exact native IPC origin passed');
  class E { constructor() { this.children = []; this.hidden = false; this.attributes = {}; } append(child) { this.children.push(child); } addEventListener() {} setAttribute(name, value) { this.attributes[name] = value; } }
  const context = vm.createContext({ console, atob, fetch: global.fetch, Float64Array, ToolkitsI18n: { t: localeModule.t, subscribe: localeModule.subscribeLocale }, document: { createElement: () => new E() } });
  vm.runInContext(fs.readFileSync(path.join(root, 'toolkits/ui-content.js'), 'utf8'), context);
  const content = context.ToolkitsContent;
  assert.equal(content.render, undefined, 'No legacy generic DOM renderer');
  assert.deepEqual(Array.from(content.waveformPeaks([[0, 0, 0, 0]], 2)), [0, 0]);
  assert.deepEqual(Array.from(content.waveformPeaks([[0, -0.8, 0.2, 0], [1, 0, -0.5, 0]], 2)), [1, 0.5]);
  const bins = content.spectrum(Array.from({ length: 512 }, (_, i) => Math.sin(2 * Math.PI * 32 * i / 512))); assert.equal(bins.indexOf(Math.max(...bins)), 32); assert(content.spectrum(new Array(512).fill(0)).every(value => value === 0));
  assert.deepEqual([...new Uint8Array(await content.audioBytes('data:audio/wav;base64,UklGRg=='))], [82, 73, 70, 70]);
  const videoMount = new E(); content.video(videoMount, null);
  assert.equal(videoMount.children[0].textContent, '等待视频结果…');
  const audioMount = new E(); const player = content.audio(audioMount, audio);
  const playerButtons = audioMount.children.find(element => element.className === 'audio-player');
  const toggle = playerButtons.children[0];
  const originalIcon = toggle.innerHTML;
  localeModule.setSessionLocale('en');
  assert.equal(toggle.innerHTML, originalIcon, 'Language switching must preserve the playback icon');
  assert.equal(toggle.attributes['aria-label'], 'Play audio');
  assert.equal(audioMount.children[0], player, 'Language switching must preserve the same media element');
  assert.equal(videoMount.children[0].textContent, 'Waiting for video…', 'Mounted media labels switch without recreating the player');
  localeModule.setSessionLocale('zh-CN');
  assert.equal(videoMount.children[0].textContent, '等待视频结果…');
  console.log('Media adapter: multichannel/silence waveform, sine/silence spectrum and inline decoding passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
