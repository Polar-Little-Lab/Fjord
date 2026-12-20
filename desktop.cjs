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
