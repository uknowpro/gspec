const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, shell } = require('electron');
const { resolve, join } = require('node:path');
const { mkdirSync, readFileSync, writeFileSync, renameSync } = require('node:fs');
const { startBackend } = require('./backend.cjs');
const { verifyEditor } = require('./smoke.cjs');
const { readBatch, exportBatch } = require('./batch.cjs');
const { checkForWindowsUpdate, cacheInstaller, cachedInstaller, savedRelease, verifyInstaller, startInstaller } = require('./updates.cjs');
const { rememberProject, restoreProject } = require('./session.cjs');
const { readUpdatePreferences, saveUpdatePreferences, updateCheckDue } = require('./update-preferences.cjs');
const { windowsInstallRoot, installWindowsUpdate, launchDesktop } = require('./windows-update-install.cjs');
const { pruneInstalledVersions, pruneInstallerCache } = require('./windows-update-cleanup.cjs');

const probeArgument = process.argv.indexOf('--gspec-verify-install');
const installProbe = app.isPackaged && process.platform === 'win32' && probeArgument >= 0;
const smoke = installProbe || process.env.GSPEC_DESKTOP_SMOKE === '1';
const sessionSmoke = !installProbe && smoke && process.env.GSPEC_DESKTOP_SESSION_SMOKE;
const smokeProfile = smoke && (sessionSmoke || process.env.GSPEC_DESKTOP_SMOKE_PROFILE);
if (installProbe) {
  const profile = resolve(process.argv[probeArgument + 1]);
  mkdirSync(profile, { recursive: true });
  app.setPath('userData', profile);
  setTimeout(() => app.exit(1), 25_000).unref();
} else if (smokeProfile) {
  const profile = resolve(smokeProfile);
  mkdirSync(profile, { recursive: true });
  app.setPath('userData', profile);
}
const batchArgument = process.argv.indexOf('--batch-export');
const batch = batchArgument >= 0;
const windowsUpdates = app.isPackaged && process.platform === 'win32' && process.arch === 'x64' && !smoke && !batch;
const windowChrome = { color: '#14141f', symbolColor: '#ecebf5', height: 32 };
const windowPalettes = {
  dark: windowChrome,
  light: { color: '#edf0f7', symbolColor: '#20253a', height: 32 },
  contrast: { color: '#0a0a0a', symbolColor: '#ffffff', height: 32 },
};
let appearanceMode = 'dark';

function updateWindowAppearance() {
  const mode = nativeTheme.shouldUseHighContrastColors ? 'contrast'
    : appearanceMode === 'system' ? nativeTheme.shouldUseDarkColors ? 'dark' : 'light' : appearanceMode;
  if (editor?.customChrome) editor.setTitleBarOverlay(windowPalettes[mode]);
  return { mode, color: windowPalettes[mode].color, customChrome: Boolean(editor?.customChrome) };
}
let backend;
let editor;
let switching = false;
let project;
let pendingOrigin;
let savedPreferences;
let checkingForUpdate = false;
let updatePreferences;
let availableUpdate;
let readyInstaller;
let activeDownload;
let downloadFailure;
let presentingUpdate = false;
let installingUpdate = false;
const primaryInstance = !windowsUpdates || app.requestSingleInstanceLock();
if (!primaryInstance) app.quit();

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
  if (editor && !editor.isDestroyed()) editor.webContents.send('desktop-update:changed', updateStatus());
}

function updateStatus() {
  if (!availableUpdate) return null;
  const phase = installingUpdate ? 'installing' : activeDownload ? 'downloading' : readyInstaller ? 'ready' : downloadFailure ?? 'available';
  return { tag: availableUpdate.tag, phase };
}

function saveUpdateSettings() {
  return saveUpdatePreferences(app.getPath('userData'), updatePreferences);
}

async function checkForUpdate(automatic = false) {
  if (!editor || checkingForUpdate) return;
  if (automatic && !updateCheckDue(updatePreferences)) return;
  const window = editor;
  checkingForUpdate = true;
  try {
    updatePreferences.lastCheck = Date.now();
    saveUpdateSettings();
    const update = await checkForWindowsUpdate(app.getVersion());
    if (availableUpdate?.digest !== update?.digest) {
      readyInstaller = null;
      downloadFailure = undefined;
    }
    availableUpdate = update;
    updatePreferences.release = update;
    saveUpdateSettings();
    publishUpdate();
  } catch (error) {
    if (!automatic) await updateError(window, 'GSpec could not check for updates.', error);
    return;
  } finally { checkingForUpdate = false; }
  if (!automatic) await presentUpdate(window);
  void downloadInBackground();
}

async function updateError(window, message, error) {
  if (!window.isDestroyed()) await dialog.showMessageBox(window, { type: 'error', message, detail: error.message });
}

function downloadForUpdate(update, automatic = false) {
  if (activeDownload) return activeDownload.promise;
  const cancellation = new AbortController();
  const job = { cancellation, automatic };
  downloadFailure = undefined;
  activeDownload = job;
  job.promise = cacheInstaller(update, app.getPath('userData'), cancellation.signal).then((path) => {
    if (availableUpdate?.digest === update.digest) readyInstaller = path;
    return path;
  }).catch((error) => {
    if (error.name !== 'AbortError' && availableUpdate?.digest === update.digest) {
      downloadFailure = error.code === 'UPDATE_VERIFICATION' ? 'verification-failed' : 'download-failed';
    }
    throw error;
  }).finally(() => {
    activeDownload = null;
    publishUpdate();
  });
  publishUpdate();
  return job.promise;
}

async function downloadInBackground() {
  if (!updatePreferences.autoDownload || !availableUpdate || readyInstaller || activeDownload) return;
  try { await downloadForUpdate(availableUpdate, true); }
  catch (error) { if (error.name !== 'AbortError') console.warn(`GSpec update download: ${error.message}`); }
}

async function presentUpdate(window = editor) {
  if (!window || window.isDestroyed() || presentingUpdate) return;
  presentingUpdate = true;
  const update = availableUpdate;
  try {
    if (!update) {
      await dialog.showMessageBox(window, { type: 'info', message: `GSpec ${app.getVersion()} is up to date.` });
      return;
    }
    if (activeDownload) {
      await dialog.showMessageBox(window, { type: 'info', message: `GSpec ${update.tag.slice(1)} is downloading in the background.` });
      return;
    }
    const action = readyInstaller ? 'Restart and update' : 'Download update';
    const { response } = await dialog.showMessageBox(window, {
      type: 'info', message: `GSpec ${update.tag.slice(1)} is ${readyInstaller ? 'ready to install' : 'available'}.`,
      buttons: [action, 'Release notes', 'Later'], defaultId: 0, cancelId: 2,
    });
    if (response === 1) await shell.openExternal(update.releasePage);
    if (response !== 0 || window.isDestroyed() || update.digest !== availableUpdate?.digest) return;
    if (action === 'Download update') {
      await downloadForUpdate(update);
      return;
    }
    const installer = readyInstaller;
    if (!installer || !await verifyInstaller(installer, update)) {
      readyInstaller = null;
      downloadFailure = 'verification-failed';
      publishUpdate();
      throw new Error('Download the update again to repair the installer cache.');
    }
    if (window.isDestroyed() || !await canUpdate(window)) return;
    window.setEnabled(false);
    if (!await canUpdate(window)) return;
    installingUpdate = true;
    publishUpdate();
    window.setProgressBar(2);
    const root = await windowsInstallRoot(process.execPath, app.getVersion());
    if (root) {
      const target = await installWindowsUpdate(root, installer, app.getVersion(), update.tag);
      app.releaseSingleInstanceLock();
      try { await launchDesktop(target); }
      catch (error) { app.requestSingleInstanceLock(); throw error; }
    } else {
      await startInstaller(installer);
    }
    installingUpdate = false;
    app.quit();
  } catch (error) {
    if (!window.isDestroyed()) {
      window.setEnabled(true);
      const message = installingUpdate ? 'The update failed. Your current GSpec session is still open.' : 'GSpec could not prepare the update.';
      await updateError(window, message, error);
    }
  } finally {
    installingUpdate = false;
    publishUpdate();
    presentingUpdate = false;
    if (!window.isDestroyed()) {
      window.setEnabled(true);
      window.setProgressBar(-1);
    }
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
    { id: 'file', label: 'File', submenu: [
      { label: 'Open Project…', accelerator: 'CmdOrCtrl+O', click: openProject },
      { type: 'separator' }, { role: 'close' },
    ] },
    { id: 'edit', role: 'editMenu' },
    { id: 'view', role: 'viewMenu', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
    ...(windowsUpdates ? [
      { id: 'help', label: 'Help', submenu: [
        { label: 'Check for Updates…', click: () => checkForUpdate() },
        { label: 'Automatically Check for Updates', type: 'checkbox', checked: updatePreferences.autoCheck, click(item) {
          updatePreferences.autoCheck = item.checked;
          saveUpdateSettings();
          if (item.checked) void checkForUpdate(true);
        } },
        { label: 'Download Updates in Background', type: 'checkbox', checked: updatePreferences.autoDownload, click(item) {
          updatePreferences.autoDownload = item.checked;
          saveUpdateSettings();
          if (item.checked) void downloadInBackground();
          else if (activeDownload?.automatic) activeDownload.cancellation.abort();
        } },
      ] },
    ] : []),
  ]);
}

function configureWindowMenu() {
  const menu = applicationMenu();
  Menu.setApplicationMenu(menu);
  ipcMain.handle('window-menu:items', (event) => editorSender(event) && editor.customChrome
    ? menu.items.map(({ id, label }) => ({ id, label })) : []);
  ipcMain.handle('window-menu:appearance', (event, mode) => {
    if (!editorSender(event) || !['dark', 'light', 'contrast', 'system'].includes(mode)) return null;
    appearanceMode = mode;
    nativeTheme.themeSource = mode === 'contrast' ? 'dark' : mode;
    return updateWindowAppearance();
  });
  nativeTheme.on('updated', updateWindowAppearance);
  ipcMain.handle('window-menu:open', (event, id, left, bottom) => {
    if (!editorSender(event) || !editor.customChrome || typeof id !== 'string' || !Number.isFinite(left) || !Number.isFinite(bottom)) return;
    const submenu = menu.getMenuItemById(id)?.submenu;
    if (!submenu) return;
    const window = editor;
    const zoom = window.webContents.getZoomFactor();
    const [width, height] = window.getContentSize();
    const x = Math.round(left * zoom);
    const y = Math.round(bottom * zoom);
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    return new Promise((resolve) => submenu.popup({ window, x, y, callback: resolve }));
  });
}

async function showEditor(directory) {
  if (switching) return;
  switching = true;
  let replacement;
  try {
    replacement = await startBackend(backendPath(), directory);
    pendingOrigin = replacement.origin;
    if (!editor) {
      const customChrome = process.platform === 'win32' && !batch && !installProbe && !nativeTheme.shouldUseHighContrastColors;
      if (customChrome) nativeTheme.themeSource = 'dark';
      editor = new BrowserWindow({
        title: 'GSpec', width: 1330, height: 880, minWidth: 430, minHeight: 480, show: !smoke && !batch,
        backgroundColor: '#101018',
        ...(customChrome ? { titleBarStyle: 'hidden', titleBarOverlay: windowChrome } : {}),
        webPreferences: {
          nodeIntegration: false, contextIsolation: true, sandbox: true,
          backgroundThrottling: !smoke, preload: join(__dirname, 'preload.cjs'),
        },
      });
      editor.customChrome = customChrome;
      if (customChrome) editor.setMenuBarVisibility(false);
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

async function cleanWindowsInstall() {
  const version = app.getVersion();
  const root = await windowsInstallRoot(process.execPath, version);
  if (root) await pruneInstalledVersions(root, version);
  await pruneInstallerCache(app.getPath('userData'), version);
}

app.whenReady().then(async () => {
  if (!primaryInstance) return;
  ipcMain.handle('desktop-update:status', (event) => windowsUpdates && editorSender(event) ? updateStatus() : null);
  if (batch) {
    ipcMain.handle('window-menu:items', () => []);
    const plan = await readBatch(process.argv[batchArgument + 1]);
    await showEditor(plan.project);
    const exitCode = await exportBatch(editor, plan.jobs);
    backend?.stop();
    app.exit(exitCode);
    return;
  }
  if (windowsUpdates) {
    updatePreferences = readUpdatePreferences(app.getPath('userData'));
    availableUpdate = savedRelease(updatePreferences.release, app.getVersion());
    ipcMain.on('desktop-update:open', (event) => { if (editorSender(event)) void presentUpdate(); });
  }
  configureWindowMenu();
  setupPreferences();
  const requestedProject = installProbe ? undefined : process.env.GSPEC_PROJECT;
  const restored = (!smoke || sessionSmoke) && !requestedProject ? restoreProject(app.getPath('userData')) : undefined;
  try { await showEditor(requestedProject || restored); }
  catch (error) {
    if (!restored || sessionSmoke) throw error;
    console.warn(error.message);
    await showEditor();
  }
  if (installProbe) {
    const ready = await editor.webContents.executeJavaScript(`(async () => {
      const deadline = performance.now() + 8000;
      while (performance.now() < deadline) {
        if (document.getElementById('play')?.disabled === false && document.body.dataset.unsaved === 'false') return true;
        await new Promise((done) => setTimeout(done, 40));
      }
      return false;
    })()`);
    backend?.stop();
    app.exit(ready ? 0 : 1);
    return;
  }
  if (sessionSmoke) {
    const retained = await editor.webContents.executeJavaScript(`(async () => {
      const preferences = JSON.parse(await window.gspecPreferences.read());
      const response = await fetch('/api/project/file?path=update-fixture.gspec');
      const deadline = performance.now() + 5000;
      while (performance.now() < deadline && document.documentElement.dataset.appearance !== 'contrast') {
        await new Promise(done => setTimeout(done, 30));
      }
      return preferences.panels.inspector === 300 && preferences.panels.appearance === 'contrast' &&
        document.documentElement.dataset.appearance === 'contrast' && response.ok && (await response.text()).includes('effect update_fixture');
    })()`);
    if (!retained) throw new Error('The updated editor did not restore the prior settings and project.');
    if (process.platform === 'win32') await cleanWindowsInstall();
    console.log('Updated desktop restored the saved project and preferences.');
    app.exit(0);
    return;
  }
  if (smoke) {
    await verifyEditor(editor);
    app.exit(0);
  }
  if (windowsUpdates) {
    void cleanWindowsInstall().catch((error) => console.warn(`GSpec update cleanup: ${error.message}`));
    if (availableUpdate) {
      try { readyInstaller = await cachedInstaller(availableUpdate, app.getPath('userData')); }
      catch (error) { console.warn(`GSpec update cache: ${error.message}`); }
      publishUpdate();
    }
    void downloadInBackground();
    void checkForUpdate(true);
    setInterval(() => { void checkForUpdate(true); }, 60 * 60_000).unref();
  }
}).catch(reportError);

app.on('activate', () => {
  if (!editor) showEditor(project).catch(reportError);
});
app.on('second-instance', () => {
  if (!editor || installingUpdate) return;
  if (editor.isMinimized()) editor.restore();
  editor.focus();
});
app.on('before-quit', (event) => { if (installingUpdate) event.preventDefault(); });
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('will-quit', () => backend?.stop());
