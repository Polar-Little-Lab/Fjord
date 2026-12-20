if (window.preferences) {
  const keys = ['fjord.prefs', 'fjord.tabs', 'fjord.activeTab', 'fjordProvider', 'fjordLayout', 'fjordRecent']
  for (const [k, v] of Object.entries(window.preferences.read()))
    if (keys.includes(k)) localStorage.setItem(k, v)
  let previous = ''
  function flush() {
    const values = Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)])),
      current = JSON.stringify(values)
    if (current !== previous) {
      window.preferences.save(values)
      previous = current
    }
  }
  window.addEventListener('pagehide', flush)
  setInterval(flush, 750)
}
