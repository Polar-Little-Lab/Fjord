const path = require('node:path')
// Windows Git accepts drive paths and the WSL UNC namespace.
function localPath(value, platform = process.platform) {
  if (platform !== 'win32' || typeof value !== 'string') return value
  const mounted = value.match(/^\/mnt\/([a-z])\/(.*)$/i)
  if (mounted) return path.win32.normalize(mounted[1].toUpperCase() + ':/' + mounted[2])
  const share = value.match(/^wsl:\/\/([a-z0-9][a-z0-9._-]*)\/(.+)$/i)
  if (share && !share[2].split(/[\\/]/).includes('..'))
    return path.win32.normalize('//wsl.localhost/' + share[1] + '/' + share[2])
  return value
}
module.exports = localPath
