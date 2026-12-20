'use strict'
const fs = require('node:fs')
const path = require('node:path')
// Use a bounded breadth-first walk on Linux. The snapshot timer covers overflow.
module.exports = function watch(root, notify) {
  const handles = new Map()
  let closed = false
  const ignore = new Set(['.git', 'node_modules', 'target', '.venv', 'dist', 'build', '.cache'])
  async function add(dir) {
    if (closed || handles.size >= 256 || handles.has(dir)) return
    try {
      const info = await fs.promises.lstat(dir)
      if (!info.isDirectory() || closed || handles.size >= 256 || handles.has(dir)) return
      const handle = fs.watch(dir, { persistent: false }, (event, file) => {
        if (closed) return
        notify()
        if (
          event === 'rename' &&
          file &&
          !ignore.has(file) &&
          path.basename(file) === file &&
          file !== '.' &&
          file !== '..'
        ) {
          const child = path.join(dir, file)
          handles.get(child)?.close()
          handles.delete(child)
          if (handles.size < 256) void add(child)
        }
      })
      handle.on('error', () => {
        handle.close()
        handles.delete(dir)
      })
      handles.set(dir, handle)
    } catch {}
  }
  async function start() {
    const dirs = [root]
    for (let i = 0; i < dirs.length && !closed; i++) {
      const dir = dirs[i]
      await add(dir)
      if (dirs.length >= 256 || closed || !handles.has(dir)) continue
      try {
        const entries = await fs.promises.opendir(dir)
        for await (const entry of entries) {
          if (closed || dirs.length >= 256) break
          if (entry.isDirectory() && !ignore.has(entry.name)) dirs.push(path.join(dir, entry.name))
        }
      } catch {}
    }
  }
  void start()
  return {
    close() {
      closed = true
      for (const h of handles.values()) h.close()
      handles.clear()
    },
  }
}
