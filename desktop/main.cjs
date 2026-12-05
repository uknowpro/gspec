const { app, BrowserWindow, Menu, dialog } = require('electron');
const { resolve, join } = require('node:path');
const { startBackend } = require('./backend.cjs');
const { verifyEditor } = require('./smoke.cjs');

const smoke = process.env.GSPEC_DESKTOP_SMOKE === '1';
let backend;
let editor;
let switching = false;
let project;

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

function applicationMenu() {
  return Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'Open Project…', accelerator: 'CmdOrCtrl+O', click: openProject },
      { type: 'separator' }, { role: 'close' },
    ] },
    { role: 'editMenu' },
    { role: 'viewMenu', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
  ]);
}

async function showEditor(directory) {
  if (switching) return;
  switching = true;
  let replacement;
  try {
    replacement = await startBackend(backendPath(), directory);
    if (!editor) {
      editor = new BrowserWindow({
        title: 'GSpec', width: 1330, height: 880, minWidth: 430, minHeight: 480, show: !smoke,
        backgroundColor: '#101018',
        webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
      });
      editor.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      editor.webContents.on('will-navigate', (event, destination) => {
        if (new URL(destination).origin !== backend?.origin) event.preventDefault();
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
    await editor.loadURL(replacement.origin);
    if (new URL(editor.webContents.getURL()).origin !== replacement.origin) return;
    backend?.stop();
    backend = replacement;
    replacement = undefined;
    project = directory;
  } finally {
    replacement?.stop();
    switching = false;
  }
}

function reportError(error) {
  if (smoke) {
    console.error(error);
    app.exit(1);
  } else {
    dialog.showErrorBox('GSpec could not open the editor', error.message);
    if (!editor) app.quit();
  }
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(applicationMenu());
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
