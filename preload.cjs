const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('nativeTerminal', {
  open: (root, cols, rows, shell, profile) =>
    ipcRenderer.invoke('shell-open', root, cols, rows, shell, profile),
  input: (id, text) => ipcRenderer.send('shell-input', id, text),
  resize: (id, cols, rows) => ipcRenderer.send('shell-size', id, cols, rows),
  close: (id) => ipcRenderer.send('shell-close', id),
  listen: (callback) => ipcRenderer.on('shell-event', (_, id, text, exit) => callback(id, text, exit)),
})
contextBridge.exposeInMainWorld('preferences', {
  read: () => ipcRenderer.sendSync('preferences-read'),
  save: (values) => ipcRenderer.send('preferences-save', values),
})
contextBridge.exposeInMainWorld('workspaceEvents', {
  observe: (root) => ipcRenderer.send('observe-workspace', root),
  listen: (callback) => ipcRenderer.on('workspace-change', (_, root) => callback(root)),
})
contextBridge.exposeInMainWorld('openFjordRelease', (tag) => ipcRenderer.invoke('open-fjord-release', tag))
contextBridge.exposeInMainWorld('fjordAccount', (action, profile, client) =>
  ipcRenderer.invoke('github-session', action, profile, client),
)
contextBridge.exposeInMainWorld('fetchFjord', (tag, profile) =>
  ipcRenderer.invoke('download-fjord', tag, profile),
)
contextBridge.exposeInMainWorld('onFjordCommit', (handler) => {
  ipcRenderer.on('fjord-commit', (_, id) => handler(id))
})
