const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { resolve, join } = require('node:path');
const { readFileSync, writeFileSync, renameSync } = require('node:fs');
const { startBackend } = require('./backend.cjs');
const { verifyEditor } = require('./smoke.cjs');
const { readBatch, exportBatch } = require('./batch.cjs');
const { checkForWindowsUpdate, downloadInstaller, startInstaller } = require('./updates.cjs');
const { rememberProject, restoreProject } = require('./session.cjs');
const { readUpdatePreferences, saveUpdatePreferences, updateCheckDue } = require('./update-preferences.cjs');

const smoke = process.env.GSPEC_DESKTOP_SMOKE === '1';
const sessionSmoke = smoke && process.env.GSPEC_DESKTOP_SESSION_SMOKE;
if (sessionSmoke) app.setPath('userData', resolve(sessionSmoke));
const batchArgument = process.argv.indexOf('--batch-export');
const batch = batchArgument >= 0;
const windowsUpdates = app.isPackaged && process.platform === 'win32' && process.arch === 'x64' && !smoke && !batch;
let backend;
let editor;
let switching = false;
let project;
let pendingOrigin;
let savedPreferences;
let checkingForUpdate = false;
let updatePreferences;
let availableUpdate;

function editorSender(event) {
  const frame = event.senderFrame;
  if (!editor || event.sender !== editor.webContents || !frame || frame !== editor.webContents.mainFrame || !URL.canParse(frame.url)) return false;
  const url = new URL(frame.url);
  return url.pathname === '/' && (url.origin === pendingOrigin || url.origin === backend?.origin);
}

function setupPreferences() {
  const path = join(app.getPath('userData'), 'editor-preferences.json');
  if (!smoke || sessionSmoke) {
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

function publishUpdate() {
  if (editor && !editor.isDestroyed()) editor.webContents.send('desktop-update:changed', availableUpdate?.tag ?? null);
}

function saveUpdateSettings() {
  return saveUpdatePreferences(app.getPath('userData'), updatePreferences);
}

async function checkForUpdate(automatic = false) {
  if (!editor || checkingForUpdate) return;
  if (automatic && !updateCheckDue(updatePreferences)) return;
  const window = editor;
  checkingForUpdate = true;
  let installer;
  let installing = false;
  try {
    updatePreferences.lastCheck = Date.now();
    saveUpdateSettings();
    const update = await checkForWindowsUpdate(app.getVersion());
    availableUpdate = update;
    publishUpdate();
    if (automatic) return;
    if (window.isDestroyed()) return;
    if (!update) {
      await dialog.showMessageBox(window, { type: 'info', message: `GSpec ${app.getVersion()} is up to date.` });
      return;
    }
    const { response } = await dialog.showMessageBox(window, {
      type: 'info', message: `GSpec ${update.tag.slice(1)} is available.`,
      buttons: ['Install update', 'Release notes', 'Later'], defaultId: 0, cancelId: 2,
    });
    if (response === 1) await shell.openExternal(update.releasePage);
    if (response !== 0 || window.isDestroyed() || !await canUpdate(window)) return;
    installing = true;
    window.setProgressBar(2);
    installer = await downloadInstaller(update);
    if (window.isDestroyed()) return;
    window.setEnabled(false);
    if (!await canUpdate(window)) return;
    await startInstaller(installer.path);
    installer = undefined;
    app.quit();
  } catch (error) {
    if (!automatic && !window.isDestroyed()) {
      window.setEnabled(true);
      await dialog.showMessageBox(window, {
        type: 'error', message: installing ? 'GSpec could not start the update.' : 'GSpec could not check for updates.', detail: error.message,
      });
    }
  } finally {
    checkingForUpdate = false;
    if (!window.isDestroyed()) {
      window.setEnabled(true);
      window.setProgressBar(-1);
    }
    if (installer) await installer.cleanup().catch((error) => console.warn(error.message));
  }
}

async function canUpdate(window) {
  const saved = !switching && await window.webContents.executeJavaScript('document.body?.dataset.unsaved === "false"');
  if (saved) return true;
  if (!window.isDestroyed()) {
    window.setEnabled(true);
    await dialog.showMessageBox(window, { type: 'warning', message: 'Save your work and finish opening the project before updating.' });
  }
  return false;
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
    ...(windowsUpdates ? [
      { label: 'Help', submenu: [
        { label: 'Check for Updates…', click: () => checkForUpdate() },
        { label: 'Automatically Check for Updates', type: 'checkbox', checked: updatePreferences.autoCheck, click(item) {
          updatePreferences.autoCheck = item.checked;
          saveUpdateSettings();
          if (item.checked) void checkForUpdate(true);
        } },
      ] },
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
    if (project && !smoke && !batch) rememberProject(app.getPath('userData'), resolve(project));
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
  if (windowsUpdates) {
    updatePreferences = readUpdatePreferences(app.getPath('userData'));
    ipcMain.handle('desktop-update:status', (event) => editorSender(event) ? availableUpdate?.tag ?? null : null);
    ipcMain.on('desktop-update:open', (event) => { if (editorSender(event)) void checkForUpdate(); });
  }
  Menu.setApplicationMenu(applicationMenu());
  setupPreferences();
  const restored = (!smoke || sessionSmoke) && !process.env.GSPEC_PROJECT ? restoreProject(app.getPath('userData')) : undefined;
  try { await showEditor(process.env.GSPEC_PROJECT || restored); }
  catch (error) {
    if (!restored || sessionSmoke) throw error;
    console.warn(error.message);
    await showEditor();
  }
  if (sessionSmoke) {
    const retained = await editor.webContents.executeJavaScript(`(async () => {
      const preferences = JSON.parse(await window.gspecPreferences.read());
      const response = await fetch('/api/project/file?path=update-fixture.gspec');
      return preferences.panels.inspector === 300 && response.ok && (await response.text()).includes('effect update_fixture');
    })()`);
    if (!retained) throw new Error('The updated editor did not restore the prior settings and project.');
    console.log('Updated desktop restored the saved project and preferences.');
    app.exit(0);
    return;
  }
  if (smoke) {
    await verifyEditor(editor);
    app.exit(0);
  }
  if (windowsUpdates) {
    void checkForUpdate(true);
    setInterval(() => { void checkForUpdate(true); }, 60 * 60_000).unref();
  }
}).catch(reportError);

app.on('activate', () => {
  if (!editor) showEditor(project).catch(reportError);
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('will-quit', () => backend?.stop());
