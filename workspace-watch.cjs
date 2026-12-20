'use strict'
const fs = require('node:fs')
const path = require('node:path')
// Bounded Linux watches, with periodic snapshots in the renderer as a fallback.
module.exports = function watch(root, notify, { limit = 4096 } = {}) {
  const handles = new Map(),
    pending = new Set(),
    ignore = new Set(['.git', 'node_modules', 'target', '.venv', 'dist', 'build', '.cache'])
  let closed = false,
    running = false
  function discard(dir) {
    const prefix = dir + path.sep
    for (const [name, h] of handles)
      if (name === dir || name.startsWith(prefix)) {
        handles.delete(name)
        h.close()
      }
    for (const name of pending) if (name === dir || name.startsWith(prefix)) pending.delete(name)
  }
  function enqueue(dir) {
    if (closed || handles.has(dir) || pending.size + handles.size >= limit) return
    pending.add(dir)
    if (!running) void drain()
  }
  async function drain() {
    running = true
    while (!closed && pending.size && handles.size < limit) {
      const dir = pending.values().next().value
      pending.delete(dir)
      try {
        const parent = path.dirname(dir)
        const info = await fs.promises.lstat(dir)
        if (!info.isDirectory() || closed || handles.has(dir) || (dir !== root && !handles.has(parent)))
          continue
        const h = fs.watch(dir, { persistent: false }, (event, file) => {
          if (closed || handles.get(dir) !== h) return
          notify()
          if (
            event !== 'rename' ||
            !file ||
            file === '.' ||
            file === '..' ||
            path.basename(file) !== file ||
            ignore.has(file)
          )
            return
          const child = path.join(dir, file)
          if (handles.has(child)) discard(child)
          enqueue(child)
        })
        handles.set(dir, h)
        h.on('error', () => {
          if (handles.get(dir) === h) discard(dir)
        })
        // A moved directory can contain an already populated subtree.
        const entries = await fs.promises.opendir(dir)
        for await (const entry of entries) {
          if (closed || handles.get(dir) !== h || handles.size + pending.size >= limit) break
          if (entry.isDirectory() && !ignore.has(entry.name)) enqueue(path.join(dir, entry.name))
        }
      } catch {}
    }
    running = false
  }
  enqueue(root)
  return {
    close() {
      closed = true
      pending.clear()
      for (const h of handles.values()) h.close()
      handles.clear()
    },
    get size() {
      return handles.size
    },
  }
}
