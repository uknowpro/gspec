const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gspecPreferences', {
  read: () => ipcRenderer.invoke('editor-preferences:read'),
  write: (data) => ipcRenderer.send('editor-preferences:write', data),
});

contextBridge.exposeInMainWorld('gspecUpdates', {
  watch: (notify) => {
    ipcRenderer.on('desktop-update:changed', (_event, status) => notify(status));
    ipcRenderer.invoke('desktop-update:status').then(notify, () => {});
  },
  open: () => ipcRenderer.send('desktop-update:open'),
});

contextBridge.exposeInMainWorld('gspecWindowMenu', {
  items: () => ipcRenderer.invoke('window-menu:items'),
  open: (id, left, bottom) => ipcRenderer.invoke('window-menu:open', id, left, bottom),
  appearance: (mode) => ipcRenderer.invoke('window-menu:appearance', mode),
});
