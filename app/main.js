const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const { spawn, spawnSync } = require('child_process');
const os = require('os');
const net = require('net');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const fs = require('fs');
const path = require('path');

let win = null;
let pythonChild = null;
const configPath = () => path.join(app.getPath('userData'), 'config.json');
const defaults = {
  endpoint: '',
  apiKey: '',
  model: 'DeepSeek V4 Flash',
  theme: 'light',
  simulate: true,
  temperature: 0.7,
  maxTokens: 4096,
  contextRounds: 20,
  telemetry: false,
  autoStart: false,
  tray: true,
  pythonPath: 'python',
  videoSimulate: true,
  videoEndpoint: '',
  videoApiKey: '',
  customTheme: null,
  modelProfiles: [],
  activeProfileId: '',
  localModels: [],
  localInstallDir: '',
  pipIndex: 'https://pypi.org/simple',
  wingetSource: 'winget'
};

function readConfig() {
  try {
    return { ...defaults, ...JSON.parse(fs.readFileSync(configPath(), 'utf8')) };
  } catch {
    return { ...defaults };
  }
}

function writeConfig(cfg) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(cfg, null, 2));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 660,
    frame: false,
    show: false,
    backgroundColor: '#f5f6f8',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    win.show();
    win.maximize();
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

ipcMain.on('window:minimize', () => win && win.minimize());
ipcMain.on('window:maximize', () => {
  if (!win) return;
  win.isMaximized() ? win.unmaximize() : win.maximize();
});
ipcMain.on('window:close', () => win && win.close());

ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('app:open-external', async (_event, url) => {
  const parsed = new URL(String(url || ''));
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('不支持的链接协议');
  await shell.openExternal(parsed.toString());
  return true;
});
ipcMain.handle('config:get', () => readConfig());
ipcMain.handle('config:set', (_event, cfg) => {
  const next = { ...readConfig(), ...cfg };
  writeConfig(next);
  return next;
});

ipcMain.handle('file:open', async () => {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: '文本与代码', extensions: ['txt', 'md', 'js', 'ts', 'py', 'json', 'csv', 'html', 'css'] }]
  });
  if (result.canceled || !result.filePaths.length) return null;
  const file = result.filePaths[0];
  const stat = fs.statSync(file);
  if (stat.size > 10 * 1024 * 1024) throw new Error('文件超过 10 MB 限制');
  return { name: path.basename(file), content: fs.readFileSync(file, 'utf8').slice(0, 200000) };
});

ipcMain.handle('file:save', async (_event, payload) => {
  const { name, content } = payload || {};
  const result = await dialog.showSaveDialog(win, {
    defaultPath: name || 'galize-harness-export.md',
    filters: [
      { name: 'Markdown', extensions: ['md'] },
      { name: '纯文本', extensions: ['txt'] }
    ]
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, content || '', 'utf8');
  return result.filePath;
});

ipcMain.handle('file:open-image', async () => {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
  });
  if (result.canceled || !result.filePaths.length) return null;
  const file = result.filePaths[0];
  if (fs.statSync(file).size > 8 * 1024 * 1024) throw new Error('图片超过 8 MB 限制');
  const ext = path.extname(file).slice(1).toLowerCase();
  const mime = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' })[ext] || 'application/octet-stream';
  return { name: path.basename(file), dataUrl: 'data:' + mime + ';base64,' + fs.readFileSync(file).toString('base64') };
});

function pickPath(obj, keys) {
  for (const key of keys) {
    const value = key.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return null;
}

ipcMain.handle('video:generate', async (event, payload) => {
  const { endpoint, apiKey, prompt, style, ratio, duration, resolution, imageBase64 } = payload || {};
  if (!endpoint) throw new Error('未配置视频生成 API 地址');
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = 'Bearer ' + apiKey;
  const submit = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt, style, ratio, duration, resolution, image_base64: imageBase64 || undefined })
  });
  if (!submit.ok) {
    const text = await submit.text();
    throw new Error('提交失败 HTTP ' + submit.status + ' ' + text.slice(0, 160));
  }
  const data = await submit.json();
  const directUrl = pickPath(data, ['result_url', 'video_url', 'url', 'data.result_url', 'data.video_url', 'data.url', 'output.video_url', 'output.url']);
  if (directUrl) return { url: directUrl, jobId: pickPath(data, ['job_id', 'id', 'data.job_id']) || null, status: 'DONE' };
  const jobId = pickPath(data, ['job_id', 'id', 'task_id', 'data.job_id', 'data.id', 'data.task_id']);
  if (!jobId) throw new Error('接口未返回视频地址或任务 ID');
  const statusUrl = pickPath(data, ['status_url', 'data.status_url']) || endpoint + '?job_id=' + encodeURIComponent(jobId);
  for (let i = 0; i < 60; i++) {
    event.sender.send('video:progress', { percent: Math.min(95, 10 + i * 2), message: '生成中… ' + ((i + 1) * 3) + 's' });
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const res = await fetch(statusUrl, { headers });
    if (!res.ok) continue;
    const json = await res.json();
    const url = pickPath(json, ['result_url', 'video_url', 'url', 'data.result_url', 'data.video_url', 'data.url', 'output.video_url']);
    if (url) { event.sender.send('video:progress', { percent: 100, message: '生成完成' }); return { url, jobId, status: 'DONE' }; }
    const status = String(pickPath(json, ['status', 'state', 'data.status']) || '').toUpperCase();
    if (['FAIL', 'FAILED', 'ERROR', 'CANCELLED'].includes(status)) {
      throw new Error('生成失败：' + (pickPath(json, ['message', 'error', 'data.message']) || status));
    }
  }
  throw new Error('视频生成超时，请稍后在服务商后台查看任务');
});

ipcMain.handle('video:download', async (_event, payload) => {
  const { url, name } = payload || {};
  if (!url) throw new Error('没有可下载的视频地址');
  const res = await fetch(url);
  if (!res.ok) throw new Error('下载失败 HTTP ' + res.status);
  const buffer = Buffer.from(await res.arrayBuffer());
  const result = await dialog.showSaveDialog(win, {
    defaultPath: name || 'galize-harness-video.mp4',
    filters: [{ name: 'MP4 视频', extensions: ['mp4'] }, { name: '所有文件', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, buffer);
  return result.filePath;
});

function cmdInfo(cmd, args) {
  const run = (exe) => {
    try {
      const r = spawnSync(exe, args, { encoding: 'utf8', timeout: 5000, windowsHide: true });
      return { ok: r.status === 0, text: (r.stdout || r.stderr || '').trim().split('\n')[0].slice(0, 90) };
    } catch { return { ok: false, text: '未安装' }; }
  };
  const direct = run(cmd);
  if (direct.ok || cmd !== 'winget') return direct;
  const alias = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'winget.exe');
  if (fs.existsSync(alias)) return run(alias);
  return direct;
}
function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.once('listening', () => { s.close(); resolve(true); });
    s.listen(port, '127.0.0.1');
  });
}
function defaultModelDir() {
  return readConfig().localInstallDir || path.join(app.getPath('userData'), 'local-models');
}
ipcMain.handle('local:check', async (_event, payload) => {
  const dir = (payload && payload.installDir) || defaultModelDir();
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  const root = path.parse(path.resolve(dir)).root || 'C:\\';
  let freeGB = 0;
  try { const st = fs.statfsSync(root); freeGB = Math.round(st.bavail * st.bsize / 1024 / 1024 / 1024); } catch {}
  const memGB = Math.round(os.totalmem() / 1024 / 1024 / 1024);
  const py = cmdInfo('python', ['--version']);
  const git = cmdInfo('git', ['--version']);
  const ol = cmdInfo('ollama', ['--version']);
  const gpu = cmdInfo('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader']);
  const free = await portFree(11434);
  let netOk = false;
  try { const r = await fetch('https://registry.npmmirror.com', { signal: AbortSignal.timeout(4000) }); netOk = r.ok; } catch {}
  const items = [
    { key: 'disk', label: '磁盘可用空间', value: freeGB + ' GB', status: freeGB >= 10 ? 'ok' : 'warn', note: '建议 ≥ 10 GB' },
    { key: 'mem', label: '物理内存', value: memGB + ' GB', status: memGB >= 8 ? 'ok' : 'warn', note: '建议 ≥ 8 GB' },
    { key: 'cpu', label: 'CPU 核心', value: os.cpus().length + ' 核', status: 'ok' },
    { key: 'gpu', label: 'GPU', value: gpu.ok ? gpu.text : '未检测到 NVIDIA GPU', status: gpu.ok ? 'ok' : 'warn' },
    { key: 'python', label: 'Python', value: py.ok ? py.text : '未安装', status: py.ok ? 'ok' : 'warn' },
    { key: 'git', label: 'Git', value: git.ok ? git.text : '未安装', status: git.ok ? 'ok' : 'warn' },
    { key: 'ollama', label: 'Ollama', value: ol.ok ? ol.text : '未安装', status: ol.ok ? 'ok' : 'warn' },
    { key: 'port', label: '11434 端口', value: free ? '空闲' : '被占用', status: free ? 'ok' : 'warn' },
    { key: 'network', label: '网络', value: netOk ? '可达' : '不可达', status: netOk ? 'ok' : 'warn' },
    { key: 'write', label: '安装目录', value: dir, status: fs.existsSync(dir) ? 'ok' : 'fail' }
  ];
  const cores = os.cpus().length;
  const cap = (v, max) => Math.max(0, Math.min(max, Math.round(v)));
  const scoreParts = [
    { key: 'cpu', label: 'CPU', value: cap(cores * 1500, 18000), max: 18000 },
    { key: 'mem', label: '内存', value: cap(memGB / 32 * 22000, 22000), max: 22000 },
    { key: 'disk', label: '磁盘', value: cap(freeGB / 100 * 15000, 15000), max: 15000 },
    { key: 'gpu', label: 'GPU', value: gpu.ok ? 20000 : 6000, max: 20000 },
    { key: 'python', label: 'Python', value: py.ok ? 6000 : 0, max: 6000 },
    { key: 'git', label: 'Git', value: git.ok ? 4000 : 0, max: 4000 },
    { key: 'ollama', label: 'Ollama', value: ol.ok ? 8000 : 0, max: 8000 },
    { key: 'network', label: '网络', value: netOk ? 5000 : 0, max: 5000 },
    { key: 'port', label: '端口', value: free ? 4000 : 0, max: 4000 },
    { key: 'write', label: '目录', value: fs.existsSync(dir) ? 8000 : 0, max: 8000 }
  ];
  const score = Math.min(100000, scoreParts.reduce((s, p) => s + p.value, 0));
  const grade = score >= 85000 ? '极致流畅' : score >= 65000 ? '流畅' : score >= 45000 ? '可用' : '建议升级';
  return { items, dir, passed: items.every((i) => i.status !== 'fail'), ollama: ol.ok, score, grade, parts: scoreParts, meta: { cores, memGB, freeGB, gpu: gpu.ok ? gpu.text : '' } };
});
ipcMain.handle('local:choose-dir', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
});
ipcMain.handle('local:choose-file', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: '模型文件', extensions: ['gguf', 'bin', 'safetensors', 'onnx'] }] });
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
});
ipcMain.handle('local:deploy', async (event, payload) => {
  const { name, engine, installDir, sourcePath, sourceUrl } = payload || {};
  if (!name || !name.trim()) throw new Error('请填写模型名称');
  const dir = installDir || defaultModelDir();
  fs.mkdirSync(dir, { recursive: true });
  const modelName = name.trim();
  const send = (text) => event.sender.send('local:progress', { text });
  send('安装目录：' + dir);
  let targetPath = '';
  let size = 0;
  if (engine === 'ollama') {
    send('检查 Ollama…');
    const check = cmdInfo('ollama', ['--version']);
    if (!check.ok) throw new Error('未检测到 Ollama，请先安装或改用本地文件');
    send('执行 ollama pull ' + modelName);
    await new Promise((resolve, reject) => {
      const child = spawn('ollama', ['pull', modelName], {
        env: { ...process.env, OLLAMA_MODELS: dir },
        windowsHide: true, shell: process.platform === 'win32'
      });
      child.stdout.on('data', (d) => send(d.toString().trim()));
      child.stderr.on('data', (d) => send(d.toString().trim()));
      child.on('error', reject);
      child.on('close', (code) => code === 0 ? resolve() : reject(new Error('ollama pull 退出码 ' + code)));
    });
    targetPath = path.join(dir, modelName);
  }
  else if (engine === 'file') {
    if (!sourcePath || !fs.existsSync(sourcePath)) throw new Error('请选择有效的本地模型文件');
    targetPath = path.join(dir, modelName + path.extname(sourcePath));
    send('复制模型文件…');
    fs.copyFileSync(sourcePath, targetPath);
    size = fs.statSync(targetPath).size;
  } else if (engine === 'url') {
    if (!sourceUrl) throw new Error('请填写模型下载地址');
    targetPath = path.join(dir, modelName + '.gguf');
    send('下载模型文件…');
    const res = await fetch(sourceUrl);
    if (!res.ok) throw new Error('下载失败 HTTP ' + res.status);
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(targetPath));
    size = fs.statSync(targetPath).size;
  } else {
    throw new Error('未知的部署方式');
  }
  const model = { id: 'lm' + Date.now(), name: modelName, engine, installDir: dir, path: targetPath, size, created: Date.now() };
  const metaFile = path.join(dir, model.id + '.json');
  fs.writeFileSync(metaFile, JSON.stringify(model, null, 2));
  send('部署完成：' + (targetPath || modelName));
  return model;
});
function runInstall(command, event) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, { shell: true, windowsHide: true, env: process.env });
    child.stdout.on('data', (d) => event.sender.send('local:progress', { text: d.toString().trim() }));
    child.stderr.on('data', (d) => event.sender.send('local:progress', { text: d.toString().trim() }));
    child.on('error', reject);
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error('命令退出码 ' + code)));
  });
}
ipcMain.handle('local:install-deps', async (event, payload) => {
  const opts = payload || {};
  const saved = readConfig();
  const pipIndex = (opts.pipIndex || saved.pipIndex || defaults.pipIndex).trim();
  const wingetSource = (opts.wingetSource || saved.wingetSource || 'winget').trim();
  const winget = cmdInfo('winget', ['--version']);
  const alias = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'winget.exe');
  const wingetExe = winget.ok ? 'winget' : (fs.existsSync(alias) ? '"' + alias + '"' : null);
  const results = [];
  const wingetIds = { git: 'Git.Git', python: 'Python.Python.3.12', ollama: 'Ollama.Ollama' };
  for (const key of (opts.system || [])) {
    if (!wingetIds[key]) continue;
    if (!wingetExe) {
      results.push(key + ':跳过（未找到 winget）');
      event.sender.send('local:progress', { text: '未找到 winget，请安装「应用安装程序」或开启 winget.exe 别名；已跳过 ' + key });
      continue;
    }
    event.sender.send('local:progress', { text: '安装 ' + key + ' …' });
    const src = wingetSource ? ' --source ' + wingetSource : '';
    try { await runInstall(wingetExe + ' install --id ' + wingetIds[key] + src + ' -e --accept-source-agreements --accept-package-agreements', event); results.push(key + ':成功'); }
    catch (e) { results.push(key + ':失败 ' + e.message); }
  }
  const pkgs = (opts.pip || []).filter((p) => p && p.trim());
  if (pkgs.length) {
    if (!cmdInfo('python', ['--version']).ok) {
      results.push('pip:跳过（未找到 Python）');
      event.sender.send('local:progress', { text: '未找到 Python，已跳过 pip 依赖' });
    } else {
      event.sender.send('local:progress', { text: '安装 Python 依赖：' + pkgs.join(' ') });
      let indexArg = '';
      if (pipIndex) {
        try { indexArg = ' -i ' + pipIndex + ' --trusted-host ' + new URL(pipIndex).hostname; }
        catch { indexArg = ' -i ' + pipIndex; }
      }
      event.sender.send('local:progress', { text: 'pip 源：' + pipIndex });
      try { await runInstall('python -m pip install --user' + indexArg + ' ' + pkgs.join(' '), event); results.push('pip:成功'); }
      catch (e) { results.push('pip:失败 ' + e.message); }
    }
  }
  event.sender.send('local:progress', { text: '依赖安装完成' });
  return results;
});
ipcMain.handle('local:uninstall', async (_event, payload) => {
  const model = payload || {};
  if (model.engine === 'ollama') {
    const check = cmdInfo('ollama', ['--version']);
    if (check.ok) {
      await new Promise((resolve) => {
        const child = spawn('ollama', ['rm', model.name], { windowsHide: true, shell: process.platform === 'win32' });
        child.on('close', resolve);
        child.on('error', resolve);
      });
    }
  }
  if (model.path && fs.existsSync(model.path) && fs.lstatSync(model.path).isFile()) {
    try { fs.unlinkSync(model.path); } catch {}
  }
  if (model.installDir) {
    const meta = path.join(model.installDir, (model.id || '') + '.json');
    if (fs.existsSync(meta)) { try { fs.unlinkSync(meta); } catch {} }
  }
  return true;
});
ipcMain.handle('python:run', async (_event, code) => {
  const python = readConfig().pythonPath || 'python';
  return new Promise((resolve) => {
    const child = spawn(python, ['-X', 'utf8', '-c', code || ''], {
      cwd: app.getPath('userData'),
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }
    });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    pythonChild = child;
    let stdout = '';
    let stderr = '';
    let finished = false;
    const done = (exitCode, extra) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      pythonChild = null;
      resolve({ stdout, stderr: stderr + (extra || ''), code: exitCode });
    };
    const timer = setTimeout(() => {
      child.kill();
      done(-1, '\n[执行超时：超过 10 秒]');
    }, 10000);
    child.stdout.on('data', (data) => { stdout += data.toString(); });
    child.stderr.on('data', (data) => { stderr += data.toString(); });
    child.on('error', (error) => done(-1, '\n' + String(error.message || error)));
    child.on('close', (exitCode) => done(exitCode === null ? -1 : exitCode));
  });
});

ipcMain.handle('python:stop', async () => {
  if (!pythonChild) return false;
  pythonChild.kill();
  pythonChild = null;
  return true;
});

ipcMain.handle('models:list', async (_event, payload) => {
  const { endpoint, apiKey } = payload || {};
  if (!endpoint || !apiKey) throw new Error('缺少 API 地址或 Key');
  const base = endpoint.replace(/\/chat\/completions\/?$/, '').replace(/\/$/, '');
  const res = await fetch(base + '/models', {
    headers: { Authorization: 'Bearer ' + apiKey }
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error('HTTP ' + res.status + ' ' + text.slice(0, 120));
  }
  const data = await res.json();
  return (data.data || [])
    .filter((model) => model.type !== 'embeddings')
    .map((model) => model.id);
});

ipcMain.handle('ai:chat', async (event, payload) => {
  const { endpoint, apiKey, model, messages, temperature, maxTokens } = payload || {};
  const saved = readConfig();
  if (!endpoint || !apiKey) {
    event.sender.send('ai:error', '未配置 API 地址或密钥，请启用模拟响应');
    return;
  }
  try {
    const url = endpoint.endsWith('/chat/completions')
      ? endpoint
      : endpoint.replace(/\/$/, '') + '/chat/completions';
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
      body: JSON.stringify({
        model: model || 'gpt-4o-mini',
        messages,
        temperature: temperature ?? saved.temperature,
        max_tokens: maxTokens ?? saved.maxTokens,
        stream: true
      })
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error('HTTP ' + res.status + ' ' + text.slice(0, 120));
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') {
          event.sender.send('ai:done');
          return;
        }
        try {
          const json = JSON.parse(data);
          const delta = json.choices && json.choices[0] && json.choices[0].delta && json.choices[0].delta.content;
          if (delta) event.sender.send('ai:chunk', delta);
        } catch { /* ignore keepalive */ }
      }
    }
    event.sender.send('ai:done');
  } catch (error) {
    event.sender.send('ai:error', String(error.message || error));
  }
});
