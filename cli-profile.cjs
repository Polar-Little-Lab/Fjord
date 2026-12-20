'use strict'
// A profile selects a CLI config directory, never an executable or a token.
const path = require('node:path')
module.exports = function cliProfile(id, base = process.env) {
  const env = { ...base }
  if (!id) return env
  if (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))
    throw Error('CLI 프로필을 확인하세요.')
  for (const key of Object.keys(env)) {
    if (
      /^(?:GH_TOKEN|GITHUB_TOKEN|GH_ENTERPRISE_TOKEN|GITHUB_ENTERPRISE_TOKEN|GLAB_TOKEN|GITLAB_TOKEN|GITLAB_ACCESS_TOKEN|OAUTH_TOKEN|GITLAB_OAUTH_TOKEN|GH_CONFIG_DIR|GLAB_CONFIG_DIR|GH_HOST|GITLAB_HOST|GH_REPO)$/i.test(
        key,
      )
    )
      delete env[key]
  }
  const folder = path.join(require('node:os').homedir(), '.fjord', 'cli', id)
  env.GH_CONFIG_DIR = path.join(folder, 'gh')
  env.GLAB_CONFIG_DIR = path.join(folder, 'glab')
  return env
}
