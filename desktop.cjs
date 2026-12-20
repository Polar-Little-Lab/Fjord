const { app, BrowserWindow, dialog, ipcMain } = require('electron')
const { start } = require('./server.cjs')
app.whenReady().then(async () => {
  const { origin, server, opened } = await start(
    async () =>
      (await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })).filePaths[0],
  )
  require('./preferences.cjs')(ipcMain, origin, app.getPath('userData'))
  require('./terminal.cjs')(
    ipcMain,
    origin,
    opened,
    async (cwd) =>
      (
        await dialog.showMessageBox({
          type: 'question',
          message: '이 폴더에서 셸을 시작할까요?',
          detail: cwd,
          buttons: ['취소', '열기'],
          defaultId: 0,
          cancelId: 0,
        })
      ).response === 1,
  )
  ipcMain.handle('open-fjord-release', (event, tag) => {
    if (
      !event.senderFrame ||
      event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url !== origin + '/'
    )
      return
    if (typeof tag !== 'string' || (tag && !/^v?\d+\.\d+\.\d+(?:-(?:dev|alpha|beta|rc)\.\d+)?$/.test(tag)))
      return
    return require('electron').shell.openExternal(
      'https://github.com/Polar-Little-Lab/Fjord/releases' + (tag ? '/tag/' + tag : ''),
    )
  })
  const active = new Map()
  ipcMain.on('observe-workspace', (event, root) => {
    const owner = event.sender
    if (!event.senderFrame || event.senderFrame !== owner.mainFrame || event.senderFrame.url !== origin + '/')
      return
    if (root !== null && (typeof root !== 'string' || !opened(root))) return
    const last = active.get(owner)
    if (last?.root === root) return
    last?.stop()
    if (!root) return
    let timer, watcher
    function stop() {
      clearTimeout(timer)
      watcher?.close()
      owner.off('destroyed', stop)
      owner.off('did-start-loading', stop)
      active.delete(owner)
    }
    try {
      // Avoid walking every directory in large trees on Linux. Polling covers nested changes.
      watcher = require('node:fs').watch(
        root,
        { recursive: process.platform !== 'linux', persistent: false },
        () => {
          clearTimeout(timer)
          timer = setTimeout(() => {
            if (!owner.isDestroyed()) owner.send('workspace-change', root)
          }, 350)
        },
      )
      watcher.on('error', stop)
      active.set(owner, { root, stop })
      owner.once('destroyed', stop)
      owner.once('did-start-loading', stop)
    } catch {
      stop()
    }
  })
  function launch() {
    const w = new BrowserWindow({
      icon: require('node:path').join(__dirname, 'ui', 'mark.png'),
      width: 1500,
      height: 950,
      minWidth: 960,
      minHeight: 620,
      backgroundColor: '#1c2029',
      autoHideMenuBar: true,
      webPreferences: {
        preload: require('node:path').join(__dirname, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    w.webContents.on('will-navigate', (e) => e.preventDefault())
    w.loadURL(origin)
  }
  launch()
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) launch()
  })
  app.on('before-quit', () => server.close())
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
