const fs = require('node:fs'),
  path = require('node:path')
function fix(root) {
  if (process.platform !== 'darwin') return
  for (const arch of ['arm64', 'x64']) {
    const helper = path.join(root, 'node_modules', 'node-pty', 'prebuilds', 'darwin-' + arch, 'spawn-helper')
    if (fs.existsSync(helper)) fs.chmodSync(helper, 0o755)
  }
}
if (require.main === module) fix(path.resolve(__dirname, '..'))
module.exports = async (context) => {
  if (context.electronPlatformName === 'darwin') {
    const unpacked = path.join(
      context.appOutDir,
      context.packager.appInfo.productFilename + '.app',
      'Contents',
      'Resources',
      'app.asar.unpacked',
    )
    fix(unpacked)
  }
}
