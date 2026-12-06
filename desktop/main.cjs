const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { resolve, join } = require('node:path');
const { readFileSync, writeFileSync, renameSync } = require('node:fs');
const { startBackend } = require('./backend.cjs');
const { verifyEditor } = require('./smoke.cjs');
const { readBatch, exportBatch } = require('./batch.cjs');
const { checkForWindowsUpdate } = require('./updates.cjs');

const smoke = process.env.GSPEC_DESKTOP_SMOKE === '1';
const batchArgument = process.argv.indexOf('--batch-export');
const batch = batchArgument >= 0;
let backend;
let editor;
let switching = false;
let project;
let pendingOrigin;
let savedPreferences;
let checkingForUpdate = false;

function editorSender(event) {
  const frame = event.senderFrame;
  if (!editor || event.sender !== editor.webContents || !frame || frame !== editor.webContents.mainFrame || !URL.canParse(frame.url)) return false;
  const url = new URL(frame.url);
  return url.pathname === '/' && (url.origin === pendingOrigin || url.origin === backend?.origin);
}

function setupPreferences() {
  const path = join(app.getPath('userData'), 'editor-preferences.json');
  if (!smoke) {
    try { savedPreferences = readFileSync(path, 'utf8'); }
    catch (error) { if (error.code !== 'ENOENT') console.warn(error.message); }
  }
  ipcMain.handle('editor-preferences:read', (event) => editorSender(event) ? savedPreferences : undefined);
  ipcMain.on('editor-preferences:write', (event, data) => {
    if (!editorSender(event) || typeof data !== 'string' || Buffer.byteLength(data) > 64 * 1024) return;
    savedPreferences = data;
    if (smoke) return;
    try {
      writeFileSync(`${path}.tmp`, data, 'utf8');
      renameSync(`${path}.tmp`, path);
    } catch (error) {
      console.warn(error.message);
    }
  });
}

function backendPath() {
  const executable = process.platform === 'win32' ? 'gspec.exe' : 'gspec';
  if (process.env.GSPEC_BINARY) return resolve(process.env.GSPEC_BINARY);
  return app.isPackaged ? join(process.resourcesPath, executable) : resolve(__dirname, '../dist', executable);
}

async function openProject() {
  if (!editor || switching) return;
  const { canceled, filePaths } = await dialog.showOpenDialog(editor, { properties: ['openDirectory'] });
  if (!canceled && filePaths[0]) showEditor(filePaths[0]).catch(reportError);
}

async function checkForUpdate() {
  if (!editor || checkingForUpdate) return;
  const window = editor;
  checkingForUpdate = true;
  try {
    const update = await checkForWindowsUpdate(app.getVersion());
    if (window.isDestroyed()) return;
    if (!update) {
      await dialog.showMessageBox(window, { type: 'info', message: `GSpec ${app.getVersion()} is up to date.` });
      return;
    }
    const { response } = await dialog.showMessageBox(window, {
      type: 'info', message: `GSpec ${update.tag.slice(1)} is available.`,
      buttons: ['Open release', 'Later'], defaultId: 0, cancelId: 1,
    });
    if (response === 0) await shell.openExternal(update.releasePage);
  } catch (error) {
    if (!window.isDestroyed()) await dialog.showMessageBox(window, {
      type: 'error', message: 'GSpec could not check for updates.', detail: error.message,
    });
  } finally {
    checkingForUpdate = false;
  }
}

function applicationMenu() {
  return Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'Open Project…', accelerator: 'CmdOrCtrl+O', click: openProject },
      { type: 'separator' }, { role: 'close' },
    ] },
    { role: 'editMenu' },
    { role: 'viewMenu', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
    ...(app.isPackaged && process.platform === 'win32' && process.arch === 'x64' ? [
      { label: 'Help', submenu: [{ label: 'Check for Updates…', click: checkForUpdate }] },
    ] : []),
  ]);
}

async function showEditor(directory) {
  if (switching) return;
  switching = true;
  let replacement;
  try {
    replacement = await startBackend(backendPath(), directory);
    pendingOrigin = replacement.origin;
    if (!editor) {
      editor = new BrowserWindow({
        title: 'GSpec', width: 1330, height: 880, minWidth: 430, minHeight: 480, show: !smoke && !batch,
        backgroundColor: '#101018',
        webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: join(__dirname, 'preload.cjs') },
      });
      editor.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      editor.webContents.on('will-navigate', (event, destination) => {
        if (![backend?.origin, pendingOrigin].includes(new URL(destination).origin)) event.preventDefault();
      });
      editor.webContents.on('will-prevent-unload', (event) => {
        const choice = dialog.showMessageBoxSync(editor, {
          type: 'question', buttons: ['Keep editing', 'Discard changes'],
          defaultId: 0, cancelId: 0, message: 'Close the editor with unsaved changes?',
        });
        if (choice === 1) event.preventDefault();
      });
      editor.on('closed', () => {
        editor = undefined;
        backend?.stop();
        backend = undefined;
      });
    }
    await editor.loadURL(batch ? `${replacement.origin}/?batch=1` : replacement.origin);
    if (new URL(editor.webContents.getURL()).origin !== replacement.origin) return;
    backend?.stop();
    backend = replacement;
    replacement = undefined;
    project = directory;
  } finally {
    pendingOrigin = undefined;
    replacement?.stop();
    switching = false;
  }
}

function reportError(error) {
  if (smoke || batch) {
    console.error(error);
    app.exit(1);
  } else {
    dialog.showErrorBox('GSpec could not open the editor', error.message);
    if (!editor) app.quit();
  }
}

app.whenReady().then(async () => {
  if (batch) {
    const plan = await readBatch(process.argv[batchArgument + 1]);
    await showEditor(plan.project);
    const exitCode = await exportBatch(editor, plan.jobs);
    backend?.stop();
    app.exit(exitCode);
    return;
  }
  Menu.setApplicationMenu(applicationMenu());
  setupPreferences();
  await showEditor(process.env.GSPEC_PROJECT);
  if (smoke) {
    await verifyEditor(editor);
    app.exit(0);
  }
}).catch(reportError);

app.on('activate', () => {
  if (!editor) showEditor(project).catch(reportError);
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('will-quit', () => backend?.stop());
