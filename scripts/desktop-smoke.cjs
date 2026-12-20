const { _electron } = require('playwright-core')
const { mkdtemp, rm } = require('node:fs/promises'),
  { tmpdir } = require('node:os'),
  path = require('node:path')
const { git } = require('../engine.cjs')
async function run() {
  const root = await mkdtemp(path.join(tmpdir(), 'fjord-desktop-'))
  await git(root, ['init', '-b', 'main'])
  const headless = process.platform === 'linux' && !process.env.DISPLAY
  const profile = await mkdtemp(path.join(tmpdir(), 'fjord-profile-'))
  const launch = () =>
    _electron.launch({
      executablePath: process.env.FJORD_BINARY || require('electron'),
      args: [
        '--user-data-dir=' + profile,
        ...(headless ? ['--ozone-platform=headless', '--headless', '--disable-gpu', '--no-sandbox'] : []),
        ...(process.env.FJORD_BINARY ? [] : ['.']),
      ],
      timeout: 18000,
    })
  let app = await launch()
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => console.error('UI', e.message))
    await page.locator('[data-a=new]').last().click()
    await page.fill('dialog [name=root]', root)
    await page.click('dialog .primary')
    await page.waitForSelector('#scroll')
    console.log('PASS Electron opened repository')
    await page.evaluate(() =>
      window.workspaceEvents.listen(() => {
        window.eventSeen = true
      }),
    )
    await require('node:fs/promises').writeFile(path.join(root, 'event.txt'), 'hello')
    await page.waitForFunction(() => window.eventSeen)
    await page.waitForSelector('[data-a=working][data-v="event.txt"]')
    console.log('PASS native workspace notification')
    await page.locator('[data-a=settings]').first().click()
    await page.locator('[data-a=restoreTabs]').click()
    await page.waitForSelector('dialog [data-a=restoreTabs][aria-checked=true]')
    await page.keyboard.press('Escape')
    await page.locator('dialog').waitFor({ state: 'hidden' })
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({ response: 1 })
    })
    await page.click('[data-a=terminal]')
    await page.waitForSelector('[data-a=termTab]').catch(async (e) => {
      console.error(await page.locator('#toast').textContent())
      throw e
    })
    await page.keyboard.type('echo FJORD_OK')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.xterm-rows>div')].some((el) => el.textContent.trim() === 'FJORD_OK'),
    )
    await page.locator('#termGrip').press('ArrowUp')
    if ((await page.getAttribute('#termGrip', 'aria-valuenow')) !== '43')
      throw Error('terminal resizing failed')
    await page.locator('#termGrip').press('Home')
    await page.locator('#termGrip').press('Control+Shift+n')
    await page.locator('[data-a=termTab]').nth(1).waitFor()
    await page.keyboard.press('Control+PageUp')
    if (
      !(await page
        .locator('[data-a=termTab]')
        .first()
        .evaluate((el) => el.classList.contains('active')))
    )
      throw Error('terminal switch failed')
    const second = await mkdtemp(path.join(profile, 'other-'))
    await git(second, ['init', '-b', 'main'])
    await page.evaluate((folder) => openRoot('open', folder), second)
    if (await page.locator('#terminalPanel').isVisible()) throw Error('previous shell still active')
    await page.locator('#tabs .tab [data-a=open]').first().click()
    await page.waitForFunction(() => s.name.startsWith('fjord-desktop-'))
    await page.click('[data-a=terminal]')
    if ((await page.locator('[data-a=termTab]').count()) !== 2) throw Error('terminal tabs lost')
    await page.waitForFunction(
      () =>
        JSON.parse(window.preferences.read()['fjord.tabs'] || '[]').length === 2 &&
        JSON.parse(window.preferences.read()['fjord.activeTab'] || '""') === s.root,
    )
    console.log('PASS interactive terminal, shortcuts and repository switch')
    await page.waitForFunction(() => JSON.parse(window.preferences.read()['fjord.prefs'] || '{}').restore)
    await app.close()
    app = await launch()
    const again = await app.firstWindow()
    await again.waitForSelector('#scroll', { timeout: 8000 })
    await again.waitForFunction(() => s.name.startsWith('fjord-desktop-') && tabs.length === 2)
    console.log('PASS desktop session restore')
  } finally {
    await app.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 4 })
    await rm(root, { recursive: true, force: true })
  }
}
run().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
