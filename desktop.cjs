const { app, BrowserWindow, dialog, ipcMain } = require('electron')
const { start } = require('./server.cjs')
let windowForLinks,
  openWindow,
  queuedLink = ''
function deliverLink() {
  const w = windowForLinks
  if (!w || w.isDestroyed() || w.webContents.isLoadingMainFrame() || !queuedLink) return
  w.webContents.send('fjord-commit', queuedLink)
  queuedLink = ''
}
function receiveLink(args) {
  for (const arg of args) {
    const match = typeof arg === 'string' && arg.match(/^fjord:\/\/commit\/([a-f0-9]{40}|[a-f0-9]{64})$/)
    if (match) queuedLink = match[1]
  }
  if (!windowForLinks || windowForLinks.isDestroyed()) return openWindow?.()
  if (windowForLinks.isMinimized()) windowForLinks.restore()
  windowForLinks.focus()
  deliverLink()
}
app.on('open-url', (event, url) => {
  event.preventDefault()
  receiveLink([url])
})
if (
  !(process.platform === 'linux' && app.commandLine.hasSwitch('headless')) &&
  !app.requestSingleInstanceLock()
)
  app.quit()
else {
  receiveLink(process.argv)
  app.on('second-instance', (_, args) => receiveLink(args))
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
    const flow = require('./github-session.cjs').deviceFlow()
    const ownFrame = (e) =>
      e.senderFrame && e.senderFrame === e.sender.mainFrame && e.senderFrame.url === origin + '/'
    ipcMain.handle('github-session', async (e, action, profile, client) => {
      if (!ownFrame(e)) return
      if (action === 'browser')
        return require('electron').shell.openExternal('https://github.com/login/device')
      if (action === 'manage') {
        const { org, team } = client || {}
        if (
          typeof org !== 'string' ||
          !/^[a-z0-9][a-z0-9-]{0,38}$/i.test(org) ||
          (team !== undefined && (typeof team !== 'string' || !/^[a-z0-9_-][a-z0-9_.-]*$/i.test(team)))
        )
          throw Error('조직과 팀 이름을 확인하세요.')
        return require('electron').shell.openExternal(
          'https://github.com/orgs/' + org + (team ? '/teams/' + team + '/members' : '/people'),
        )
      }
      if (action === 'sso') {
        if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(client)) throw Error('조직 이름을 확인하세요.')
        return require('electron').shell.openExternal('https://github.com/orgs/' + client + '/sso')
      }
      return flow(action, profile, client)
    })
    let downloading = false
    ipcMain.handle('download-fjord', async (e, tag, profile) => {
      if (!ownFrame(e) || downloading) return
      const release = require('./release-download.cjs')
      const name = release.artifact(tag)
      downloading = true
      try {
        const result = await dialog.showMessageBox({
          type: 'question',
          message: '다운로드 폴더에 저장할까요?',
          detail: name,
          buttons: ['취소', '다운로드'],
          defaultId: 1,
          cancelId: 0,
        })
        if (result.response !== 1 || !ownFrame(e)) return
        const target = await release.download(app.getPath('downloads'), tag, profile)
        require('electron').shell.showItemInFolder(target)
        return name
      } finally {
        downloading = false
      }
    })
    const active = new Map()
    ipcMain.on('observe-workspace', (event, root) => {
      const owner = event.sender
      if (
        !event.senderFrame ||
        event.senderFrame !== owner.mainFrame ||
        event.senderFrame.url !== origin + '/'
      )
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
        const notify = () => {
          clearTimeout(timer)
          timer = setTimeout(() => {
            if (!owner.isDestroyed()) owner.send('workspace-change', root)
          }, 350)
        }
        if (process.platform === 'linux') watcher = require('./workspace-watch.cjs')(root, notify)
        else {
          watcher = require('node:fs').watch(root, { recursive: true, persistent: false }, notify)
          watcher.on('error', stop)
        }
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
      windowForLinks = w
      w.webContents.on('did-finish-load', deliverLink)
      w.loadURL(origin)
    }
    openWindow = launch
    launch()
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) launch()
    })
    app.on('before-quit', () => server.close())
  })
}
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
