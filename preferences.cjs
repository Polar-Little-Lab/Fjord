const fs = require('node:fs'),
  path = require('node:path')
const keys = ['fjord.prefs', 'fjord.tabs', 'fjord.activeTab', 'fjordProvider', 'fjordLayout', 'fjordRecent']
module.exports = function preferences(ipcMain, origin, folder) {
  const target = path.join(folder, 'workspace.json')
  let cache = {}
  try {
    cache = JSON.parse(fs.readFileSync(target, 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('Workspace settings unreadable')
  }
  const valid = (e) => e.senderFrame === e.sender.mainFrame && e.senderFrame?.url === origin + '/'
  ipcMain.on('preferences-read', (e) => {
    e.returnValue = valid(e) ? cache : {}
  })
  ipcMain.on('preferences-save', (e, values) => {
    if (!valid(e) || !values) return
    const output = {}
    for (const k of keys) if (typeof values[k] === 'string') output[k] = values[k]
    const data = JSON.stringify(output)
    if (data.length > 2000000) return
    try {
      fs.writeFileSync(target + '.tmp', data, { mode: 0o600 })
      fs.renameSync(target + '.tmp', target)
      cache = output
    } catch {
      console.warn('Unable to persist workspace settings')
    }
  })
}
