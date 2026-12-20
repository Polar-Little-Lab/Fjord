const { randomUUID } = require('node:crypto')
const os = require('node:os')
const dimension = (n) => Number.isInteger(n) && n > 0 && n < 2000
module.exports = function register(ipc, origin, opened, authorize) {
  const sessions = new Map()
  function trusted(e) {
    const frame = e.senderFrame
    return !!frame && frame === e.sender.mainFrame && frame.url === origin + '/'
  }
  function get(e, id) {
    const item = sessions.get(id)
    if (item && trusted(e) && item.owner === e.sender) return item.p
  }
  ipc.handle('shell-open', async (e, cwd, cols, rows, choice, profile) => {
    if (!trusted(e) || !opened(cwd) || !dimension(cols) || !dimension(rows))
      throw Error('저장소 탭을 다시 열어 주세요.')
    if (!(await authorize(cwd)) || !trusted(e)) return null
    const windows = process.platform === 'win32'
    const allowed = windows ? ['powershell.exe', 'pwsh.exe', 'cmd.exe', 'wsl.exe'] : ['bash', 'zsh', 'sh']
    const shell = allowed.includes(choice)
      ? windows
        ? choice
        : '/bin/' + choice
      : windows
        ? 'powershell.exe'
        : os.userInfo().shell || '/bin/sh'
    const env = { ...require('./cli-profile.cjs')(profile), TERM: 'xterm-256color' }
    delete env.ELECTRON_RUN_AS_NODE
    const p = require('node-pty').spawn(shell, [], { cwd, env, cols, rows, name: 'xterm-256color' })
    const id = randomUUID(),
      owner = e.sender
    sessions.set(id, { p, owner })
    const stop = () => {
      if (sessions.delete(id)) p.kill()
    }
    owner.once('destroyed', stop)
    owner.once('did-start-navigation', stop)
    p.onData((data) => {
      if (sessions.has(id) && !owner.isDestroyed()) owner.send('shell-event', id, data, false)
    })
    p.onExit(() => {
      sessions.delete(id)
      owner.removeListener('destroyed', stop)
      owner.removeListener('did-start-navigation', stop)
      if (!owner.isDestroyed()) owner.send('shell-event', id, '\\r\\n[종료]', true)
    })
    return id
  })
  ipc.on('shell-input', (e, id, text) => {
    if (typeof text === 'string') get(e, id)?.write(text)
  })
  ipc.on('shell-size', (e, id, c, r) => {
    if (dimension(c) && dimension(r)) get(e, id)?.resize(c, r)
  })
  ipc.on('shell-close', (e, id) => get(e, id)?.kill())
}
