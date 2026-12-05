const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gspecPreferences', {
  read: () => ipcRenderer.invoke('editor-preferences:read'),
  write: (data) => ipcRenderer.send('editor-preferences:write', data),
});
