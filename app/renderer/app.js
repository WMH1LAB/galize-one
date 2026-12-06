const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const app = $('#app');
const toastEl = $('#toast');
const ABOUT_INFO = Object.freeze({
  developer: 'Doxe China',
  version: 'Alpha 0.001.261206(001)',
  website: 'https://doxechina.wordpress.com',
  github: 'https://github.com/WMH1LAB/galize-one'
});

const fallback = {
  minimize() {}, maximize() {}, close() {},
  version: () => Promise.resolve('0.1.0'),
  openExternal: (url) => { window.open(url, '_blank', 'noopener,noreferrer'); return Promise.resolve(true); },
  getConfig: () => Promise.resolve(null),
  setConfig: (c) => Promise.resolve(c),
  openFile: () => Promise.resolve(null),
  openImage: () => Promise.resolve(null),
  saveFile: () => Promise.resolve(null),
  generateVideo: () => Promise.resolve({ url: '', jobId: null, status: 'DONE' }),
  downloadVideo: () => Promise.resolve(null),
  onVideoProgress() {},
  localCheck: () => Promise.resolve({ items: [], dir: '', passed: false, ollama: false }),
  chooseDir: () => Promise.resolve(null),
  chooseModelFile: () => Promise.resolve(null),
  deployLocal: () => Promise.reject(new Error('需在桌面客户端运行')),
  uninstallLocal: () => Promise.resolve(true),
  installDeps: () => Promise.resolve([]),
  onLocalProgress() {},
  runPython: () => Promise.resolve({ stdout: '[预览模式] 代码运行需在桌面客户端中执行', stderr: '', code: 0 }),
  stopPython: () => Promise.resolve(false),
  listModels: () => Promise.resolve([]),
  chat: () => Promise.resolve(),
  onChunk() {}, onDone() {}, onError() {}
};
const bridge = window.harness || fallback;

const defaultCustomTheme = () => ({
  preset: 'aurora', primary: '#22c55e', accent: '#38bdf8',
  bg1: '#eef2ff', bg2: '#f0fdfa', bg3: '#fff7ed',
  blur: 22, glass: 58, radius: 14
});
const themePresets = {
  aurora: { primary: '#22c55e', accent: '#38bdf8', bg1: '#eef2ff', bg2: '#f0fdfa', bg3: '#fff7ed' },
  ocean: { primary: '#0ea5e9', accent: '#1e3a8a', bg1: '#e0f2fe', bg2: '#ecfeff', bg3: '#dbeafe' },
  violet: { primary: '#8b5cf6', accent: '#ec4899', bg1: '#f3e8ff', bg2: '#fce7f3', bg3: '#ede9fe' },
  sunset: { primary: '#f97316', accent: '#facc15', bg1: '#fff7ed', bg2: '#fef3c7', bg3: '#ffedd5' }
};
const defaultConfig = {
  endpoint: '', apiKey: '', model: 'DeepSeek V4 Flash', theme: 'light', simulate: true,
  temperature: 0.7, maxTokens: 4096, contextRounds: 20, telemetry: false, autoStart: false, tray: true,
  platform: 'custom', videoSimulate: true, videoEndpoint: '', videoApiKey: '',
  customTheme: defaultCustomTheme(),
  modelProfiles: [],
  activeProfileId: '',
  localModels: [],
  localInstallDir: '',
  pipIndex: 'https://pypi.org/simple',
  wingetSource: 'winget'
};
const platformPresets = {
  openai: { endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  deepseek: { endpoint: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  moonshot: { endpoint: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  zhipu: { endpoint: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  qwen: { endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  ollama: { endpoint: 'http://127.0.0.1:11434/v1', model: 'qwen2.5' },
  qianfan: { endpoint: 'https://qianfan.baidubce.com/v2/chat/completions', model: 'deepseek-v4.1-flash-1017' },
  custom: { endpoint: '', model: 'DeepSeek V4 Flash' }
};
let config = { ...defaultConfig };
let tasks = [];
let activeId = null;
let busy = false;
let attachedFiles = [];
let showArchived = false;
let templates = [];
let snippets = [];
let versions = [];
let compareMode = false;
let currentFile = 'main.py';

const codeFiles = {
  'main.py': `import sys

def summary(text, max_len=40):
    return text[:max_len] + ("…" if len(text) > max_len else "")

def main():
    text = "galize harness 让 AI 融入开发工作流"
    print(summary(text))

if __name__ == "__main__":
    main()
`,
  'requirements.txt': `# 工作模式示例依赖
openai>=1.0
python-dotenv>=1.0
requests>=2.31
`,
  'README.md': `# galize harness 工作模式

这是一个内嵌在工作模式中的轻量代码工作区。

- 使用左侧 📁 打开资源管理器
- 点击 ▶ 运行 或按 Ctrl+F5 执行当前 Python 文件
- Ctrl+S 保存，Ctrl+Shift+P 打开命令面板
- 代码运行会调用本机 Python，并将 stdout / stderr 显示在下方面板
`
};
let editor = null;
let monacoReady = false;
let runningPython = false;
let vmFs = {};
let vmCurrentFile = null;
let vmAiBusy = false;
let vmEditorMonaco = null;
let vmEditorInstance = null;
let vmEditorModels = {};
let vmTabs = [];
let vmActivePath = null;
let vmDirty = {};
let vmIdeReady = false;
let vmPendingPath = null;
let vmSaveTimer = null;
let videoJobs = [];
let videoCurrent = null;
let videoImage = null;
let videoBusy = false;
let vmInitialized = false;
let localDir = '';
let localFilePath = '';
let localPassed = false;
let localBusy = false;
let profileEditingId = null;
const models = {};

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastEl._t);
  toastEl._t = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

function loadJSON(key, fallbackValue) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallbackValue;
  } catch { return fallbackValue; }
}
function saveJSON(key, value) { localStorage.setItem(key, JSON.stringify(value)); }

function defaultTasks() {
  return [
    { id: 't1', title: '产品介绍文案', time: '12:30', pinned: true, archived: false, messages: [
      { role: 'user', text: '帮我为 galize harness 写一段产品介绍，强调桌面端 AI 工作台的体验。' },
      { role: 'ai', text: '当然。下面是一版可直接使用的文案：\n\ngalize harness —— 把 AI 装进你的桌面工作流\n\n它把智能对话、内容创作与开发辅助整合在同一个窗口：对话里快速提问，工作模式里直接写代码、运行、调试。上下文随任务保留，无需在不同工具间反复切换。' }
    ] },
    { id: 't2', title: '查问金价', time: '11:08', pinned: false, archived: false, messages: [] },
    { id: 't3', title: 'Python 报错排查', time: '10:24', pinned: false, archived: false, messages: [] },
    { id: 't4', title: '周报摘要', time: '昨天', pinned: false, archived: false, messages: [] }
  ];
}
function defaultSnippets() {
  return [
    { id: 's1', name: '带默认值的摘要函数', language: 'Python', code: 'def summary(text, max_len=40):\n    return text[:max_len] + ("…" if len(text) > max_len else "")' },
    { id: 's2', name: '异步请求重试封装', language: 'TypeScript', code: 'async function retry(fn, times = 3) {\n  for (let i = 0; i < times; i++) {\n    try { return await fn(); } catch (e) { if (i === times - 1) throw e; }\n  }\n}' },
    { id: 's3', name: '日期格式化', language: 'C#', code: 'public static string ToIso(DateTime dt) =>\n    dt.ToUniversalTime().ToString("o");' }
  ];
}

function loadTasks() {
  const parsed = loadJSON('gh_tasks_v2', null);
  return Array.isArray(parsed) && parsed.length ? parsed : defaultTasks();
}
function saveTasks() { saveJSON('gh_tasks_v2', tasks); }
function saveSnippets() { saveJSON('gh_snippets_v2', snippets); }
function saveTemplates() { saveJSON('gh_templates_v2', templates); }
function activeTask() { return tasks.find((t) => t.id === activeId) || tasks[0]; }

function renderTasks(filter = '') {
  const q = filter.trim().toLowerCase();
  const list = $('#taskList');
  list.innerHTML = '';
  const visible = tasks
    .filter((t) => (showArchived || !t.archived) && (!q || t.title.toLowerCase().includes(q)))
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  visible.forEach((t, i) => {
    const el = document.createElement('div');
    el.className = 'task' + (t.id === activeId ? ' active' : '') + (t.pinned ? ' pinned' : '') + (t.archived ? ' archived' : '');
    el.style.animationDelay = (i * 30) + 'ms';
    el.innerHTML = '<span class="t"></span><span class="time"></span>';
    el.querySelector('.t').textContent = t.title;
    el.querySelector('.time').textContent = t.time;
    el.onclick = () => { activeId = t.id; renderTasks($('#taskSearch').value); renderMessages(); };
    list.appendChild(el);
  });
  if (!visible.length) list.innerHTML = '<div class="empty">暂无任务</div>';
}

function renderMessages() {
  const box = $('#msgs');
  const task = activeTask();
  if (!task) return;
  $('#chatTitle').textContent = task.title;
  box.innerHTML = '';
  if (!task.messages.length) {
    const welcome = document.createElement('div');
    welcome.className = 'ai-msg';
    welcome.style.background = 'transparent';
    welcome.innerHTML = '<b>开始新任务</b><br>在下方输入问题，或点击 📎 引用本地文件作为上下文。工作模式下可以同时查看和编辑代码。';
    box.appendChild(welcome);
  }
  task.messages.forEach((m, index) => {
    const row = document.createElement('div');
    row.className = 'msg ' + (m.role === 'user' ? 'user' : 'ai');
    row.innerHTML = `<span class="badge-${m.role === 'user' ? 'me' : 'ai'}">${m.role === 'user' ? '我' : ''}</span><div><div class="bubble"></div><div class="acts"><button>复制</button>${m.role === 'ai' ? '<button>重新生成</button><button>赞</button><button>踩</button>' : ''}</div></div>`;
    row.querySelector('.bubble').textContent = m.text;
    const acts = row.querySelectorAll('.acts button');
    acts[0].onclick = () => copyText(m.text);
    if (m.role === 'ai') {
      acts[1].onclick = () => regenerate(index);
      acts[2].onclick = () => { acts[2].classList.toggle('active'); toast('感谢反馈'); };
      acts[3].onclick = () => { acts[3].classList.toggle('active'); toast('已记录反馈'); };
    }
    box.appendChild(row);
  });
  box.scrollTop = box.scrollHeight;
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => toast('已复制')).catch(() => toast('复制失败'));
  } else {
    const t = document.createElement('textarea');
    t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); toast('已复制'); } catch { toast('复制失败'); }
    t.remove();
  }
}

function extractCode(text) {
  const match = String(text).match(/```(?:python|py|javascript|ts|js|csharp|java|go)?\s*\n([\s\S]*?)```/i);
  return match ? match[1].trim() : null;
}

function applyCodeToEditor(code) {
  if (!monacoReady) return toast('编辑器尚未就绪');
  if (currentFile !== 'main.py') {
    $$('.code-tab').forEach((t) => t.classList.toggle('active', t.dataset.file === 'main.py'));
    currentFile = 'main.py';
    editor.setModel(models[currentFile]);
    $('.ai-head span').textContent = '上下文：main.py';
  }
  editor.setValue(code);
  codeFiles[currentFile] = code;
  saveJSON('gh_code_files_v1', codeFiles);
  toast('AI 已写入编辑器');
}

function fakeReply(prompt) {
  if ((/(写|生成|创建|修改|重写|改成)/.test(prompt)) && /(代码|脚本|程序|python|编辑器)/.test(prompt)) {
    return '已按你的要求生成完整代码，可直接应用到编辑器：\n\n```python\n# generated by galize harness\ndef summarize(text, max_len=30):\n    return text[:max_len] + ("…" if len(text) > max_len else "")\n\nif __name__ == "__main__":\n    print(summarize("让 AI 成为你的桌面开发搭档，高效完成日常任务。"))\n```';
  }
  if (/创作|文章|文案|摘要|改写|脚本/.test(prompt)) {
    return '已根据你的需求生成初稿。\n\n开头建议先点明受众与场景，再用三个分点展开核心价值，最后以一句行动引导收尾。你可以在「创作」视图里直接编辑结果，或让我继续润色某个段落。';
  }
  if (/代码|报错|函数|python|类型|undefined|重构/.test(prompt)) {
    return '从描述看，建议先确认变量是否已初始化，再检查类型定义与调用参数是否一致。\n\n如果是对象属性访问异常，可以给参数设置默认值（例如 users = []），并在渲染前做空值判断。需要的话，我可以继续给出修改后的完整代码。';
  }
  return `收到你的问题：「${prompt.slice(0, 24)}${prompt.length > 24 ? '…' : ''}」\n\n我会结合当前任务上下文给出建议。你可以继续追问，或切换到「工作」模式让我直接查看代码文件。`;
}

function buildMessages(newText) {
  const task = activeTask();
  const messages = [{ role: 'system', content: '你是 galize harness，一款 Windows 桌面 AI 助手。回答简洁、专业、可执行。' }];
  const history = (task ? task.messages : []).slice(-Math.max(2, config.contextRounds));
  history.forEach((m) => messages.push({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));
  if (attachedFiles.length) {
    messages.push({ role: 'system', content: '用户引用的文件：' + attachedFiles.map((f) => f.name + '（' + f.content.slice(0, 1200) + '）').join('\n') });
  }
  messages.push({ role: 'user', content: newText });
  return messages;
}

function streamTo(target, text, onDone, messagesOverride) {
  let acc = '';
  target.classList && target.classList.add('stream-cursor');
  const finish = () => {
    target.classList && target.classList.remove('stream-cursor');
    busy = false;
    onDone(acc);
  };
  busy = true;
  if (config.simulate) {
    let i = 0;
    const timer = setInterval(() => {
      i = Math.min(text.length, i + 3);
      acc = text.slice(0, i);
      target.textContent = acc;
      const scroller = target.closest('.msgs') || target.closest('.ai-body');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      if (i >= text.length) { clearInterval(timer); finish(); }
    }, 18);
  } else {
    bridge.onChunk((delta) => {
      acc += delta;
      target.textContent = acc;
      const scroller = target.closest('.msgs') || target.closest('.ai-body');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    });
    bridge.onDone(finish);
    bridge.onError((error) => { target.textContent = '请求失败：' + error; toast('请求失败：' + error); finish(); });
    bridge.chat({
      endpoint: config.endpoint,
      apiKey: config.apiKey,
      model: config.model,
      temperature: config.temperature,
      maxTokens: config.maxTokens,
      messages: messagesOverride || buildMessages(text)
    });
  }
}

function appendAiRow(replyText) {
  const row = document.createElement('div');
  row.className = 'msg ai';
  row.innerHTML = '<span class="badge-ai"></span><div><div class="bubble"></div><div class="acts"><button>复制</button><button>重新生成</button><button>赞</button><button>踩</button></div></div>';
  const bubble = row.querySelector('.bubble');
  $('#msgs').appendChild(row);
  $('#msgs').scrollTop = $('#msgs').scrollHeight;
  row.querySelectorAll('.acts button')[0].onclick = () => copyText(bubble.textContent);
  row.querySelectorAll('.acts button')[1].onclick = () => toast('生成完成后可重新生成');
  row.querySelectorAll('.acts button')[2].onclick = (e) => { e.target.classList.toggle('active'); toast('感谢反馈'); };
  row.querySelectorAll('.acts button')[3].onclick = (e) => { e.target.classList.toggle('active'); toast('已记录反馈'); };
  return bubble;
}

function sendChat() {
  if (busy) return;
  const input = $('#chatInput');
  const text = input.value.trim();
  if (!text) return toast('请输入内容');
  const task = activeTask();
  task.messages.push({ role: 'user', text });
  task.time = new Date().toTimeString().slice(0, 5);
  if (task.title === '新对话') task.title = text.slice(0, 14);
  input.value = ''; input.style.height = 'auto';
  saveTasks(); renderTasks($('#taskSearch').value); renderMessages();

  const bubble = appendAiRow('');
  $('#chatSend').classList.add('busy');
  streamTo(bubble, fakeReply(text), (answer) => {
    task.messages.push({ role: 'ai', text: answer });
    saveTasks();
    $('#chatSend').classList.remove('busy');
  });
}

function regenerate(index) {
  if (busy) return;
  const task = activeTask();
  const lastUser = [...task.messages.slice(0, index)].reverse().find((m) => m.role === 'user');
  if (!lastUser) return toast('没有可重新生成的上文');
  task.messages.splice(index, 1);
  saveTasks(); renderMessages();
  const bubble = appendAiRow('');
  $('#chatSend').classList.add('busy');
  streamTo(bubble, fakeReply(lastUser.text), (answer) => {
    task.messages.splice(index, 0, { role: 'ai', text: answer });
    saveTasks();
    $('#chatSend').classList.remove('busy');
  });
}

function setMode(mode) {
  const order = ['chat', 'create', 'snippets', 'work', 'video', 'local'];
  const old = app.dataset.mode;
  if (old !== mode) {
    const dir = order.indexOf(mode) >= order.indexOf(old) ? 1 : -1;
    app.style.setProperty('--mode-dir', dir);
    app.classList.remove('mode-switching');
    $('#modeTransition').classList.remove('run');
    void app.offsetWidth;
    app.classList.add('mode-switching');
    $('#modeTransition').classList.add('run');
    setTimeout(() => { app.classList.remove('mode-switching'); $('#modeTransition').classList.remove('run'); }, 560);
  }
  app.dataset.mode = mode;
  $$('[data-mode-btn]').forEach((b) => b.classList.toggle('active', b.dataset.modeBtn === mode));
  $('#taskMenu').classList.remove('open');
}

function renderChips() {
  const box = $('#contextChips');
  box.innerHTML = '';
  attachedFiles.forEach((file, i) => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = '📄 ' + file.name;
    const close = document.createElement('button');
    close.textContent = '×';
    close.onclick = () => { attachedFiles.splice(i, 1); renderChips(); };
    chip.appendChild(close);
    box.appendChild(chip);
  });
}

function initSplash() {
  $('#enterBtn').onclick = () => {
    $('#splash').classList.remove('show');
    $('#splash').classList.add('hide');
  };
}
function showSplash() {
  const splash = $('#splash');
  splash.classList.remove('hide');
  splash.classList.add('show');
  const bar = $('#bar'), pct = $('#pct'), enter = $('#enterBtn');
  bar.style.width = '0%'; pct.textContent = '0%';
  enter.classList.remove('ready');
  const hints = ['加载运行时', '连接模型', '同步任务列表', '准备就绪'];
  let p = 0;
  clearInterval(splash._timer);
  splash._timer = setInterval(() => {
    p = Math.min(100, p + Math.floor(Math.random() * 9) + 3);
    bar.style.width = p + '%'; pct.textContent = p + '%';
    $('#splashHint').textContent = hints[Math.min(3, Math.floor(p / 25))];
    if (p >= 100) { clearInterval(splash._timer); enter.classList.add('ready'); }
  }, 90);
}

function exportTask() {
  const task = activeTask();
  if (!task) return;
  const content = '# ' + task.title + '\n\n' + task.messages.map((m) =>
    '## ' + (m.role === 'user' ? '用户' : '助手') + '\n\n' + m.text + '\n'
  ).join('\n');
  bridge.saveFile({ name: task.title + '.md', content })
    .then((p) => toast(p ? '已导出会话' : '已取消导出'))
    .catch((e) => toast('导出失败：' + e.message));
}

function initTaskMenu() {
  const menu = $('#taskMenu');
  $('#moreBtn').onclick = (e) => { e.stopPropagation(); menu.classList.toggle('open'); };
  document.addEventListener('click', () => { menu.classList.remove('open'); $('#modelMenu').classList.remove('open'); $('#chatModelMenu').classList.remove('open'); });
  menu.onclick = (e) => {
    const btn = e.target.closest('[data-task-action]');
    if (!btn) return;
    const task = activeTask();
    if (!task) return;
    const action = btn.dataset.taskAction;
    if (action === 'rename') {
      const name = prompt('重命名会话', task.title);
      if (name && name.trim()) { task.title = name.trim(); saveTasks(); renderTasks(); renderMessages(); }
    } else if (action === 'pin') {
      task.pinned = !task.pinned; saveTasks(); renderTasks(); toast(task.pinned ? '已置顶' : '已取消置顶');
    } else if (action === 'export') {
      exportTask();
    } else if (action === 'archive') {
      task.archived = !task.archived; saveTasks(); renderTasks();
      toast(task.archived ? '已归档' : '已恢复');
      if (task.archived && task.id === activeId) {
        const next = tasks.find((t) => !t.archived);
        if (next) { activeId = next.id; renderMessages(); }
      }
    } else if (action === 'delete') {
      if (!confirm('确定删除会话「' + task.title + '」吗？此操作不可撤销。')) return;
      tasks = tasks.filter((t) => t.id !== task.id);
      if (!tasks.length) tasks = defaultTasks();
      activeId = tasks[0].id; saveTasks(); renderTasks(); renderMessages(); toast('已删除会话');
    }
  };
  $('#showArchived').onclick = () => {
    showArchived = !showArchived;
    $('#showArchived').style.color = showArchived ? 'var(--green)' : '';
    renderTasks($('#taskSearch').value);
    toast(showArchived ? '已显示归档会话' : '已隐藏归档会话');
  };
}

function initAbout() {
  const modal = $('#aboutModal');
  if (!modal) return;
  const versionText = $('#versionText');
  if (versionText) versionText.textContent = ABOUT_INFO.version;
  const aboutVersion = $('#aboutVersion');
  if (aboutVersion) aboutVersion.textContent = ABOUT_INFO.version;
  $('#aboutBtn').onclick = () => modal.classList.add('open');
  $('#closeAboutModal').onclick = () => modal.classList.remove('open');
  $('#closeAboutFoot').onclick = () => modal.classList.remove('open');
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('open'); });
  $$('#aboutModal [data-open-url]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await bridge.openExternal(btn.dataset.openUrl);
        toast('已在浏览器中打开链接');
      } catch (error) {
        toast('打开失败：' + String(error.message || error));
      }
    };
  });
}

function renderTemplates() {
  const box = $('#savedTemplates');
  box.innerHTML = '';
  templates.forEach((t) => {
    const el = document.createElement('span');
    el.className = 'saved-template';
    el.textContent = t.name + ' · ' + t.tpl;
    const del = document.createElement('button');
    del.textContent = '×';
    del.title = '删除模板';
    del.onclick = () => {
      templates = templates.filter((x) => x.id !== t.id);
      saveTemplates(); renderTemplates(); toast('已删除模板');
    };
    el.onclick = () => {
      $('#cTopic').value = t.topic; $('#cAudience').value = t.audience;
      $('#cTone').value = t.tone; $('#cLength').value = t.length;
      $$('.template-card').forEach((c) => c.classList.toggle('active', c.dataset.tpl === t.tpl));
      toast('已载入模板：' + t.name);
    };
    el.appendChild(del);
    box.appendChild(el);
  });
  if (!templates.length) box.innerHTML = '<span style="font-size:11px;color:var(--muted)">暂无保存的模板</span>';
}

function renderVersions() {
  const box = $('#versions');
  box.innerHTML = '';
  versions.forEach((v, i) => {
    const btn = document.createElement('button');
    btn.className = 'version-chip' + (i === versions.length - 1 ? ' active' : '');
    btn.textContent = 'V' + (i + 1);
    btn.onclick = () => {
      $('#createEditor').innerText = v;
      $$('.version-chip').forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      toast('已切换到版本 ' + (i + 1));
    };
    box.appendChild(btn);
  });
}

function renderSnippets(filter = '') {
  const q = filter.trim().toLowerCase();
  const list = $('#snippetList');
  list.innerHTML = '';
  snippets.filter((s) => !q || (s.name + s.language + s.code).toLowerCase().includes(q)).forEach((s, i) => {
    const card = document.createElement('div');
    card.className = 'snippet-card';
    card.style.animationDelay = (i * 35) + 'ms';
    card.innerHTML = `<div class="snippet-head"><div><b></b><span class="lang-badge"></span></div><span style="font-size:10px;color:var(--muted)"></span></div><p></p><div class="snippet-preview"></div><div class="snippet-actions"><button class="chip-btn">复制</button><button class="chip-btn">删除</button></div>`;
    card.querySelector('b').textContent = s.name;
    card.querySelector('.lang-badge').textContent = s.language;
    card.querySelector('.snippet-head span').textContent = s.code.split('\n').length + ' 行';
    card.querySelector('p').textContent = s.code.slice(0, 100);
    card.querySelector('.snippet-preview').textContent = s.code;
    const [copyBtn, delBtn] = card.querySelectorAll('.snippet-actions button');
    copyBtn.onclick = () => copyText(s.code);
    delBtn.onclick = () => {
      if (!confirm('删除片段「' + s.name + '」？')) return;
      snippets = snippets.filter((x) => x.id !== s.id);
      saveSnippets(); renderSnippets($('#snippetSearch').value); toast('已删除片段');
    };
    list.appendChild(card);
  });
  if (!snippets.length) list.innerHTML = '<div class="empty">暂无代码片段</div>';
}

function initMonaco() {
  if (!window.require || typeof window.require.config !== 'function') {
    setTimeout(initMonaco, 180);
    return;
  }
  window.MonacoEnvironment = { getWorkerUrl: () => './editor-worker.js' };
  window.require.config({ paths: { vs: './vendor/monaco/vs' } });
  window.require(['vs/editor/editor.main'], (monaco) => {
    models['main.py'] = monaco.editor.createModel(
      codeFiles['main.py'], 'python', monaco.Uri.parse('file:///main.py')
    );
    models['requirements.txt'] = monaco.editor.createModel(
      codeFiles['requirements.txt'], 'plaintext', monaco.Uri.parse('file:///requirements.txt')
    );
    models['README.md'] = monaco.editor.createModel(
      codeFiles['README.md'], 'markdown', monaco.Uri.parse('file:///README.md')
    );
    editor = monaco.editor.create(document.getElementById('monacoEditor'), {
      model: models[currentFile],
      theme: 'vs-dark',
      automaticLayout: true,
      fontSize: 13,
      lineHeight: 20,
      tabSize: 4,
      insertSpaces: true,
      minimap: { enabled: true, renderCharacters: false },
      folding: true,
      bracketPairColorization: { enabled: true },
      scrollBeyondLastLine: false,
      renderLineHighlight: 'all',
      smoothScrolling: true,
      cursorBlinking: 'smooth',
      wordWrap: 'on',
      padding: { top: 10 }
    });
    editor.onDidChangeCursorPosition((e) => {
      const lang = currentFile.endsWith('.py') ? 'Python' : currentFile.endsWith('.md') ? 'Markdown' : 'Text';
      $('#editorStatus').textContent = lang + ' · UTF-8 · Ln ' + e.position.lineNumber + ', Col ' + e.position.column;
    });
    monacoReady = true;
    window.__ghMonaco = monaco;
    window.__ghMonacoReady = true;
  });
}

/* ---------- 沙箱虚拟机 ---------- */
function defaultVmFs() {
  return {
    '/home/user/hello.py': 'print("你好，沙箱世界！")\n',
    '/home/user/notes.md': '# 沙箱笔记\n\n这是一个隔离的虚拟文件系统。\nAI 可以在这里创建、修改和运行文件。\n',
    '/etc/config.json': '{"sandbox": true, "theme": "dark"}\n'
  };
}
function saveVmFs() { saveJSON('gh_vm_fs_v1', vmFs); }
function vmPath(p) {
  if (!p || p === '~') return '/home/user';
  if (p.startsWith('/')) return p;
  if (p.startsWith('~/')) return '/home/user/' + p.slice(2);
  return '/home/user/' + p;
}
function vmTerm(text, isError) {
  ['#vmTermOut', '#vmIdeTermOut'].forEach((selector) => {
    const out = $(selector);
    if (!out) return;
    const line = document.createElement('div');
    if (isError) line.className = 'err';
    line.textContent = text;
    out.appendChild(line);
    out.scrollTop = out.scrollHeight;
  });
}
function vmOutput(text, isError) {
  const box = $('#vmIdeRunOut');
  if (!box) return;
  const line = document.createElement('div');
  if (isError) line.style.color = '#fca5a5';
  line.textContent = text;
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
}
function vmLanguage(path) {
  const ext = path.split('.').pop().toLowerCase();
  return ({
    py: 'python', js: 'javascript', ts: 'typescript', json: 'json',
    md: 'markdown', html: 'html', css: 'css', yml: 'yaml', yaml: 'yaml',
    sh: 'shell', sql: 'sql', xml: 'xml'
  })[ext] || 'plaintext';
}
function vmLog(text, cls) {
  const log = $('#vmAiLog');
  const msg = document.createElement('div');
  msg.className = 'vm-ai-msg ' + (cls || '');
  msg.textContent = text;
  log.appendChild(msg);
  log.scrollTop = log.scrollHeight;
}
function vmOpenApp(name) {
  $$('.vm-app').forEach((a) => a.classList.toggle('active', a.id === 'vmApp' + name[0].toUpperCase() + name.slice(1)));
  $$('.vm-icons button[data-vm-app]').forEach((b) => b.classList.toggle('active', b.dataset.vmApp === name));
  if (name === 'editor' && vmEditorInstance) setTimeout(() => vmEditorInstance.layout(), 60);
}
function vmRenderFiles() {
  const list = $('#vmFilesList');
  if (list) {
    list.innerHTML = '';
    Object.keys(vmFs).sort().forEach((path) => {
      const item = document.createElement('div');
      item.className = 'vm-file';
      item.innerHTML = '<span></span><small></small>';
      item.querySelector('span').textContent = '📄 ' + path.split('/').pop();
      item.querySelector('small').textContent = path;
      item.onclick = () => vmOpenFile(path);
      list.appendChild(item);
    });
  }
  vmRenderIdeTree();
  vmRenderIdeSearch(($('#vmIdeSearchInput') && $('#vmIdeSearchInput').value) || '');
}
function vmEnsureModel(path) {
  if (!vmEditorModels[path]) {
    const model = vmEditorMonaco.editor.createModel(
      vmFs[path] || '', vmLanguage(path),
      vmEditorMonaco.Uri.parse('file://' + path)
    );
    model.onDidChangeContent(() => {
      vmFs[path] = model.getValue();
      vmDirty[path] = true;
      clearTimeout(vmSaveTimer);
      vmSaveTimer = setTimeout(() => { saveVmFs(); vmRenderIdeTabs(); }, 400);
    });
    vmEditorModels[path] = model;
  }
  return vmEditorModels[path];
}
function vmUpdateStatus(position) {
  const left = $('#vmIdeStatusLeft');
  const right = $('#vmIdeStatusRight');
  if (left) left.textContent = vmActivePath || '未打开文件';
  if (right) {
    const pos = position || (vmEditorInstance && vmEditorInstance.getPosition()) || { lineNumber: 1, column: 1 };
    right.textContent = 'UTF-8 · Ln ' + pos.lineNumber + ', Col ' + pos.column + ' · ' + (vmActivePath ? vmLanguage(vmActivePath) : 'Plain Text');
  }
}
function vmRenderIdeTabs() {
  const box = $('#vmIdeTabs');
  if (!box) return;
  box.innerHTML = '';
  vmTabs.forEach((path) => {
    const tab = document.createElement('div');
    tab.className = 'vm-ide-tab' + (path === vmActivePath ? ' active' : '');
    const name = document.createElement('span');
    name.textContent = path.split('/').pop();
    const dot = document.createElement('i');
    dot.className = 'dirty';
    dot.textContent = vmDirty[path] ? '●' : '';
    const close = document.createElement('button');
    close.className = 'x';
    close.textContent = '×';
    close.title = '关闭标签';
    close.onclick = (e) => { e.stopPropagation(); vmCloseTab(path); };
    tab.onclick = () => vmOpenFile(path, false);
    tab.append(name, dot, close);
    box.appendChild(tab);
  });
  vmUpdateStatus();
}
function vmRenderIdeTree() {
  const tree = $('#vmIdeTree');
  if (!tree) return;
  tree.innerHTML = '';
  const groups = {};
  Object.keys(vmFs).sort().forEach((path) => {
    const dir = path.substring(0, path.lastIndexOf('/')) || '/';
    (groups[dir] = groups[dir] || []).push(path);
  });
  Object.keys(groups).sort().forEach((dir) => {
    const group = document.createElement('div');
    group.className = 'vm-tree-group';
    const header = document.createElement('div');
    header.className = 'vm-tree-dir';
    header.textContent = '▾ ' + dir;
    group.appendChild(header);
    groups[dir].forEach((path) => {
      const item = document.createElement('div');
      item.className = 'vm-tree-item' + (path === vmActivePath ? ' active' : '');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = (vmLanguage(path) === 'python' ? '🐍 ' : '📄 ') + path.split('/').pop();
      const del = document.createElement('button');
      del.className = 'del';
      del.textContent = '×';
      del.title = '删除文件';
      del.onclick = (e) => { e.stopPropagation(); vmDeleteVmFile(path); };
      item.onclick = () => vmOpenFile(path);
      item.append(name, del);
      group.appendChild(item);
    });
    tree.appendChild(group);
  });
}
function vmRenderIdeSearch(query) {
  const box = $('#vmIdeSearchResults');
  if (!box) return;
  const q = String(query || '').trim().toLowerCase();
  box.innerHTML = '';
  if (!q) {
    box.innerHTML = '<div class="vm-ide-empty">输入关键词，搜索沙箱中所有文件的内容。</div>';
    return;
  }
  const hits = Object.keys(vmFs).filter((path) => vmFs[path].toLowerCase().includes(q));
  if (!hits.length) {
    box.innerHTML = '<div class="vm-ide-empty">没有匹配结果</div>';
    return;
  }
  hits.forEach((path) => {
    const hit = document.createElement('div');
    hit.className = 'vm-ide-hit';
    hit.textContent = path + ' · ' + vmFs[path].slice(0, 60).replace(/\n/g, ' ');
    hit.onclick = () => vmOpenFile(path);
    box.appendChild(hit);
  });
}
function vmOpenFile(path, switchApp = true) {
  const normalized = vmPath(path);
  if (!(normalized in vmFs)) {
    vmFs[normalized] = '';
    saveVmFs();
    vmRenderFiles();
  }
  if (!vmIdeReady) {
    vmPendingPath = normalized;
    if (switchApp) vmOpenApp('editor');
    return;
  }
  const model = vmEnsureModel(normalized);
  if (!vmTabs.includes(normalized)) vmTabs.push(normalized);
  vmActivePath = normalized;
  vmCurrentFile = normalized;
  vmEditorInstance.setModel(model);
  vmRenderIdeTabs();
  vmRenderIdeTree();
  vmUpdateStatus();
  if (switchApp) vmOpenApp('editor');
  setTimeout(() => vmEditorInstance.layout(), 60);
}
function vmCloseTab(path) {
  const index = vmTabs.indexOf(path);
  if (index < 0) return;
  vmTabs.splice(index, 1);
  if (vmActivePath === path) {
    vmActivePath = vmTabs[Math.max(0, index - 1)] || null;
    vmCurrentFile = vmActivePath;
    if (vmActivePath) vmEditorInstance.setModel(vmEnsureModel(vmActivePath));
    else vmEditorInstance.setModel(null);
  }
  vmRenderIdeTabs();
  vmRenderIdeTree();
  setTimeout(() => vmEditorInstance.layout(), 40);
}
function vmNewFile() {
  const name = prompt('新文件路径', '/home/user/new_script.py');
  if (!name || !name.trim()) return;
  const path = vmPath(name.trim());
  if (path in vmFs) return toast('文件已存在：' + path);
  vmFs[path] = '# 新建文件\n';
  saveVmFs();
  vmRenderFiles();
  vmOpenFile(path);
  vmTerm('已新建：' + path);
}
function vmDeleteVmFile(path) {
  if (!confirm('删除沙箱文件「' + path + '」？')) return;
  delete vmFs[path];
  if (vmEditorModels[path]) { vmEditorModels[path].dispose(); delete vmEditorModels[path]; }
  if (vmTabs.includes(path)) {
    const idx = vmTabs.indexOf(path);
    vmTabs.splice(idx, 1);
    if (vmActivePath === path) {
      vmActivePath = vmTabs[Math.max(0, idx - 1)] || null;
      vmCurrentFile = vmActivePath;
      if (vmIdeReady) vmEditorInstance.setModel(vmActivePath ? vmEnsureModel(vmActivePath) : null);
    }
  }
  delete vmDirty[path];
  saveVmFs();
  vmRenderFiles();
  vmRenderIdeTabs();
  vmTerm('已删除：' + path);
}
function vmSaveCurrent() {
  if (!vmActivePath) return toast('请先打开一个文件');
  if (vmEditorInstance && vmEditorInstance.getModel()) vmFs[vmActivePath] = vmEditorInstance.getValue();
  vmDirty[vmActivePath] = false;
  saveVmFs();
  vmRenderFiles();
  vmRenderIdeTabs();
  vmTerm('已保存：' + vmActivePath);
  toast('已保存 ' + vmActivePath.split('/').pop());
}
async function vmRunCurrent() {
  if (!vmActivePath) return toast('请先打开一个文件');
  vmSaveCurrent();
  vmSetPanelTab('output');
  vmTogglePanel(false);
  const out = $('#vmIdeRunOut');
  if (out) out.innerHTML = '';
  vmOutput('▶ 运行 ' + vmActivePath);
  await vmRunCommand('python ' + vmActivePath, true);
}
function vmFormatCurrent() {
  if (!vmEditorInstance || !vmEditorInstance.getModel()) return;
  const text = vmEditorInstance.getValue().split('\n').map((line) => line.replace(/\s+$/, '')).join('\n');
  vmEditorInstance.setValue(text);
  toast('已整理行尾空白');
}
function vmTogglePanel(force) {
  const panel = $('#vmIdePanel');
  if (!panel) return;
  const collapsed = typeof force === 'boolean' ? force : !panel.classList.contains('collapsed');
  panel.classList.toggle('collapsed', collapsed);
  const toggle = $('#vmIdePanelToggle');
  if (toggle) toggle.textContent = collapsed ? '⌃' : '⌄';
  if (!collapsed && vmEditorInstance) setTimeout(() => vmEditorInstance.layout(), 80);
}
function vmSetPanelTab(tab) {
  $$('.vm-ide-ptabs button').forEach((b) => b.classList.toggle('active', b.dataset.ptab === tab));
  $$('.vm-ide-pview').forEach((v) => v.classList.toggle('active', v.dataset.pview === tab));
  if (tab === 'terminal') {
    const input = $('#vmIdeTermInput');
    if (input) setTimeout(() => input.focus(), 50);
  }
}
function vmSetSideView(view) {
  const map = { files: 'vmIdeFilesView', search: 'vmIdeSearchView', settings: 'vmIdeSettingsView' };
  $$('.vm-ide-side-view').forEach((v) => v.classList.toggle('active', v.id === map[view]));
  const title = $('#vmIdeSideTitle');
  if (title) title.textContent = ({ files: '资源管理器', search: '搜索', settings: '编辑器设置' })[view] || '资源管理器';
  $$('.vm-ide-activity button').forEach((b) => b.classList.toggle('active', b.dataset.ideView === view));
}
function vmInitIde() {
  if (!window.__ghMonacoReady) { setTimeout(vmInitIde, 180); return; }
  if (vmIdeReady) return;
  const monaco = window.__ghMonaco;
  vmEditorMonaco = monaco;
  vmEditorInstance = monaco.editor.create(document.getElementById('vmMonaco'), {
    theme: 'vs-dark',
    automaticLayout: true,
    fontSize: 13,
    lineHeight: 20,
    tabSize: 4,
    insertSpaces: true,
    minimap: { enabled: true, renderCharacters: false },
    folding: true,
    bracketPairColorization: { enabled: true },
    scrollBeyondLastLine: false,
    smoothScrolling: true,
    cursorBlinking: 'smooth',
    renderLineHighlight: 'all',
    wordWrap: 'on',
    padding: { top: 10, bottom: 10 }
  });
  vmEditorInstance.onDidChangeCursorPosition((e) => vmUpdateStatus(e.position));
  vmIdeReady = true;
  const first = vmPendingPath || Object.keys(vmFs)[0];
  if (first) vmOpenFile(first, false);
  vmRenderIdeTabs();
  vmRenderIdeTree();
}
const vmIdeCommands = [
  { name: '新建文件', run: () => vmNewFile() },
  { name: '保存当前文件', run: () => vmSaveCurrent() },
  { name: '运行当前文件', run: () => vmRunCurrent() },
  { name: '关闭当前标签', run: () => vmActivePath && vmCloseTab(vmActivePath) },
  { name: '查找 / 替换', run: () => vmEditorInstance && vmEditorInstance.getAction('editor.action.find').run() },
  { name: '整理行尾空白', run: () => vmFormatCurrent() },
  { name: '切换终端面板', run: () => vmTogglePanel() },
  { name: '清空终端', run: () => { ['#vmTermOut', '#vmIdeTermOut'].forEach((s) => { const el = $(s); if (el) el.innerHTML = ''; }); vmTerm('终端已清空'); } },
  { name: '打开文件：hello.py', run: () => vmOpenFile('/home/user/hello.py') },
  { name: '打开文件：notes.md', run: () => vmOpenFile('/home/user/notes.md') },
  { name: '打开文件：config.json', run: () => vmOpenFile('/etc/config.json') },
  { name: '刷新资源管理器', run: () => { vmRenderFiles(); vmRenderIdeTabs(); } },
  { name: '显示资源管理器', run: () => vmSetSideView('files') },
  { name: '显示全局搜索', run: () => vmSetSideView('search') },
  { name: '显示编辑器设置', run: () => vmSetSideView('settings') },
  { name: '返回主界面', run: () => $('#vmOverlay').classList.remove('open') }
];
function vmRenderIdePalette(filter = '') {
  const list = $('#vmIdePaletteList');
  if (!list) return;
  list.innerHTML = '';
  vmIdeCommands.filter((c) => !filter || c.name.toLowerCase().includes(filter.toLowerCase())).forEach((c, i) => {
    const btn = document.createElement('button');
    btn.textContent = c.name;
    if (i === 0) btn.classList.add('active');
    btn.onclick = () => { $('#vmIdePalette').classList.remove('open'); c.run(); };
    list.appendChild(btn);
  });
}
function vmOpenIdePalette() {
  vmRenderIdePalette();
  $('#vmIdePalette').classList.add('open');
  const input = $('#vmIdePaletteInput');
  input.value = '';
  input.focus();
}
async function vmRunCommand(raw, fromAi) {
  const line = String(raw).trim();
  if (!line) return;
  if (!fromAi) vmTerm('$ ' + line);
  const parts = line.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const arg = parts.slice(1).join(' ');
  if (cmd === 'help') {
    vmTerm('可用命令：help | pwd | ls | cat <file> | write <file> <内容> | echo "内容" > <file> | rm <file> | open <file> | python <file> | clear | tree');
  } else if (cmd === 'pwd') {
    vmTerm('/home/user');
  } else if (cmd === 'ls' || cmd === 'dir') {
    const base = arg ? vmPath(arg) : '/home/user';
    const items = Object.keys(vmFs).filter((p) => p.startsWith(base));
    vmTerm(items.length ? items.join('\n') : '（空目录）');
  } else if (cmd === 'tree') {
    vmTerm(Object.keys(vmFs).sort().join('\n'));
  } else if (cmd === 'cat' || cmd === 'type') {
    const path = vmPath(arg);
    if (!(path in vmFs)) vmTerm('文件不存在：' + path, true);
    else vmTerm(vmFs[path]);
  } else if (cmd === 'write') {
    const match = arg.match(/^(\S+)\s+([\s\S]*)$/);
    if (!match) return vmTerm('用法：write <file> <内容>', true);
    const path = vmPath(match[1]);
    const content = match[2].replace(/^["']|["']$/g, '');
    vmFs[path] = content;
    if (vmEditorModels[path] && vmEditorModels[path].getValue() !== content) vmEditorModels[path].setValue(content);
    saveVmFs(); vmRenderFiles();
    vmTerm('已写入：' + path);
  } else if (cmd === 'echo') {
    const idx = arg.indexOf('>');
    if (idx < 0) return vmTerm(arg.replace(/^["']|["']$/g, ''));
    const path = vmPath(arg.slice(idx + 1).trim());
    const content = arg.slice(0, idx).trim().replace(/^["']|["']$/g, '');
    vmFs[path] = content + '\n';
    if (vmEditorModels[path] && vmEditorModels[path].getValue() !== vmFs[path]) vmEditorModels[path].setValue(vmFs[path]);
    saveVmFs(); vmRenderFiles();
    vmTerm('已写入：' + path);
  } else if (cmd === 'rm' || cmd === 'del') {
    const path = vmPath(arg);
    if (!(path in vmFs)) return vmTerm('文件不存在：' + path, true);
    delete vmFs[path];
    if (vmEditorModels[path]) { vmEditorModels[path].dispose(); delete vmEditorModels[path]; }
    if (vmTabs.includes(path)) {
      const idx = vmTabs.indexOf(path);
      vmTabs.splice(idx, 1);
      if (vmActivePath === path) {
        vmActivePath = vmTabs[Math.max(0, idx - 1)] || null;
        vmCurrentFile = vmActivePath;
        if (vmIdeReady) vmEditorInstance.setModel(vmActivePath ? vmEnsureModel(vmActivePath) : null);
      }
    }
    delete vmDirty[path];
    saveVmFs(); vmRenderFiles(); vmRenderIdeTabs(); vmTerm('已删除：' + path);
  } else if (cmd === 'open' || cmd === 'edit') {
    vmOpenFile(arg); vmTerm('已打开：' + vmPath(arg));
  } else if (cmd === 'clear') {
    ['#vmTermOut', '#vmIdeTermOut'].forEach((s) => { const el = $(s); if (el) el.innerHTML = ''; });
    const runOut = $('#vmIdeRunOut'); if (runOut) runOut.innerHTML = '';
  } else if (cmd === 'python' || cmd === 'py') {
    const path = vmPath(arg);
    if (!(path in vmFs)) return vmTerm('文件不存在：' + path, true);
    vmTerm('正在运行 ' + path + ' …');
    vmOutput('正在运行 ' + path + ' …');
    try {
      const result = await bridge.runPython(vmFs[path]);
      vmTerm(result.stdout || '（无输出）', Boolean(result.stderr));
      if (result.stderr) vmTerm(result.stderr, true);
      vmOutput(result.stdout || '（无输出）', Boolean(result.stderr));
      if (result.stderr) vmOutput(result.stderr, true);
      vmOutput('退出码：' + result.code);
    } catch (error) {
      vmTerm('运行失败：' + error.message, true);
      vmOutput('运行失败：' + error.message, true);
    }
  } else {
    vmTerm('未知命令：' + cmd + '，输入 help 查看帮助', true);
  }
}
async function vmAiExecute(text) {
  if (vmAiBusy) return;
  vmAiBusy = true;
  $('#vmAiSend').disabled = true;
  vmLog('你：' + text);
  try {
    if (config.simulate) {
      const path = '/home/user/ai_generated.py';
      const code = 'print("你好，世界！这是 AI 在沙箱中创建并运行的文件。")';
      const steps = ['write ' + path + ' ' + code, 'python ' + path];
      vmLog('AI：我来创建文件并运行它。');
      for (const step of steps) {
        vmLog('CMD: ' + step, 'cmd');
        await vmRunCommand(step, true);
      }
      vmLog('AI：完成，已在沙箱中运行 ai_generated.py。');
    } else {
      const messages = [
        { role: 'system', content: '你是一个隔离沙箱中的 AI 助手。只能输出以 CMD: 开头的终端命令，可用命令：pwd, ls, cat <file>, write <file> <内容>, echo "内容" > <file>, rm <file>, python <file>, open <file>, tree。每行一条命令，最后输出 ###DONE。不要输出其他解释。' },
        { role: 'user', content: text }
      ];
      let reply = '';
      bridge.onChunk((d) => { reply += d; });
      bridge.onError((e) => { reply = '请求失败：' + e; });
      await new Promise((resolve) => {
        bridge.onDone(resolve);
        bridge.chat({ endpoint: config.endpoint, apiKey: config.apiKey, model: config.model, temperature: 0.2, maxTokens: 1024, messages });
      });
      vmLog('AI：' + reply);
      const commands = reply.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('CMD:')).map((l) => l.slice(4).trim());
      for (const command of commands) {
        vmLog('CMD: ' + command, 'cmd');
        await vmRunCommand(command, true);
      }
      if (!commands.length) vmLog('AI 未返回可执行命令，可尝试更明确的指令。', 'err');
    }
  } catch (error) {
    vmLog('执行失败：' + String(error.message || error), 'err');
  } finally {
    vmAiBusy = false;
    $('#vmAiSend').disabled = false;
  }
}
function openVM() {
  initVM();
  $('#vmOverlay').classList.add('open');
  $('#vmBoot').classList.remove('hide');
  vmInitIde();
  setTimeout(() => {
    $('#vmBoot').classList.add('hide');
    vmOpenApp('editor');
    if (vmEditorInstance) vmEditorInstance.layout();
    vmSetPanelTab('terminal');
  }, 1700);
}
function initVM() {
  if (vmInitialized) return;
  vmInitialized = true;
  vmFs = loadJSON('gh_vm_fs_v1', defaultVmFs());
  vmRenderFiles();
  vmRenderIdeTabs();
  vmRenderIdePalette();
  vmTerm('galize sandbox VM 1.0 已就绪。');
  $('#vmClose').onclick = () => $('#vmOverlay').classList.remove('open');
  $('#vmRestart').onclick = () => {
    $('#vmBoot').classList.remove('hide');
    setTimeout(() => {
      $('#vmBoot').classList.add('hide');
      if (vmEditorInstance) vmEditorInstance.layout();
    }, 1200);
    vmTerm('系统已重启。');
  };
  $$('.vm-icons button[data-vm-app]').forEach((b) => b.onclick = () => vmOpenApp(b.dataset.vmApp));
  const bindTermInput = (selector) => {
    const input = $(selector);
    if (!input) return;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const value = e.target.value; e.target.value = ''; vmRunCommand(value); }
    });
  };
  bindTermInput('#vmTermInput');
  bindTermInput('#vmIdeTermInput');
  $('#vmAiSend').onclick = () => {
    const input = $('#vmAiInput');
    const value = input.value.trim();
    if (!value) return;
    input.value = '';
    vmAiExecute(value);
  };
  $('#vmAiInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#vmAiSend').click();
  });

  $('#vmNewFile').onclick = vmNewFile;
  $('#vmRefreshTree').onclick = () => { vmRenderFiles(); vmRenderIdeTabs(); toast('资源管理器已刷新'); };
  $('#vmIdeSave').onclick = vmSaveCurrent;
  $('#vmIdeRun').onclick = vmRunCurrent;
  $('#vmIdeFind').onclick = () => vmEditorInstance && vmEditorInstance.getAction('editor.action.find').run();
  $('#vmIdePaletteBtn').onclick = vmOpenIdePalette;
  $('#vmIdePanelToggle').onclick = () => vmTogglePanel();
  const vmPanel = $('#vmIdePanel');
  const vmResizer = $('#vmIdeResizer');
  let vmResizing = false, vmResizeStartY = 0, vmResizeStartH = 0;
  vmResizer.addEventListener('mousedown', (e) => {
    vmResizeStartH = vmPanel.classList.contains('collapsed') ? 330 : vmPanel.offsetHeight;
    vmPanel.classList.remove('collapsed');
    vmResizing = true;
    vmResizeStartY = e.clientY;
    document.body.style.cursor = 'ns-resize';
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    if (!vmResizing) return;
    const height = Math.max(140, Math.min(560, vmResizeStartH + vmResizeStartY - e.clientY));
    vmPanel.style.height = height + 'px';
    if (vmEditorInstance) vmEditorInstance.layout();
  });
  document.addEventListener('mouseup', () => {
    if (!vmResizing) return;
    vmResizing = false;
    document.body.style.cursor = '';
    if (vmEditorInstance) vmEditorInstance.layout();
  });
  $$('.vm-ide-ptabs button').forEach((b) => b.onclick = () => vmSetPanelTab(b.dataset.ptab));
  $$('.vm-ide-activity button').forEach((b) => b.onclick = () => {
    const view = b.dataset.ideView;
    if (view === 'run') { vmRunCurrent(); vmSetSideView('files'); return; }
    vmSetSideView(view);
  });
  $('#vmIdeSearchInput').oninput = (e) => vmRenderIdeSearch(e.target.value);
  const applyVmIdeOptions = () => {
    if (!vmEditorInstance) return;
    vmEditorInstance.updateOptions({
      fontSize: Number($('#vmIdeFontSize').value),
      minimap: { enabled: $('#vmIdeMinimap').checked, renderCharacters: false },
      wordWrap: $('#vmIdeWordWrap').checked ? 'on' : 'off',
      lineNumbers: $('#vmIdeLineNumbers').checked ? 'on' : 'off',
      folding: $('#vmIdeFolding').checked
    });
  };
  $('#vmIdeFontSize').oninput = (e) => { $('#vmIdeFontOut').textContent = e.target.value; applyVmIdeOptions(); };
  ['vmIdeMinimap', 'vmIdeWordWrap', 'vmIdeLineNumbers', 'vmIdeFolding'].forEach((id) => {
    $('#' + id).onchange = applyVmIdeOptions;
  });
  $('#vmIdePalette').onclick = (e) => { if (e.target.id === 'vmIdePalette') e.target.classList.remove('open'); };
  $('#vmIdePaletteInput').oninput = (e) => vmRenderIdePalette(e.target.value);
  $('#vmIdePaletteInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = $('#vmIdePaletteList button');
      if (first) first.click();
    }
  });
  vmSetSideView('files');
  vmSetPanelTab('terminal');
  const tick = () => { const el = $('#vmClock'); if (el) el.textContent = new Date().toLocaleTimeString(); };
  tick(); setInterval(tick, 1000);
}

function applyCustomTheme(theme) {
  const root = document.documentElement;
  const props = ['--green', '--cyan', '--page-bg', '--glass-bg', '--glass-border', '--glass-highlight', '--glass-blur', '--radius'];
  if (!theme) { props.forEach((p) => root.style.removeProperty(p)); return; }
  const dark = config.theme === 'dark';
  const opacity = (Number(theme.glass) / 100).toFixed(2);
  const baseRgb = dark ? '32,36,43' : '255,255,255';
  root.style.setProperty('--green', theme.primary);
  root.style.setProperty('--cyan', theme.accent);
  root.style.setProperty('--page-bg', 'linear-gradient(125deg,' + theme.bg1 + ' 0%,' + theme.bg2 + ' 50%,' + theme.bg3 + ' 100%)');
  root.style.setProperty('--glass-bg', 'rgba(' + baseRgb + ',' + opacity + ')');
  root.style.setProperty('--glass-border', dark ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.72)');
  root.style.setProperty('--glass-highlight', 'linear-gradient(135deg,rgba(255,255,255,' + (dark ? '.14' : '.7') + '),rgba(255,255,255,0) 45%)');
  root.style.setProperty('--glass-blur', theme.blur + 'px');
  root.style.setProperty('--radius', theme.radius + 'px');
}
function applyTheme() {
  document.documentElement.dataset.theme = config.theme || 'light';
  applyCustomTheme(config.customTheme);
}

function updateModeBadge() {
  const badge = $('#aiModeBadge');
  if (!badge) return;
  badge.textContent = config.simulate ? '模拟' : 'API';
  badge.classList.toggle('api', !config.simulate);
  badge.title = config.simulate ? '当前使用内置模拟响应' : '当前使用真实 API：' + (config.platform || 'custom');
}

/* ---------- 视频生成 ---------- */
function loadVideoJobs() {
  const parsed = loadJSON('gh_videos_v1', []);
  return Array.isArray(parsed) ? parsed : [];
}
function saveVideoJobs() { saveJSON('gh_videos_v1', videoJobs); }
function setVideoModeBadge() {
  const badge = $('#videoModeBadge');
  if (badge) badge.textContent = config.videoSimulate ? '演示模式' : '真实 API';
}
function setVideoProgress(percent, text) {
  const value = Math.max(0, Math.min(100, Number(percent) || 0));
  const bar = $('#videoBar');
  if (bar) bar.style.width = value + '%';
  const pct = $('#videoProgressPct');
  if (pct) pct.textContent = value + '%';
  const label = $('#videoProgressText');
  if (label) label.textContent = text || '生成中…';
}
function readVideoForm() {
  return {
    prompt: $('#videoPrompt').value.trim(),
    style: ($('#videoStyles .active') && $('#videoStyles .active').dataset.style) || '电影感',
    ratio: $('#videoRatio').value,
    duration: $('#videoDuration').value,
    resolution: $('#videoResolution').value,
    image: videoImage ? videoImage.name : null
  };
}
function renderVideoHistory() {
  const list = $('#videoHistoryList');
  if (!list) return;
  list.innerHTML = '';
  if (!videoJobs.length) {
    list.innerHTML = '<div class="empty">暂无视频任务</div>';
    return;
  }
  videoJobs.slice().reverse().forEach((job) => {
    const item = document.createElement('div');
    item.className = 'video-history-item';
    const info = document.createElement('div');
    const title = document.createElement('b');
    title.textContent = job.prompt;
    const meta = document.createElement('small');
    meta.textContent = new Date(job.created).toLocaleString() + ' · ' + job.style + ' · ' + job.ratio + ' · ' + job.duration + ' · ' + job.resolution;
    info.append(title, meta);
    const tag = document.createElement('span');
    tag.className = 'tag' + (job.real ? ' real' : '');
    tag.textContent = job.real ? '真实生成' : '演示';
    item.append(info, tag);
    item.onclick = () => {
      videoCurrent = job;
      renderVideoResult();
      toast('已载入历史任务');
    };
    list.appendChild(item);
  });
}
function renderVideoResult() {
  const stage = $('#videoStage');
  const player = $('#videoPlayer');
  const placeholder = $('#videoPlaceholder');
  if (!stage) return;
  if (!videoCurrent) {
    stage.classList.remove('playing', 'demo');
    player.style.display = 'none';
    placeholder.querySelector('b').textContent = '预览区域';
    placeholder.querySelector('span').textContent = '生成完成后在这里播放视频';
    $('#videoResultTag').textContent = '尚无结果';
    $('#videoResultInfo').textContent = '在左侧填写描述并点击生成';
    $('#videoDownload').textContent = '下载';
    return;
  }
  if (videoCurrent.demo) {
    stage.classList.add('demo');
    stage.classList.remove('playing');
    player.style.display = 'none';
    placeholder.querySelector('b').textContent = '演示预览';
    placeholder.querySelector('span').textContent = videoCurrent.prompt.slice(0, 42) + (videoCurrent.prompt.length > 42 ? '…' : '');
    $('#videoResultTag').textContent = '演示预览';
    $('#videoResultInfo').textContent = '演示模式未调用真实模型，可下载提示词';
    $('#videoDownload').textContent = '下载提示词';
  } else {
    stage.classList.remove('demo');
    stage.classList.add('playing');
    player.src = videoCurrent.url;
    player.style.display = 'block';
    $('#videoResultTag').textContent = '真实生成';
    $('#videoResultInfo').textContent = '任务 ' + (videoCurrent.jobId || '—') + ' · 可播放或下载';
    $('#videoDownload').textContent = '下载视频';
  }
}
async function generateVideo() {
  if (videoBusy) return;
  const form = readVideoForm();
  if (!form.prompt) return toast('请输入画面描述');
  videoBusy = true;
  const btn = $('#videoGenerate');
  btn.disabled = true;
  btn.textContent = '生成中…';
  setVideoProgress(5, '准备任务…');
  try {
    let result;
    if (config.videoSimulate) {
      const steps = [
        [18, '解析画面描述…'], [36, '构建分镜与运动轨迹…'], [58, '渲染关键帧…'],
        [78, '合成视频片段…'], [92, '编码输出…']
      ];
      for (const [percent, text] of steps) {
        setVideoProgress(percent, text);
        await new Promise((resolve) => setTimeout(resolve, 420));
      }
      result = { demo: true };
    } else {
      bridge.onVideoProgress((data) => setVideoProgress(data.percent, data.message));
      const response = await bridge.generateVideo({
        endpoint: config.videoEndpoint,
        apiKey: config.videoApiKey,
        prompt: form.prompt,
        style: form.style,
        ratio: form.ratio,
        duration: form.duration,
        resolution: form.resolution,
        imageBase64: videoImage ? videoImage.dataUrl.split(',')[1] : null
      });
      if (!response.url) throw new Error('接口未返回视频地址');
      result = { url: response.url, jobId: response.jobId, real: true };
    }
    setVideoProgress(100, '生成完成');
    videoCurrent = { ...form, ...result, created: Date.now() };
    videoJobs.push(videoCurrent);
    if (videoJobs.length > 30) videoJobs.shift();
    saveVideoJobs();
    renderVideoHistory();
    renderVideoResult();
    toast(config.videoSimulate ? '演示视频已生成' : '视频生成完成');
  } catch (error) {
    setVideoProgress(0, '生成失败');
    toast('生成失败：' + String(error.message || error));
  } finally {
    videoBusy = false;
    btn.disabled = false;
    btn.textContent = '▶ 生成视频';
  }
}
async function downloadVideoResult() {
  if (!videoCurrent) return toast('请先生成视频');
  if (videoCurrent.demo) {
    const content = '# galize harness 视频生成提示词\n\n' + videoCurrent.prompt + '\n\n风格：' + videoCurrent.style + '\n比例：' + videoCurrent.ratio + '\n时长：' + videoCurrent.duration + '\n清晰度：' + videoCurrent.resolution + '\n';
    const saved = await bridge.saveFile({ name: 'galize-video-prompt.md', content });
    toast(saved ? '提示词已保存' : '已取消保存');
    return;
  }
  try {
    const saved = await bridge.downloadVideo({ url: videoCurrent.url, name: 'galize-harness-video.mp4' });
    toast(saved ? '视频已下载' : '已取消下载');
  } catch (error) {
    toast('下载失败：' + String(error.message || error));
  }
}
function initVideo() {
  videoJobs = loadVideoJobs();
  renderVideoHistory();
  renderVideoResult();
  setVideoModeBadge();
  $$('#videoStyles button').forEach((b) => b.onclick = () => {
    $$('#videoStyles button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
  });
  $('#videoPickImage').onclick = async () => {
    try {
      const image = await bridge.openImage();
      if (!image) return;
      videoImage = image;
      $('#videoImageName').textContent = image.name;
      $('#videoClearImage').style.display = '';
      toast('已选择首帧图片：' + image.name);
    } catch (error) { toast('图片读取失败：' + error.message); }
  };
  $('#videoClearImage').onclick = () => {
    videoImage = null;
    $('#videoImageName').textContent = '未选择';
    $('#videoClearImage').style.display = 'none';
  };
  $('#videoGenerate').onclick = generateVideo;
  $('#videoDownload').onclick = downloadVideoResult;
  $('#videoReuse').onclick = () => {
    if (!videoCurrent) return toast('尚无历史结果');
    $('#videoPrompt').value = videoCurrent.prompt;
    $('#videoPrompt').focus();
    toast('已复用提示词');
  };
}

function setupThemeControls(previewTheme, readThemeForm, updateThemeOutputs) {
  const ids = ['cfgPrimary','cfgAccent','cfgBg1','cfgBg2','cfgBg3','cfgBlur','cfgGlass','cfgRadius'];
  $('#cfgTheme').onchange = (e) => { document.documentElement.dataset.theme = e.target.value; previewTheme(); };
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const fn = () => { if (el.type === 'color') $$('#themePresets button').forEach((b) => b.classList.remove('active')); previewTheme(); };
    el.addEventListener(el.type === 'range' || el.type === 'color' ? 'input' : 'change', fn);
  });
  $$('#themePresets button').forEach((b) => b.onclick = () => {
    $$('#themePresets button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const p = themePresets[b.dataset.preset];
    if (!p) return;
    $('#cfgPrimary').value = p.primary; $('#cfgAccent').value = p.accent;
    $('#cfgBg1').value = p.bg1; $('#cfgBg2').value = p.bg2; $('#cfgBg3').value = p.bg3;
    previewTheme();
  });
  $('#themeReset').onclick = () => {
    const d = defaultCustomTheme();
    $('#cfgPrimary').value = d.primary; $('#cfgAccent').value = d.accent;
    $('#cfgBg1').value = d.bg1; $('#cfgBg2').value = d.bg2; $('#cfgBg3').value = d.bg3;
    $('#cfgBlur').value = d.blur; $('#cfgGlass').value = d.glass; $('#cfgRadius').value = d.radius;
    $$('#themePresets button').forEach((x) => x.classList.toggle('active', x.dataset.preset === d.preset));
    updateThemeOutputs(); previewTheme(); toast('已恢复默认主题');
  };
}
function normalizeProfiles() {
  if (!Array.isArray(config.modelProfiles)) config.modelProfiles = [];
  if (!config.modelProfiles.length) {
    const id = 'p' + Date.now();
    config.modelProfiles = [{ id, name: '默认配置', platform: config.platform, endpoint: config.endpoint, apiKey: config.apiKey, model: config.model, simulate: config.simulate }];
    config.activeProfileId = id;
  }
}
function renderProfiles() {
  const box = $('#profileList');
  if (!box) return;
  box.innerHTML = '';
  config.modelProfiles.forEach((p) => {
    const el = document.createElement('div');
    el.className = 'profile-item' + (p.id === config.activeProfileId ? ' active' : '');
    el.innerHTML = '<div><b></b><small></small></div><div><button class="chip-btn">启用</button><button class="chip-btn">编辑</button><button class="chip-btn">删除</button></div>';
    el.querySelector('b').textContent = p.name;
    el.querySelector('small').textContent = p.model + ' · ' + p.platform;
    const [use, edit, del] = el.querySelectorAll('button');
    use.onclick = () => activateProfile(p.id);
    edit.onclick = () => openProfileModal(p);
    del.onclick = () => deleteProfile(p.id);
    box.appendChild(el);
  });
}
function renderModelMenu() {
  const menu = $('#modelMenu');
  if (!menu) return;
  menu.innerHTML = '';
  config.modelProfiles.forEach((p) => {
    const b = document.createElement('button');
    b.className = p.id === config.activeProfileId ? 'active' : '';
    b.textContent = p.name + ' · ' + p.model;
    b.onclick = () => { menu.classList.remove('open'); activateProfile(p.id); };
    menu.appendChild(b);
  });
}
function renderChatModelBar() {
  const btn = $('#chatModelBtn');
  const state = $('#chatModelState');
  const menu = $('#chatModelMenu');
  if (!btn || !menu) return;
  btn.textContent = '模型：' + config.model + ' ▾';
  if (state) state.textContent = config.simulate ? '模拟' : 'API';
  menu.innerHTML = '';
  config.modelProfiles.forEach((p) => {
    const b = document.createElement('button');
    b.className = p.id === config.activeProfileId ? 'active' : '';
    b.textContent = p.name + ' · ' + p.model;
    b.onclick = () => { menu.classList.remove('open'); activateProfile(p.id); };
    menu.appendChild(b);
  });
  const manage = document.createElement('button');
  manage.className = 'menu-manage';
  manage.textContent = '⚙ 管理模型配置';
  manage.onclick = () => { menu.classList.remove('open'); $('#settingsBtn').click(); };
  menu.appendChild(manage);
}
async function activateProfile(id) {
  const p = config.modelProfiles.find((x) => x.id === id);
  if (!p) return;
  Object.assign(config, { platform: p.platform, endpoint: p.endpoint, apiKey: p.apiKey, model: p.model, simulate: p.simulate, activeProfileId: id });
  await bridge.setConfig({ platform: config.platform, endpoint: config.endpoint, apiKey: config.apiKey, model: config.model, simulate: config.simulate, activeProfileId: id });
  updateModeBadge(); setVideoModeBadge();
  $('#modelChat').textContent = config.model + ' ▾';
  renderProfiles(); renderModelMenu(); renderChatModelBar();
  toast('已切换模型配置：' + p.name);
}
function populateProfilePlatforms() {
  const sel = $('#pmPlatform');
  if (!sel || sel.options.length) return;
  const names = { custom: '自定义', openai: 'OpenAI', deepseek: 'DeepSeek', moonshot: 'Moonshot', zhipu: '智谱 GLM', qwen: '通义千问', ollama: 'Ollama', qianfan: '百度千帆' };
  Object.keys(platformPresets).forEach((k) => {
    const o = document.createElement('option');
    o.value = k; o.textContent = names[k] || k;
    sel.appendChild(o);
  });
}
function openProfileModal(profile) {
  populateProfilePlatforms();
  profileEditingId = profile ? profile.id : null;
  $('#profileModalTitle').textContent = profile ? '编辑模型配置' : '新增模型配置';
  $('#pmName').value = profile ? profile.name : '';
  $('#pmPlatform').value = profile ? (profile.platform || 'custom') : 'custom';
  $('#pmEndpoint').value = profile ? profile.endpoint : '';
  $('#pmKey').value = profile ? profile.apiKey : '';
  $('#pmModel').value = profile ? profile.model : '';
  $('#pmSimulate').checked = profile ? !!profile.simulate : false;
  $('#profileModal').classList.add('open');
}
async function saveProfileFromModal() {
  const name = $('#pmName').value.trim();
  if (!name) return toast('请填写配置名称');
  const platform = $('#pmPlatform').value;
  const data = { name, platform, endpoint: $('#pmEndpoint').value.trim(), apiKey: $('#pmKey').value.trim(), model: $('#pmModel').value.trim(), simulate: $('#pmSimulate').checked };
  if (!data.model) data.model = (platformPresets[platform] || {}).model || defaultConfig.model;
  if (profileEditingId) {
    const p = config.modelProfiles.find((x) => x.id === profileEditingId);
    if (p) Object.assign(p, data);
  } else {
    data.id = 'p' + Date.now();
    config.modelProfiles.push(data);
    config.activeProfileId = data.id;
  }
  await bridge.setConfig({ modelProfiles: config.modelProfiles, activeProfileId: config.activeProfileId });
  $('#profileModal').classList.remove('open');
  renderProfiles(); renderModelMenu(); renderChatModelBar();
  toast(profileEditingId ? '配置已更新' : '模型配置已新增');
}
function bindProfileModal() {
  populateProfilePlatforms();
  $('#pmPlatform').onchange = (e) => {
    const p = platformPresets[e.target.value];
    if (!p) return;
    if (p.endpoint) $('#pmEndpoint').value = p.endpoint;
    if (p.model) $('#pmModel').value = p.model;
  };
  $('#closeProfileModal').onclick = () => $('#profileModal').classList.remove('open');
  $('#cancelProfile').onclick = () => $('#profileModal').classList.remove('open');
  $('#saveProfileModal').onclick = saveProfileFromModal;
  $('#addProfile').onclick = () => openProfileModal(null);
}
async function saveCurrentAsProfile() {
  const name = prompt('配置名称', config.model + ' 配置');
  if (!name || !name.trim()) return;
  const id = 'p' + Date.now();
  const p = { id, name: name.trim(), platform: $('#cfgPlatform').value, endpoint: $('#cfgEndpoint').value.trim(), apiKey: $('#cfgKey').value.trim(), model: $('#cfgModel').value.trim() || defaultConfig.model, simulate: $('#cfgSimulate').checked };
  config.modelProfiles.push(p);
  config.activeProfileId = id;
  await bridge.setConfig({ modelProfiles: config.modelProfiles, activeProfileId: id });
  renderProfiles(); renderModelMenu(); renderChatModelBar();
  toast('已保存模型配置：' + p.name);
}
async function deleteProfile(id) {
  if (config.modelProfiles.length <= 1) return toast('至少保留一套配置');
  config.modelProfiles = config.modelProfiles.filter((p) => p.id !== id);
  if (config.activeProfileId === id) config.activeProfileId = config.modelProfiles[0].id;
  await bridge.setConfig({ modelProfiles: config.modelProfiles, activeProfileId: config.activeProfileId });
  renderProfiles(); renderModelMenu(); renderChatModelBar();
  toast('已删除配置');
}
function localLog(text) {
  const box = $('#localLog');
  if (!box) return;
  box.textContent += (box.textContent ? '\n' : '') + text;
  box.scrollTop = box.scrollHeight;
}
function hwIconSvg(key, color) {
  const id = 'hg-' + key;
  const wrap = (inner) => '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + color + '" stop-opacity=".95"/><stop offset="1" stop-color="#0f172a" stop-opacity=".85"/></linearGradient></defs><g filter="drop-shadow(0 6px 8px rgba(0,0,0,.35))" fill="url(#' + id + ')" stroke="rgba(255,255,255,.45)" stroke-width="1.2">' + inner + '</g></svg>';
  const shapes = {
    cpu: '<rect x="14" y="14" width="36" height="36" rx="5"/><rect x="22" y="22" width="20" height="20" rx="3" fill="rgba(255,255,255,.18)"/><path d="M20 8v6M30 8v6M40 8v6M20 50v6M30 50v6M40 50v6M8 20h6M8 30h6M8 40h6M50 20h6M50 30h6M50 40h6" stroke-width="3" stroke-linecap="round"/>',
    mem: '<rect x="6" y="20" width="52" height="24" rx="3"/><path d="M12 44v6M20 44v6M28 44v6M36 44v6M44 44v6M52 44v6" stroke-width="3" stroke-linecap="round"/><rect x="12" y="25" width="9" height="9" rx="1.5" fill="rgba(255,255,255,.2)"/><rect x="27" y="25" width="9" height="9" rx="1.5" fill="rgba(255,255,255,.2)"/><rect x="42" y="25" width="9" height="9" rx="1.5" fill="rgba(255,255,255,.2)"/>'
  };
  shapes.disk = '<rect x="8" y="14" width="48" height="36" rx="5"/><circle cx="32" cy="32" r="12" fill="rgba(255,255,255,.16)"/><circle cx="32" cy="32" r="4" fill="#e2e8f0" stroke="none"/><path d="M44 18h6M44 24h6" stroke-width="2.5" stroke-linecap="round"/>';
  shapes.gpu = '<rect x="6" y="18" width="52" height="28" rx="4"/><circle cx="22" cy="32" r="8" fill="rgba(255,255,255,.16)"/><circle cx="42" cy="32" r="8" fill="rgba(255,255,255,.16)"/><path d="M14 46v6M24 46v6M36 46v6M48 46v6" stroke-width="3" stroke-linecap="round"/><rect x="54" y="24" width="5" height="12" rx="1"/>';
  shapes.network = '<circle cx="32" cy="32" r="18" fill="rgba(255,255,255,.1)"/><ellipse cx="32" cy="32" rx="8" ry="18" fill="none" stroke-width="2"/><path d="M14 32h36M18 21h28M18 43h28" stroke-width="2"/><circle cx="32" cy="14" r="3" fill="#fff" stroke="none"/><circle cx="32" cy="50" r="3" fill="#fff" stroke="none"/>';
  shapes.ollama = '<path d="M14 46c0-10 4-18 10-22 3-2 5-6 5-10 0 4 2 8 6 9 7 2 12 8 13 15 1 5 0 9-2 12H18c-2-1-4-2-4-4z"/><path d="M26 22c-2-4-2-9 0-12 2 3 4 7 4 11M38 23c2-4 5-6 8-6-2 4-4 7-7 9" fill="rgba(255,255,255,.25)"/><circle cx="27" cy="35" r="2" fill="#fff" stroke="none"/><circle cx="38" cy="35" r="2" fill="#fff" stroke="none"/>';
  return wrap(shapes[key] || shapes.cpu);
}
function renderHardwareIcons(result) {
  const box = $('#hardwareIcons');
  if (!box) return;
  box.innerHTML = '';
  const meta = result.meta || {};
  const defs = [
    { key: 'cpu', label: 'CPU', color: '#22c55e', text: (meta.cores || 0) + ' 核' },
    { key: 'mem', label: '内存', color: '#38bdf8', text: (meta.memGB || 0) + ' GB' },
    { key: 'disk', label: '磁盘', color: '#8b5cf6', text: (meta.freeGB || 0) + ' GB' },
    { key: 'gpu', label: 'GPU', color: '#f59e0b', text: meta.gpu ? '可用' : '未检测' },
    { key: 'network', label: '网络', color: '#ec4899', text: '连通' },
    { key: 'ollama', label: 'Ollama', color: '#14b8a6', text: result.ollama ? '已装' : '未装' }
  ];
  defs.forEach((d, i) => {
    const el = document.createElement('div');
    el.className = 'hw';
    el.innerHTML = '<div class="hw-svg">' + hwIconSvg(d.key, d.color) + '</div><b></b><span></span>';
    el.querySelector('.hw-svg').style.animationDelay = (i * 0.25) + 's';
    el.querySelector('b').textContent = d.label;
    el.querySelector('span').textContent = d.text;
    box.appendChild(el);
  });
}
function recommendIconSvg(kind, color) {
  const p = {
    light: '<path d="M32 10c8 8 12 16 12 24a12 12 0 0 1-24 0c0-8 4-16 12-24z"/><path d="M32 20v26" stroke="#fff" stroke-width="2"/>',
    balance: '<path d="M32 10v44M16 22h32M16 22l-8 16h16zM48 22l-8 16h16z" fill="none" stroke="currentColor" stroke-width="3"/>',
    pro: '<path d="M36 6 16 34h14l-4 24 22-30H34z"/>',
    vision: '<path d="M6 32s10-16 26-16 26 16 26 16-10 16-26 16S6 32 6 32z" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="32" cy="32" r="7"/>',
    embed: '<path d="M32 8 54 20v24L32 56 10 44V20z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M10 20l22 12 22-12M32 32v24" fill="none" stroke="currentColor" stroke-width="2"/>',
    reason: '<path d="M20 42c-6-6-6-18 2-24 6-4 12-2 14 4 2-8 10-10 16-6 8 6 8 18 2 24-4 4-10 6-16 6-8 0-14-2-18-4z" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="26" cy="30" r="2.5"/><circle cx="40" cy="30" r="2.5"/>'
  }[kind] || '';
  return '<svg viewBox="0 0 64 64" width="22" height="22" fill="' + color + '" color="' + color + '">' + p + '</svg>';
}
function renderRecommendModels(result) {
  const box = $('#recommendList');
  if (!box) return;
  box.innerHTML = '';
  const score = Number(result && result.score) || 0;
  const sets = score >= 85000 ? [
    { name: 'qwen2.5:14b', kind: 'pro', color: '#f59e0b', tag: '高性能', desc: '适合本机高配环境，中文与代码能力均衡' },
    { name: 'llava:7b', kind: 'vision', color: '#ec4899', tag: '多模态', desc: '支持图片理解，可配合本地视觉任务' },
    { name: 'deepseek-r1:14b', kind: 'reason', color: '#8b5cf6', tag: '推理', desc: '适合复杂分析与长链推理任务' }
  ] : score >= 65000 ? [
    { name: 'qwen2.5:7b', kind: 'balance', color: '#22c55e', tag: '均衡', desc: '推荐主力模型，速度与使用体验平衡' },
    { name: 'llama3.2:3b', kind: 'light', color: '#38bdf8', tag: '轻量', desc: '低占用，响应快，适合日常问答' },
    { name: 'llava:7b', kind: 'vision', color: '#ec4899', tag: '多模态', desc: '需要图片理解时部署' }
  ] : [
    { name: 'qwen2.5:3b', kind: 'light', color: '#38bdf8', tag: '轻量', desc: '低配置首选，内存占用小' },
    { name: 'tinyllama', kind: 'embed', color: '#14b8a6', tag: '极轻', desc: '入门体验与基础对话' },
    { name: 'phi3:mini', kind: 'reason', color: '#8b5cf6', tag: '小钢炮', desc: '轻量但具备较好推理能力' }
  ];
  sets.forEach((m, i) => {
    const el = document.createElement('div');
    el.className = 'recommend-item';
    el.style.animationDelay = (i * 80) + 'ms';
    el.innerHTML = '<div class="recommend-icon"></div><div style="flex:1"><b></b><p></p><span class="tag"></span><button>使用</button></div>';
    el.querySelector('.recommend-icon').style.background = 'linear-gradient(135deg,' + m.color + ',rgba(15,23,42,.75))';
    el.querySelector('.recommend-icon').innerHTML = recommendIconSvg(m.kind, '#ffffff');
    el.querySelector('b').textContent = m.name;
    el.querySelector('p').textContent = m.desc;
    el.querySelector('.tag').textContent = m.tag;
    el.querySelector('button').onclick = () => {
      $('#localName').value = m.name;
      $('#localEngine').value = 'ollama';
      $('#localEngine').dispatchEvent(new Event('change'));
      $('#localName').focus();
      toast('已填入建议模型：' + m.name);
    };
    box.appendChild(el);
  });
}
function renderLocalScore(result) {
  const score = Number(result.score) || 0;
  const num = $('#localScore');
  const bar = $('#scoreBar');
  const grade = $('#localGrade');
  if (grade) grade.textContent = result.grade || '未检测';
  if (bar) bar.style.width = (score / 1000) + '%';
  if (!num) return;
  const start = performance.now();
  const duration = 900;
  const tick = (now) => {
    const p = Math.min(1, (now - start) / duration);
    num.textContent = Math.round(score * (1 - Math.pow(1 - p, 3))).toLocaleString();
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  renderHardwareIcons(result);
  const list = $('#localCheckList');
  if (list && result.parts) {
    const detail = document.createElement('div');
    detail.className = 'score-detail';
    detail.textContent = result.parts.map((p) => p.label + ' ' + p.value + '/' + p.max).join(' · ');
    list.appendChild(detail);
  }
}
function renderLocalCheck(result) {
  const box = $('#localCheckList');
  if (!box) return;
  box.innerHTML = '';
  result.items.forEach((i) => {
    const el = document.createElement('div');
    el.className = 'check-item ' + i.status;
    el.innerHTML = '<div><b></b><small></small></div><span class="st"></span>';
    el.querySelector('b').textContent = i.label;
    el.querySelector('small').textContent = i.value + (i.note ? ' · ' + i.note : '');
    el.querySelector('.st').textContent = ({ ok: '通过', warn: '提示', fail: '失败' })[i.status] || i.status;
    box.appendChild(el);
  });
  localPassed = result.passed;
  $('#localDeployBtn').disabled = !result.passed;
  const badge = $('#localPassBadge');
  badge.textContent = result.passed ? '检测通过' : '检测未通过';
  badge.style.color = result.passed ? 'var(--green)' : '#ef4444';
  if (result.dir) { localDir = result.dir; $('#localDirName').textContent = result.dir; }
  renderLocalScore(result);
  renderRecommendModels(result);
}
function renderLocalModels() {
  const box = $('#localModelList');
  if (!box) return;
  box.innerHTML = '';
  if (!config.localModels.length) { box.innerHTML = '<div class="empty">尚未部署本地模型</div>'; return; }
  config.localModels.forEach((m) => {
    const el = document.createElement('div');
    el.className = 'local-model-item';
    el.innerHTML = '<div><b></b><small></small></div><button class="chip-btn">卸载</button>';
    el.querySelector('b').textContent = m.name;
    el.querySelector('small').textContent = m.engine + ' · ' + m.installDir + ' · ' + (m.size ? (m.size / 1048576).toFixed(1) + ' MB' : 'Ollama 托管');
    el.querySelector('button').onclick = () => uninstallLocal(m);
    box.appendChild(el);
  });
}
async function runLocalCheck() {
  localLog('开始环境检测…');
  try {
    const result = await bridge.localCheck({ installDir: localDir || config.localInstallDir || undefined });
    renderLocalCheck(result);
    localLog(result.passed ? '检测通过，可以部署' : '存在失败项，请修复后重试');
  } catch (e) { localLog('检测失败：' + e.message); toast('检测失败：' + e.message); }
}
async function deployLocal() {
  if (!localPassed || localBusy) return;
  const name = $('#localName').value.trim();
  const engine = $('#localEngine').value;
  if (!name) return toast('请填写模型名称');
  localBusy = true;
  $('#localDeployBtn').disabled = true;
  $('#localDeployBtn').textContent = '部署中…';
  bridge.onLocalProgress((d) => localLog(d.text));
  try {
    const model = await bridge.deployLocal({ name, engine, installDir: localDir || config.localInstallDir || undefined, sourcePath: localFilePath || undefined, sourceUrl: $('#localUrl').value.trim() || undefined });
    config.localModels.push(model);
    await bridge.setConfig({ localModels: config.localModels, localInstallDir: localDir || config.localInstallDir });
    renderLocalModels();
    localLog('部署完成：' + model.name);
    toast('本地模型部署完成');
  } catch (e) { localLog('部署失败：' + e.message); toast('部署失败：' + e.message); }
  finally {
    localBusy = false;
    $('#localDeployBtn').disabled = !localPassed;
    $('#localDeployBtn').textContent = '部署模型';
  }
}
async function uninstallLocal(model) {
  if (!confirm('确定卸载本地模型「' + model.name + '」吗？')) return;
  try {
    await bridge.uninstallLocal(model);
    config.localModels = config.localModels.filter((m) => m.id !== model.id);
    await bridge.setConfig({ localModels: config.localModels });
    renderLocalModels();
    localLog('已卸载：' + model.name);
    toast('已卸载本地模型');
  } catch (e) { toast('卸载失败：' + e.message); }
}
function depLog(text) {
  const box = $('#localDepLog');
  if (!box) return;
  box.textContent += (box.textContent ? '\n' : '') + text;
  box.scrollTop = box.scrollHeight;
}
async function installLocalDeps() {
  const system = $$('.dep-system:checked').map((e) => e.value);
  const pip = $$('.dep-pip:checked').map((e) => e.value);
  if (!system.length && !pip.length) return toast('请至少选择一项依赖');
  const btn = $('#localInstallDeps');
  btn.disabled = true;
  btn.textContent = '安装中…';
  depLog('开始安装依赖…');
  bridge.onLocalProgress((d) => depLog(d.text));
  try {
    const results = await bridge.installDeps({
      system, pip,
      pipIndex: $('#pipSource').value === 'custom' ? $('#pipCustom').value.trim() : $('#pipSource').value,
      wingetSource: $('#wingetSource').value
    });
    results.forEach((r) => depLog(r));
    depLog('安装流程结束，可重新运行环境检测');
    toast('依赖安装完成');
    runLocalCheck();
  } catch (e) { depLog('安装失败：' + e.message); toast('安装失败：' + e.message); }
  finally { btn.disabled = false; btn.textContent = '一键安装依赖'; }
}
function initLocal() {
  localDir = config.localInstallDir || '';
  if (localDir) $('#localDirName').textContent = localDir;
  renderLocalModels();
  renderRecommendModels({ score: 0 });
  $('#localCheckBtn').onclick = runLocalCheck;
  $('#localDeployBtn').onclick = deployLocal;
  $('#localEngine').onchange = (e) => {
    $('#localFileField').style.display = e.target.value === 'file' ? '' : 'none';
    $('#localUrlField').style.display = e.target.value === 'url' ? '' : 'none';
  };
  $('#localPickDir').onclick = async () => {
    const dir = await bridge.chooseDir();
    if (!dir) return;
    localDir = dir;
    $('#localDirName').textContent = dir;
    localLog('安装位置：' + dir);
  };
  $('#localPickFile').onclick = async () => {
    const file = await bridge.chooseModelFile();
    if (!file) return;
    localFilePath = file;
    $('#localFileName').textContent = file.split(/[\\/]/).pop();
  };
  const sourceSelect = $('#pipSource');
  if (sourceSelect) {
    const saved = config.pipIndex || 'https://pypi.org/simple';
    const known = [...sourceSelect.options].some((o) => o.value === saved);
    sourceSelect.value = known ? saved : 'custom';
    if (!known) $('#pipCustom').value = saved;
    $('#pipCustomField').style.display = sourceSelect.value === 'custom' ? '' : 'none';
    sourceSelect.onchange = () => {
      $('#pipCustomField').style.display = sourceSelect.value === 'custom' ? '' : 'none';
      const idx = sourceSelect.value === 'custom' ? $('#pipCustom').value.trim() : sourceSelect.value;
      bridge.setConfig({ pipIndex: idx });
      config.pipIndex = idx;
    };
    $('#pipCustom').onchange = () => { config.pipIndex = $('#pipCustom').value.trim(); bridge.setConfig({ pipIndex: config.pipIndex }); };
  }
  const wgSource = $('#wingetSource');
  if (wgSource) {
    wgSource.value = config.wingetSource || 'winget';
    wgSource.onchange = () => { config.wingetSource = wgSource.value; bridge.setConfig({ wingetSource: config.wingetSource }); };
  }
  $('#localInstallDeps').onclick = installLocalDeps;
}
function initSettings() {
  const modal = $('#settingsModal');
  const themeInputs = ['cfgPrimary', 'cfgAccent', 'cfgBg1', 'cfgBg2', 'cfgBg3', 'cfgBlur', 'cfgGlass', 'cfgRadius'];
  const readThemeForm = () => ({
    preset: ($('#themePresets .active') && $('#themePresets .active').dataset.preset) || 'custom',
    primary: $('#cfgPrimary').value,
    accent: $('#cfgAccent').value,
    bg1: $('#cfgBg1').value,
    bg2: $('#cfgBg2').value,
    bg3: $('#cfgBg3').value,
    blur: Number($('#cfgBlur').value),
    glass: Number($('#cfgGlass').value),
    radius: Number($('#cfgRadius').value)
  });
  const updateThemeOutputs = () => {
    $('#blurOut').textContent = $('#cfgBlur').value + 'px';
    $('#glassOut').textContent = $('#cfgGlass').value + '%';
    $('#radiusOut').textContent = $('#cfgRadius').value + 'px';
  };
  const previewTheme = () => { updateThemeOutputs(); applyCustomTheme(readThemeForm()); };
  const populateThemeForm = () => {
    const t = { ...defaultCustomTheme(), ...(config.customTheme || {}) };
    $('#cfgPrimary').value = t.primary;
    $('#cfgAccent').value = t.accent;
    $('#cfgBg1').value = t.bg1;
    $('#cfgBg2').value = t.bg2;
    $('#cfgBg3').value = t.bg3;
    $('#cfgBlur').value = t.blur;
    $('#cfgGlass').value = t.glass;
    $('#cfgRadius').value = t.radius;
    $$('#themePresets button').forEach((b) => b.classList.toggle('active', b.dataset.preset === t.preset));
    updateThemeOutputs();
  };
  const open = () => {
    $('#cfgPlatform').value = config.platform || 'custom';
    $('#cfgEndpoint').value = config.endpoint;
    $('#cfgKey').value = config.apiKey;
    $('#cfgModel').value = config.model;
    $('#cfgSimulate').checked = config.simulate;
    $('#cfgTemp').value = Math.round(config.temperature * 10);
    $('#tempOut').textContent = Number(config.temperature).toFixed(1);
    $('#cfgMax').value = String(config.maxTokens);
    $('#cfgRounds').value = config.contextRounds;
    $('#roundsOut').textContent = config.contextRounds;
    $('#cfgTheme').value = config.theme;
    $('#cfgTelemetry').checked = config.telemetry;
    $('#cfgAutoStart').checked = config.autoStart;
    $('#cfgTray').checked = config.tray;
    $('#cfgVideoSimulate').checked = config.videoSimulate;
    $('#cfgVideoEndpoint').value = config.videoEndpoint || '';
    $('#cfgVideoKey').value = config.videoApiKey || '';
    populateThemeForm();
    renderProfiles();
    modal.classList.add('open');
  };
  const close = () => { applyTheme(); modal.classList.remove('open'); };
  function bindThemeControls() { setupThemeControls(previewTheme, readThemeForm, updateThemeOutputs); }
  $('#settingsBtn').onclick = open;
  $('#saveProfile').onclick = saveCurrentAsProfile;
  $('#closeSettings').onclick = close;
  $('#cancelSettings').onclick = close;
  $('#cfgPlatform').onchange = (e) => {
    const preset = platformPresets[e.target.value];
    if (!preset) return;
    $('#cfgEndpoint').value = preset.endpoint;
    $('#cfgModel').value = preset.model;
    toast('已载入平台预设：' + e.target.options[e.target.selectedIndex].text);
  };
  $('#fetchModels').onclick = async () => {
    const endpoint = $('#cfgEndpoint').value.trim();
    const apiKey = $('#cfgKey').value.trim();
    const tip = $('#modelTip');
    if (!endpoint || !apiKey) { tip.textContent = '请先填写 API 地址与 Key'; return; }
    tip.textContent = '正在获取当前账号可用模型…';
    try {
      const models = await bridge.listModels({ endpoint, apiKey });
      const datalist = $('#modelOptions');
      datalist.innerHTML = models.map((m) => `<option value="${m}"></option>`).join('');
      tip.textContent = '已获取 ' + models.length + ' 个模型，可从下拉框选择';
      if (models.length && !models.includes($('#cfgModel').value.trim())) {
        const pick = models.find((m) => /deepseek|ernie/.test(m)) || models[0];
        $('#cfgModel').value = pick;
        toast('已自动选择可用模型：' + pick);
      }
    } catch (error) {
      tip.textContent = '获取失败：' + String(error.message || error);
      toast('获取模型列表失败');
    }
  };
  $('#testApi').onclick = () => {
    const status = $('#testStatus');
    const endpoint = $('#cfgEndpoint').value.trim();
    const apiKey = $('#cfgKey').value.trim();
    const model = $('#cfgModel').value.trim();
    if (!endpoint || !apiKey) { status.textContent = '请先填写 API 地址与 Key'; status.style.color = '#ef4444'; return; }
    if (endpoint.includes('qianfan.baidubce.com') && !apiKey.startsWith('bce-v3/')) {
      status.textContent = '千帆 V2 Key 必须以 bce-v3/ 开头';
      status.style.color = '#ef4444';
      toast('千帆 V2 需要 bce-v3/... 格式的 API Key');
      return;
    }
    status.textContent = '正在测试…'; status.style.color = 'var(--muted)';
    let received = '';
    bridge.onChunk((d) => { received += d; });
    bridge.onDone(() => {
      const ok = received.trim().length > 0;
      status.textContent = ok ? '连接成功，模型已响应' : '连接成功但无内容返回';
      status.style.color = ok ? 'var(--green)' : '#f59e0b';
      toast(ok ? 'API 连接成功' : 'API 无内容返回');
    });
    bridge.onError((e) => {
      status.textContent = '连接失败：' + String(e).slice(0, 60);
      status.style.color = '#ef4444';
      toast('API 连接失败：' + e);
    });
    bridge.chat({ endpoint, apiKey, model, messages: [{ role: 'user', content: '请只回复 OK' }] });
  };
  $('#cfgTemp').oninput = (e) => $('#tempOut').textContent = (e.target.value / 10).toFixed(1);
  $('#cfgRounds').oninput = (e) => $('#roundsOut').textContent = e.target.value;
  bindThemeControls();
  $('#saveSettings').onclick = async () => {
    const endpoint = $('#cfgEndpoint').value.trim();
    const apiKey = $('#cfgKey').value.trim();
    let simulate = $('#cfgSimulate').checked;
    if (!simulate && (!endpoint || !apiKey)) {
      toast('请填写 API 地址与 Key，或勾选模拟响应');
      return;
    }
    if (simulate && endpoint && apiKey) {
      if (confirm('已填写 API 信息，是否关闭模拟模式并使用真实 API？')) simulate = false;
    }
    if (!simulate && endpoint.includes('qianfan.baidubce.com') && apiKey && !apiKey.startsWith('bce-v3/')) {
      toast('千帆 V2 需要 bce-v3/... 格式的 API Key');
      return;
    }
    const videoSimulate = $('#cfgVideoSimulate').checked;
    const videoEndpoint = $('#cfgVideoEndpoint').value.trim();
    if (!videoSimulate && !videoEndpoint) { toast('请填写视频 API 地址或勾选演示模式'); return; }
    config = await bridge.setConfig({
      platform: $('#cfgPlatform').value,
      endpoint,
      apiKey,
      model: $('#cfgModel').value.trim() || defaultConfig.model,
      simulate,
      temperature: Number($('#cfgTemp').value) / 10,
      maxTokens: Number($('#cfgMax').value),
      contextRounds: Number($('#cfgRounds').value),
      theme: $('#cfgTheme').value,
      telemetry: $('#cfgTelemetry').checked,
      autoStart: $('#cfgAutoStart').checked,
      tray: $('#cfgTray').checked,
      videoSimulate,
      videoEndpoint,
      videoApiKey: $('#cfgVideoKey').value.trim(),
      customTheme: readThemeForm(),
      modelProfiles: config.modelProfiles,
      activeProfileId: config.activeProfileId
    });
    applyTheme();
    updateModeBadge();
    setVideoModeBadge();
    $('#modelChat').textContent = config.model + ' ▾';
    close();
    toast(config.simulate ? '已保存：使用模拟响应' : '已保存：使用真实 API');
  };
  $('#clearData').onclick = () => {
    if (!confirm('确定清除全部本地会话、模板与代码片段吗？')) return;
    ['gh_tasks_v2', 'gh_templates_v2', 'gh_snippets_v2', 'gh_videos_v1'].forEach((k) => localStorage.removeItem(k));
    videoJobs = []; videoCurrent = null; renderVideoHistory(); renderVideoResult();
    tasks = defaultTasks(); templates = []; snippets = defaultSnippets(); versions = [];
    activeId = tasks[0].id; attachedFiles = [];
    saveTasks(); saveTemplates(); saveSnippets();
    renderTasks(); renderMessages(); renderChips(); renderTemplates(); renderSnippets(); renderVersions();
    close(); toast('本地数据已清除');
  };
}

async function init() {
  const loaded = await bridge.getConfig();
  if (loaded) config = { ...defaultConfig, ...loaded };
  config.customTheme = { ...defaultCustomTheme(), ...(config.customTheme || {}) };
  normalizeProfiles();
  if (!Array.isArray(config.localModels)) config.localModels = [];
  applyTheme();
  setMode('chat');
  updateModeBadge();
  $('#modelChat').textContent = config.model + ' ▾';
  $('#versionText').textContent = 'galize harness v' + (await bridge.version());
  tasks = loadTasks();
  templates = loadJSON('gh_templates_v2', []);
  snippets = loadJSON('gh_snippets_v2', defaultSnippets());
  const savedCode = loadJSON('gh_code_files_v1', null);
  if (savedCode) Object.assign(codeFiles, savedCode);
  activeId = tasks[0].id;
  renderTasks(); renderMessages(); renderChips(); renderTemplates(); renderSnippets(); renderVersions();
  initSplash(); initSettings(); initTaskMenu(); initAbout(); initMonaco(); initVideo(); initLocal();
  $('#vmBtn').onclick = openVM;
  renderModelMenu(); renderProfiles(); renderChatModelBar(); bindProfileModal();
  $('#modelChat').onclick = (e) => { e.stopPropagation(); renderModelMenu(); $('#modelMenu').classList.toggle('open'); };
  $('#chatModelBtn').onclick = (e) => { e.stopPropagation(); renderChatModelBar(); $('#chatModelMenu').classList.toggle('open'); };
  $('#chatManageModels').onclick = () => $('#settingsBtn').click();

  $$('[data-mode-btn]').forEach((b) => b.onclick = () => setMode(b.dataset.modeBtn));
  $('#minBtn').onclick = () => bridge.minimize();
  $('#maxBtn').onclick = () => bridge.maximize();
  $('#closeBtn').onclick = () => bridge.close();

  $('#newTask').onclick = () => {
    const now = new Date().toTimeString().slice(0, 5);
    const task = { id: 't' + Date.now(), title: '新对话', time: now, pinned: false, archived: false, messages: [] };
    tasks.unshift(task); saveTasks();
    activeId = task.id; attachedFiles = [];
    renderTasks(); renderMessages(); renderChips();
    $('#chatInput').focus();
  };
  $('#taskSearch').oninput = (e) => renderTasks(e.target.value);
  $('#modelChat').onclick = () => toast('当前模型：' + config.model + '（可在设置中修改）');
  $('#chatSend').onclick = sendChat;
  $('#chatInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
  });
  $('#chatInput').addEventListener('input', (e) => {
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 130) + 'px';
  });
  $('#attachBtn').onclick = async () => {
    try {
      const file = await bridge.openFile();
      if (!file) return;
      attachedFiles.push(file); renderChips(); toast('已引用：' + file.name);
    } catch (error) { toast('文件读取失败：' + error.message); }
  };

  $$('.template-card').forEach((card) => card.onclick = () => {
    $$('.template-card').forEach((c) => c.classList.remove('active'));
    card.classList.add('active');
    $('#cTopic').placeholder = '例如：' + card.dataset.tpl + '主题';
  });
  $('#generateBtn').onclick = () => {
    if (busy) return;
    const tpl = $('.template-card.active').dataset.tpl;
    const topic = $('#cTopic').value.trim() || '你的主题';
    const prompt = `请用「${tpl}」模板创作，主题：${topic}，受众：${$('#cAudience').value}，语气：${$('#cTone').value}，字数：${$('#cLength').value}`;
    const editor = $('#createEditor');
    const reply = fakeReply(prompt) + '\n\n（示例正文，可在设置中接入真实 API 获取模型生成内容。）';
    streamTo(editor, reply, (text) => {
      versions.push(text);
      if (versions.length > 6) versions.shift();
      renderVersions();
      $('#createStatus').textContent = '已生成 · 约 ' + Math.round(text.length / 2) + ' 字 · V' + versions.length;
    }, [{ role: 'user', content: prompt }]);
  };
  $('#copyCreate').onclick = () => copyText($('#createEditor').innerText);
  $('#saveTemplate').onclick = () => {
    const name = prompt('模板名称', $('.template-card.active').dataset.tpl + '模板');
    if (!name || !name.trim()) return;
    templates.push({
      id: 'tp' + Date.now(), name: name.trim(),
      tpl: $('.template-card.active').dataset.tpl,
      topic: $('#cTopic').value, audience: $('#cAudience').value,
      tone: $('#cTone').value, length: $('#cLength').value
    });
    saveTemplates(); renderTemplates(); toast('已保存到模板库');
  };
  $('#compareBtn').onclick = () => {
    compareMode = !compareMode;
    $('#createEditor').classList.toggle('compare', compareMode);
    $('#compareBtn').classList.toggle('active', compareMode);
    toast(compareMode ? '多版本对比模式已开启，点击版本号切换' : '已退出对比模式');
  };
  $('#polishBtn').onclick = () => {
    setMode('chat');
    $('#chatInput').value = '帮我润色刚才创作的内容：' + $('#createEditor').innerText.slice(0, 80);
    $('#chatInput').focus();
  };

  $$('.code-tab').forEach((tab) => tab.onclick = () => {
    currentFile = tab.dataset.file;
    $$('.code-tab').forEach((t) => t.classList.toggle('active', t === tab));
    if (monacoReady && models[currentFile]) editor.setModel(models[currentFile]);
    $('.ai-head span').textContent = '上下文：' + currentFile;
    $('#codeStat').textContent = '就绪 · ' + currentFile;
    toast('已切换：' + currentFile);
  });
  $('#toggleFiles').onclick = () => $('#fileTree').classList.toggle('open');
  $$('#fileTree button[data-file]').forEach((b) => b.onclick = () => {
    const tab = $(`.code-tab[data-file="${b.dataset.file}"]`);
    if (tab) tab.click();
    $('#fileTree').classList.remove('open');
  });
  $('#clearOut').onclick = () => {
    const out = $('#codeOutput');
    out.textContent = '';
    out.classList.remove('show', 'error');
    $('#codeStat').textContent = '就绪 · ' + currentFile;
  };
  $('#saveCode').onclick = () => {
    if (!monacoReady) return toast('编辑器尚未就绪');
    codeFiles[currentFile] = editor.getValue();
    saveJSON('gh_code_files_v1', codeFiles);
    toast('已保存 ' + currentFile);
  };
  const setRunState = (isRunning) => {
    runningPython = isRunning;
    $('#runBtn').classList.toggle('running', isRunning);
    $('#runBtn').textContent = isRunning ? '运行中…' : '▶run';
    $('#runPrimary').style.display = isRunning ? 'none' : '';
    $('#stopRun').style.display = isRunning ? '' : 'none';
  };
  async function runCode() {
    if (runningPython) return;
    if (!monacoReady) return toast('编辑器尚未就绪');
    codeFiles[currentFile] = editor.getValue();
    setRunState(true);
    $('#codeStat').textContent = '运行中 · ' + currentFile;
    const out = $('#codeOutput');
    out.classList.add('show'); out.classList.remove('error');
    out.textContent = '正在执行…';
    const start = Date.now();
    try {
      const result = await bridge.runPython(codeFiles[currentFile]);
      const elapsed = ((Date.now() - start) / 1000).toFixed(2);
      out.textContent = (result.stdout || '') + (result.stderr ? '\n[stderr]\n' + result.stderr : '');
      if (result.stderr || result.code !== 0) out.classList.add('error');
      $('#codeStat').textContent = (result.code === 0 ? '完成' : '失败') + ' · 用时 ' + elapsed + 's · 退出码 ' + result.code;
      toast(result.code === 0 ? '运行完成' : '运行出错');
    } catch (error) {
      out.textContent = String(error.message || error);
      out.classList.add('error');
      $('#codeStat').textContent = '运行失败';
    } finally {
      setRunState(false);
    }
  }
  $('#runBtn').onclick = runCode;
  $('#runPrimary').onclick = runCode;
  $('#stopRun').onclick = async () => {
    await bridge.stopPython();
    setRunState(false);
    $('#codeOutput').textContent += '\n[已手动停止]';
    $('#codeStat').textContent = '已停止 · ' + currentFile;
    toast('已停止运行');
  };
  $('#copyCode').onclick = () => copyText(monacoReady ? editor.getValue() : codeFiles[currentFile]);

  $('#workSend').onclick = () => {
    if (busy) return;
    const input = $('#workInput');
    const text = input.value.trim();
    if (!text) return toast('请输入内容');
    const user = document.createElement('div');
    user.className = 'ai-msg user'; user.textContent = text;
    $('#aiBody').appendChild(user);
    input.value = '';
    const ai = document.createElement('div');
    ai.className = 'ai-msg'; ai.textContent = '';
    $('#aiBody').appendChild(ai);
    $('#aiBody').scrollTop = $('#aiBody').scrollHeight;
    $('#workSend').classList.add('busy');
    streamTo(ai, fakeReply(text), (answer) => {
      const code = extractCode(answer);
      if (code) {
        if ($('#autoApply').checked) {
          applyCodeToEditor(code);
        } else {
          const applyBtn = document.createElement('button');
          applyBtn.className = 'chip-btn';
          applyBtn.style.marginTop = '8px';
          applyBtn.textContent = '⤴ 应用到编辑器';
          applyBtn.onclick = () => applyCodeToEditor(code);
          ai.appendChild(applyBtn);
        }
      }
      $('#aiBody').scrollTop = $('#aiBody').scrollHeight;
      $('#workSend').classList.remove('busy');
    }, [
      { role: 'system', content: '你在 Windows 桌面客户端的工作模式中，可以读取当前代码文件 ' + currentFile + ' 并辅助开发。' },
      { role: 'user', content: text }
    ]);
  };
  $('#workInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#workSend').onclick(); }
  });
  $('#aiRewrite').onclick = () => {
    $('#autoApply').checked = true;
    $('#workInput').value = '请重写当前文件 ' + currentFile + '，保持功能不变，优化可读性与性能，只输出完整代码';
    $('#workSend').click();
  };
  $('#saveSnippet').onclick = () => {
    const last = [...$('#aiBody').querySelectorAll('.ai-msg')].pop();
    const name = prompt('片段名称', '工作模式生成片段');
    if (!name || !name.trim()) return;
    snippets.unshift({
      id: 's' + Date.now(), name: name.trim(),
      language: currentFile.endsWith('.py') ? 'Python' : 'Text',
      code: last ? last.textContent : (monacoReady ? editor.getValue() : codeFiles[currentFile])
    });
    saveSnippets(); renderSnippets(); toast('已保存到代码片段库');
  };

  $('#snippetSearch').oninput = (e) => renderSnippets(e.target.value);
  $('#addSnippet').onclick = () => {
    const name = prompt('片段名称', '新片段');
    if (!name || !name.trim()) return;
    const language = prompt('语言（如 Python / TypeScript）', 'Python') || 'Text';
    const code = prompt('代码内容', '// 在此输入代码') || '';
    snippets.unshift({ id: 's' + Date.now(), name: name.trim(), language, code });
    saveSnippets(); renderSnippets(); toast('已新建代码片段');
  };

  const palette = $('#commandPalette');
  const paletteInput = $('#paletteInput');
  const paletteList = $('#paletteList');
  const commands = [
    { name: '运行当前文件', run: () => { setMode('work'); $('#runPrimary').click(); } },
    { name: '保存当前文件', run: () => $('#saveCode').click() },
    { name: '切换文件：main.py', run: () => $(`.code-tab[data-file="main.py"]`).click() },
    { name: '切换文件：requirements.txt', run: () => $(`.code-tab[data-file="requirements.txt"]`).click() },
    { name: '切换文件：README.md', run: () => $(`.code-tab[data-file="README.md"]`).click() },
    { name: '切换文件资源管理器', run: () => $('#toggleFiles').click() },
    { name: '切换主题', run: () => { config.theme = config.theme === 'dark' ? 'light' : 'dark'; applyTheme(); bridge.setConfig({ theme: config.theme }); toast('已切换主题'); } },
    { name: '打开设置', run: () => $('#settingsBtn').click() },
    { name: '关于 Galize Harness', run: () => $('#aboutBtn').click() },
    { name: '启动沙箱虚拟机', run: () => $('#vmBtn').click() },
    { name: '打开沙箱专业编辑器', run: () => { $('#vmBtn').click(); setTimeout(() => vmOpenApp('editor'), 1800); } },
    { name: '显示启动动画', run: () => showSplash() },
    { name: '打开视频生成', run: () => setMode('video') },
    { name: '打开主题自定义', run: () => { $('#settingsBtn').click(); setTimeout(() => $('#cfgPrimary').focus(), 100); } },
    { name: '切换模型配置', run: () => { renderModelMenu(); $('#modelMenu').classList.add('open'); } },
    { name: '打开本地模型部署', run: () => setMode('local') },
    { name: '运行本地部署检测', run: () => { setMode('local'); runLocalCheck(); } },
    { name: '导出当前会话', run: exportTask },
    { name: '新建对话', run: () => $('#newTask').click() },
    { name: '搜索会话', run: () => { setMode('chat'); $('#taskSearch').focus(); } }
  ];
  function renderPalette(filter = '') {
    paletteList.innerHTML = '';
    commands.filter((c) => !filter || c.name.toLowerCase().includes(filter.toLowerCase())).forEach((c) => {
      const btn = document.createElement('button');
      btn.textContent = c.name;
      btn.onclick = () => { palette.classList.remove('open'); c.run(); };
      paletteList.appendChild(btn);
    });
  }
  paletteInput.oninput = (e) => renderPalette(e.target.value);
  palette.onclick = (e) => { if (e.target === palette) palette.classList.remove('open'); };
  const openPalette = () => {
    paletteInput.value = '';
    renderPalette();
    palette.classList.add('open');
    paletteInput.focus();
  };

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const vmOpenNow = $('#vmOverlay').classList.contains('open');
    const ideActiveNow = vmOpenNow && $('#vmAppEditor').classList.contains('active');
    if (ideActiveNow) {
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); vmSaveCurrent(); return; }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); vmOpenIdePalette(); return; }
      if (mod && e.key === 'F5') { e.preventDefault(); vmRunCurrent(); return; }
      if (mod && e.key.toLowerCase() === 'w') { e.preventDefault(); if (vmActivePath) vmCloseTab(vmActivePath); return; }
      if (mod && e.key === '`') { e.preventDefault(); vmTogglePanel(); return; }
    }
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setMode('chat'); $('#taskSearch').focus(); }
    if (mod && e.key.toLowerCase() === 'n') { e.preventDefault(); $('#newTask').click(); }
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); $('#saveCode').click(); }
    if (mod && /^[1-6]$/.test(e.key)) {
      e.preventDefault();
      setMode(['chat', 'create', 'snippets', 'work', 'video', 'local'][Number(e.key) - 1]);
    }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'v') { e.preventDefault(); $('#vmBtn').click(); }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); openPalette(); }
    if (mod && e.key === 'F5') { e.preventDefault(); setMode('work'); $('#runPrimary').click(); }
    if (e.key === 'Escape') {
      if ($('#vmIdePalette').classList.contains('open')) { $('#vmIdePalette').classList.remove('open'); return; }
      $('#settingsModal').classList.remove('open');
      $('#aboutModal').classList.remove('open');
      $('#taskMenu').classList.remove('open');
      $('#modelMenu').classList.remove('open');
      $('#chatModelMenu').classList.remove('open');
      $('#profileModal').classList.remove('open');
      palette.classList.remove('open');
      $('#fileTree').classList.remove('open');
    }
  });
}

init();
