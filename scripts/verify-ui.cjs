const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict')
const { git } = require('../engine.cjs'),
  { start } = require('../server.cjs')
const fs = require('node:fs/promises'),
  os = require('node:os'),
  path = require('node:path')
async function test() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fjord-ui-'))
  const repo = path.join(dir, 'Northwind')
  const { server, origin } = await start()
  let browser
  try {
    await git(dir, ['init', '-b', 'main', repo])
    const g = (...a) => git(repo, a),
      write = (n, t) => fs.writeFile(path.join(repo, n), t)
    await g('config', 'user.name', 'Polar')
    await g('config', 'user.email', 'polar@example.com')
    const subject = [
      'Initialize workspace',
      'Configure the release workflow',
      'Add repository picker',
      'Restore open tabs',
      'Introduce keyboard shortcuts',
      'Update color tokens',
      'Cache branch references',
      'Show line history',
      'Polish file comparisons',
      'Add navigation commands',
      'Save panel dimensions',
      'Add Korean translations',
      'Improve loading feedback',
      'Update the changelog',
      'Fix commit selection',
      'Add command palette',
      'Handle conflict markers',
      'Use new editor layout',
      'Add terminal sessions',
      'Update workspace settings',
      'Refresh repository views',
    ]
    for (const [i, msg] of subject.entries()) {
      if (i === 4) await g('switch', '-c', 'feature/history')
      if (i === 8) await g('switch', 'main')
      if (i === 11) await g('merge', '--no-ff', 'feature/history', '-m', 'Merge feature/history into main')
      if (i === 12) await g('tag', 'v0.1.0')
      if (i === 14) await g('switch', '-c', 'feature/editor')
      if (i === 18) await g('switch', 'main')
      const file = i === 0 ? 'app.js' : 'change-' + i + '.md'
      await write(file, i === 0 ? 'const panel = "graph"\n' : msg + '\n')
      await g('add', '.')
      await g(
        'commit',
        '--author=' + ['Polar', 'Mina', 'Evan', 'Robin'][i % 4] + ' <user@example.com>',
        '-m',
        msg,
      )
    }
    await g('merge', '--no-ff', 'feature/editor', '-m', 'Merge feature/editor into main')
    await g('branch', 'release/0.2', 'HEAD~2')
    await g('remote', 'add', 'origin', path.join(dir, 'local.git'))
    await g('update-ref', 'refs/remotes/origin/main', 'HEAD~1')
    await g('branch', '--set-upstream-to=origin/main', 'main')
    await write('README.md', '# Northwind\n')
    await g('add', 'README.md')
    await write('app.js', 'const panel = "history"\n')
    await fs.mkdir(path.join(repo, 'config'))
    await write('config/settings.json', '{}\n')
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || undefined,
      headless: true,
      args: ['--disable-gpu'],
    })
    const page = await browser.newPage({ viewport: { width: 1480, height: 900 } })
    page.setDefaultTimeout(5500)
    const errors = []
    page.on('pageerror', (e) => {
      errors.push(String(e))
      console.error(e)
    })
    const action = (a) => page.locator('[data-a="' + a + '"]').first(),
      click = (a) => action(a).click()
    const shot = async (n) => {
      if (process.env.SHOTS) {
        await fs.mkdir(process.env.SHOTS, { recursive: true })
        await page.mouse.move(1, 1)
        await page.screenshot({ path: path.join(process.env.SHOTS, n + '.png') })
      }
    }
    await page.goto(origin)
    await page.evaluate(() => document.fonts.ready)
    await shot('first-run')
    await page.waitForSelector('.recentArea .repoEmpty')
    await page.keyboard.press('Control+,')
    await page.click('[data-category="3"]')
    assert.match(await page.locator('#settingsBody').textContent(), /저장소를 열면/)
    await page.keyboard.press('Escape')
    await click('new')
    await page.fill('dialog [name=root]', repo)
    await page.click('dialog .primary')
    await action('commitRow').waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.locator('#tabs .brand').count(), 0)
    await page.waitForSelector('nav [data-a=push] .syncCount')
    await shot('workspace')
    const localRef = (name) => page.locator('aside [data-a=ref][data-v="heads/' + name + '"]')
    const graphRef = (name) => page.locator('#scroll .pill[data-v="heads/' + name + '"]')
    const onBranch = async (name) => {
      await page.waitForFunction((n) => s.branch === n && !waiting, name)
      assert.equal((await g('branch', '--show-current')).trim(), name)
    }
    await localRef('feature/editor').click()
    await page.waitForSelector('article [data-a=compare]')
    await onBranch('main')
    await localRef('feature/editor').dblclick()
    await onBranch('feature/editor')
    assert.ok(
      await action('wip')
        .first()
        .evaluate((b) => b.classList.contains('selected')),
    )
    await graphRef('main').dblclick()
    await onBranch('main')
    assert.equal(await fs.readFile(path.join(repo, 'app.js'), 'utf8'), 'const panel = "history"\n')
    await localRef('feature/editor').dragTo(localRef('main'))
    await page.waitForSelector('#menu [data-a=merge]')
    await page.click('#menu [data-a=compareRefs]')
    await page.waitForSelector('[data-a=back]')
    await click('back')
    await onBranch('main')
    await graphRef('feature/editor').click({ button: 'right' })
    await page.waitForSelector('#menu [data-a=switch]')
    await shot('branch-menu')
    await page.keyboard.press('Escape')
    await page.click('nav [data-a=branchPicker]')
    await page.fill('#findOption', 'feature/editor')
    await shot('picker')
    await page.keyboard.press('Enter')
    await onBranch('feature/editor')
    await page.locator('aside [data-v="remotes/origin/main"][data-a=ref]').dblclick()
    await onBranch('main')
    await page.fill('#search', 'Update')
    await page.keyboard.press('Enter')
    await page.waitForSelector('#scroll .selected mark')
    assert.equal(await page.inputValue('#search'), 'Update')
    await shot('search')
    await click('contextMatches')
    await page.waitForSelector('#scroll .contextRow')
    await page.waitForSelector('#toast', { state: 'hidden' })
    await shot('context-search')
    await click('contextMatches')
    assert.equal(await page.locator('#scroll .contextRow').count(), 0)
    const initialMatch = await page.locator('#scroll .selected').getAttribute('data-v')
    await click('nextMatch')
    await page.waitForFunction((id) => selected !== id, initialMatch)
    await click('prevMatch')
    await page.waitForFunction((id) => selected === id, initialMatch)
    await page.focus('#search')

    await page.keyboard.press('Escape')
    await click('wip')
    await localRef('feature/editor').hover()
    await page.click('aside [data-a=solo][data-v="heads/feature/editor"]')
    await page.waitForSelector('.searchReview')
    await localRef('feature/history').hover()
    await page.click('aside [data-a=solo][data-v="heads/feature/history"]')
    assert.equal(await page.locator('aside [data-a=solo][aria-pressed=true]').count(), 2)
    assert.equal(await page.locator('#scroll .pill[data-a=ref]').count(), 2)
    await shot('multi-solo')
    await click('clearGraphFilters')
    const remoteHeader = page.locator('aside details[data-key="원격"] summary')
    await remoteHeader.click({ button: 'right' })
    await page.waitForSelector('#menu [data-a=refGroup]')
    await shot('remote-section')
    await page.locator('#menu [data-a=refGroup]').filter({ hasText: '모두 숨기기' }).click()
    await page.waitForSelector('aside .mutedRef')
    await remoteHeader.press('Shift+F10')
    await page.locator('#menu [data-a=refGroup]').filter({ hasText: '모두 표시' }).click()
    assert.equal(await page.locator('aside .mutedRef').count(), 0)
    await remoteHeader.click()
    await page.keyboard.press('Control+Alt+f')
    await page.keyboard.type('origin:mai')
    assert.equal(await page.locator('aside [data-a=ref]:visible').count(), 1)
    await page.fill('#filter', 'origin/missing')
    await page.waitForSelector('#noRefs')
    await page.keyboard.press('Escape')
    assert.equal(await remoteHeader.evaluate((el) => el.parentNode.open), false)
    await remoteHeader.click()
    console.log('PASS multiple Solo, section context menu, filtered remotes and collapse restoration')
    await localRef('main').hover()
    console.log(
      'PASS single-click preview, sidebar and graph double-click, upstream tracking, picker and search',
    )
    // Exercise real renderers with isolated provider data. Never write to a remote service.
    const fixtures = {
      account: { login: 'polar', name: 'Polar' },
      stacks: [1, 2, 3].map((n) => ({
        number: n,
        headRefName: 'feature/' + n,
        baseRefName: n === 1 ? 'develop' : 'feature/' + (n - 1),
        title: 'Review stack ' + n,
      })),
      releaseNotes: {
        body: (await fs.readFile(path.join(__dirname, '../RC6.md'), 'utf8')) + '\n<img src=x>',
      },
      updates: {
        version: '0.3.0-rc.6',
        releases: [6, 5, 4, 3, 2, 1].map((n) => ({
          tagName: 'v0.3.0-rc.' + n,
          publishedAt: '2026-12-20',
          isPrerelease: true,
        })),
      },
      feedHead: '2'.repeat(40),
      feed: [
        {
          id: '1'.repeat(40),
          kind: 'status',
          author: 'Polar',
          title: 'Review changes',
          date: '2026-12-20',
          body: 'demo',
        },
      ],
      plan: ['첫 번째 변경', '두 번째 변경', '세 번째 변경'].map((title, i) => ({
        title,
        id: String(i).repeat(40),
        action: 'pick',
      })),
    }
    const mockDialogs = (route) => {
      const { op, kind, role, skip } = route.request().postDataJSON()
      if (op === 'feed')
        return route.fulfill({
          json: {
            result: {
              entries: skip ? [{ ...fixtures.feed[0], title: 'Older entry' }] : fixtures.feed,
              more: !skip,
            },
          },
        })
      if (op === 'membershipRead')
        return route.fulfill({ json: { result: { actor: 'Fjord-Admin', role: 'maintainer' } } })
      if (op === 'membershipChange') {
        const data = route.request().postDataJSON()
        assert.equal(data.team, 'desktop')
        assert.equal(data.confirmed, 'Polar')
        assert.equal(data.role, 'member')
        return route.fulfill({ json: { result: { actor: 'Fjord-Admin', role: 'member' } } })
      }
      if (op === 'directory')
        return route.fulfill({
          json: {
            result: {
              orgs: [
                { name: 'Northwind', role: 'admin' },
                { name: 'Studio', role: 'member' },
              ],
              teams: [{ name: 'Desktop', slug: 'desktop', privacy: 'closed' }],
              members: [{ name: 'Polar', type: 'User', role }],
              people: [{ name: 'Robin', type: 'User' }],
            }[kind],
          },
        })
      if (Object.hasOwn(fixtures, op)) return route.fulfill({ json: { result: fixtures[op] } })
      return route.continue()
    }
    await page.route('**/api', mockDialogs)
    await page.setViewportSize({ width: 960, height: 620 })
    const checkModal = async (name) => {
      const box = page.locator('dialog[open]')
      await box.waitFor()
      const problems = await box.evaluate((d) => {
        const r = d.getBoundingClientRect()
        return [
          d.scrollWidth > d.clientWidth + 1,
          r.left < 0 || r.right > innerWidth,
          r.top < 0 || r.bottom > innerHeight,
          Array.from(d.querySelectorAll('button:not([hidden])')).some(
            (b) => b.getBoundingClientRect().right > r.right + 1,
          ),
        ]
      })
      assert.deepEqual(problems, [false, false, false, false], name + ' ' + problems)
      if (process.env.SHOTS) await box.screenshot({ path: path.join(process.env.SHOTS, name + '.png') })
    }
    for (const theme of ['dark', 'light']) {
      await page.evaluate((light) => document.body.classList.toggle('light', light), theme === 'light')
      for (const name of [
        'palette',
        'keys',
        'shortcuts',
        'diagnostics',
        'version',
        'template',
        'importPatch',
        'importGroup',
        'sparse',
        'settings',
        'accountCenter',
        'orgs',
        'prStacks',
        'checkUpdate',
        'hooks',
        'edit',
        'rewrite',
        'writeReview',
        'exchange',
        'shareStatus',
        'team',
        'clone',
        'branch',
        'binary',
        'editHook',
        'longTitle',
        'image',
      ]) {
        await page.evaluate(
          (name) => {
            if (name === 'edit') return editor('app.js')
            if (name === 'rewrite') return rebasePlan(s.head)
            if (name === 'longTitle') return simple('src/'.repeat(80) + 'example.js', 'A'.repeat(400))
            if (name === 'image')
              return modal(
                'Image',
                '<div class="images"><div><h3>HEAD</h3><img src="mark.png"></div><div><h3>작업 폴더</h3><img src="mark.png"></div></div>',
                true,
              )
            if (name === 'binary') return binaryView('app.js', 'working')
            if (name === 'exchange') {
              pref.channels = { [s.root]: { remote: 'origin', channel: 'team' } }
            }
            void act(name)
          },
          name === 'editHook' ? 'hooks' : name,
        )
        if (name === 'editHook') await page.locator('dialog [data-a=editHook]').first().click()
        if (name === 'editHook') await page.waitForSelector('#writeHook')
        if (name === 'orgs') await page.waitForSelector('#directoryRows [data-kind=teams]')
        if (name === 'accountCenter') {
          await page.click('#refreshAccounts')
          await page.waitForSelector('#GitHubState.connected')
        }
        if (name === 'writeReview') {
          await page.fill('dialog [name=base]', 'feature/3')
          await page.waitForFunction(() =>
            document.querySelector('.stackPreview')?.textContent.includes('#3'),
          )
          await page.check('dialog [name=draft]')
        }
        if (name === 'checkUpdate') await page.waitForSelector('dialog [data-a=copy]')
        if (name === 'exchange') {
          await page.waitForSelector('#feed .choice')
          await page.fill('#feedSearch', 'absent')
          assert.equal(await page.locator('#feed .choice').count(), 0)
          await page.fill('#feedSearch', 'polar')
          await page.selectOption('#feedKind', 'status')
          assert.equal(await page.locator('#feed .choice').count(), 1)
          await page.click('#feedMore')
          await page.waitForSelector('#feedMore', { state: 'hidden' })
          assert.match(await page.innerText('#feed'), /Older entry/)
          await page.check('#feedAlert')
          await page.click('#feedWatch')
          await page.waitForSelector('#feedWatch[aria-pressed=true]')
        }
        await checkModal('audit-' + theme + '-' + name)
        if (name === 'keys') {
          await page.focus('#keyScope')
          await page.keyboard.press('Control+f')
          assert.equal(await page.evaluate(() => document.activeElement.id), 'keySearch')
          await page.fill(
            '#keySearch',
            await page.evaluate(() => (isAppleKeyboard ? 'Cmd + Shift + T' : 'Ctrl + Shift + T')),
          )
          assert.equal(await page.locator('#keyRows tr').count(), 1)
          await page.keyboard.press('Escape')
          assert.ok((await page.locator('#keyRows kbd').count()) > 40)
          await page.selectOption('#keyScope', '터미널')
          assert.equal(await page.locator('#keyRows tr').count(), 5)
        }
        if (name === 'shortcuts') {
          await page.click('[data-edit=palette]')
          await page.fill('.keyEdit input', 'q')
          await page.keyboard.press('Enter')
          await page.waitForSelector('[data-edit=palette] kbd')
          await page.click('[data-edit=search]')
          await page.fill('.keyEdit input', 'q')
          await page.keyboard.press('Enter')
          await page.waitForSelector('.keyEdit [role=alert]:not(:empty)')
          await page.keyboard.press('Escape')
          await page.click('[data-edit=palette]')
          await page.getByRole('button', { name: '해제', exact: true }).click()
          await page.click('[data-edit=palette]')
          await page.keyboard.press('Control+Shift+F')
          await page.keyboard.press('Enter')
          await page.waitForSelector('.keyEdit [role=alert]:not(:empty)')
          await page.keyboard.press('Alt+Shift+9')
          await checkModal('key-record-' + theme)
          await page.keyboard.press('Enter')
          await page.waitForSelector('[data-edit=palette] kbd')
          await page.keyboard.press('Escape')
          await page.keyboard.press('Alt+Shift+9')
          await page.waitForSelector('#findOption')
          await page.keyboard.press('Escape')
          await page.evaluate(() => act('shortcuts'))
          await page.click('[data-edit=palette]')
          await page.getByRole('button', { name: '해제', exact: true }).click()
        }
        if (name === 'checkUpdate') {
          assert.equal(await page.locator('#releaseRows tr').count(), 6)
          await page.locator('.readNotes').first().click()
          await page.waitForSelector('.noteDetail table')
          assert.equal(await page.locator('.noteDetail img').count(), 0)
          await checkModal('notes-' + theme)
          await page.locator('.readNotes').first().click()
          assert.equal(await page.locator('.noteDetail').count(), 0)
          await page.selectOption('#releaseChannel', 'stable')
          await page.waitForSelector('#releaseRows .emptyRef')
          await page.click('dialog [data-a=settingsSection]')
          await page.waitForSelector('[data-category="5"][aria-pressed=true]')
        }
        if (name === 'rewrite') {
          await page.locator('#steps select').first().selectOption('squash')
          assert.ok(await page.isDisabled('#rewriteNow'))
          await page.locator('#steps select').first().press('Alt+ArrowDown')
          assert.ok(await page.isEnabled('#rewriteNow'))
          await page.click('#planReset')
          assert.equal(await page.locator('#steps select').first().inputValue(), 'pick')
          assert.ok(await page.isDisabled('#rewriteNow'))
        }
        if (name === 'orgs') {
          await page.fill('#directoryQuery', 'north')
          assert.equal(await page.locator('#directoryRows tbody tr').count(), 1)
          await page.click('[data-kind=teams]')
          await page.click('[data-kind=members]')
          await page.waitForSelector('#directoryRows [data-a=copy]')
          assert.match(await page.innerText('#directoryRows'), /Polar/)
          await page.selectOption('#directoryRole', 'maintainer')
          await page.waitForSelector('#directoryRows [data-a=copy]')
          assert.match(await page.innerText('#directoryRows'), /팀 관리자/)
          await page.click('#directoryRows [data-kind=changeRole]')
          await page.fill('.membershipEditor input', 'wrong')
          assert.ok(await page.isDisabled('#roleApply'))
          await page.fill('.membershipEditor input', 'Polar')
          await checkModal('team-role-' + theme)
          await page.click('#roleApply')
          await page.waitForSelector('#directoryRows [data-a=copy]')
          await checkModal('roles-' + theme)
          await page.keyboard.press('Escape')
          await page.waitForSelector('[data-kind=members]')
          await page.keyboard.press('Escape')
          await page.waitForSelector('[data-kind=people]')
        }
        if (name === 'palette') {
          await page.selectOption('#commandScope', '파일')
          await page.fill('#findOption', 'app.js')
          await page.waitForSelector('#choices [data-a=edit][data-v="app.js"]')
          await page.selectOption('#commandScope', '브랜치')
          await page.fill('#findOption', 'feature')
          await page.waitForSelector('#choices [data-a=activateRef]')
          await checkModal('palette-branches-' + theme)
          assert.ok(
            await page
              .locator('.commandResults .choice')
              .first()
              .evaluate((b) => b.offsetHeight <= 50),
          )
          await page.keyboard.press('Escape')
          await page.fill('#findOption', 'nomatch123')
          await page.waitForSelector('.emptyOptions')
          await page.keyboard.press('Escape')
          await page.keyboard.press('ArrowDown')
          assert.equal(await page.evaluate(() => document.activeElement.dataset.a), 'new')
        }
        await page.keyboard.press('Escape')
        await page.waitForSelector('dialog', { state: 'hidden' })
        if (name === 'exchange') {
          await page.evaluate(() => pollFeedAlert())
          await page.waitForSelector('aside .hasFeedUpdate')
          await page.click('aside [data-a=exchange]')
          await page.waitForSelector('#feed .choice')
          assert.equal(await page.locator('aside .hasFeedUpdate').count(), 0)
          await page.uncheck('#feedAlert')
          await page.keyboard.press('Escape')
        }
      }
    }
    await page.unroute('**/api', mockDialogs)
    await page.evaluate(() => {
      delete pref.channels[s.root]
      document.body.classList.remove('light')
    })
    await page.setViewportSize({ width: 1480, height: 900 })
    console.log('PASS 27 dialog flows in dark and light themes at 960x620')

    const mockHosting = async (route) => {
      const data = route.request().postDataJSON()
      if (data.op !== 'hosting') return route.continue()
      const result =
        data.kind === 'reviews' ? [{ id: 31, title: 'Improve repository search', author: 'Polar' }] : []
      return route.fulfill({
        json:
          mode === 'offline' || (mode === 'partial' && data.kind === 'issues')
            ? { error: 'gh CLI를 설치하고 로그인하세요.' }
            : { result },
      })
    }
    let mode = 'offline'
    await page.route('**/api', mockHosting)
    await click('launch')
    await page.waitForSelector('.launchNotice')
    assert.equal(await page.getByText('gh CLI를 설치하고 로그인하세요.').count(), 1)
    assert.ok(await page.isHidden('#launchFilter'))
    const captureLaunch = async (name) => {
      if (process.env.SHOTS)
        await page.locator('dialog').screenshot({ path: path.join(process.env.SHOTS, name + '.png') })
    }
    await captureLaunch('launch-offline')
    mode = 'partial'
    await page.click('dialog [data-a=launch]')
    await page.waitForSelector('#launchItems .choice')
    assert.equal(await page.locator('.launchNotice').count(), 1)
    mode = 'online'
    await page.click('dialog [data-a=launch]')
    await page.waitForSelector('#launchItems .choice')
    await page.setViewportSize({ width: 960, height: 620 })
    const spacingLaunch = await page.evaluate(() => {
      const rect = (q) => document.querySelector(q).getBoundingClientRect()
      const input = rect('#launchFilter'),
        tools = rect('.modalTools')
      return [
        input.top - tools.bottom,
        rect('#launchItems').top - input.bottom,
        rect('#launchItems h4').left - input.left,
        rect('#launchItems p').left - input.left,
        rect('dialog').bottom <= innerHeight,
      ]
    })
    assert.deepEqual(spacingLaunch, [20, 20, 0, 0, true])
    await captureLaunch('launch')
    await page.fill('#launchFilter', '#31')
    assert.equal(await page.locator('#launchItems .choice').count(), 1)
    await page.fill('#launchFilter', 'absent')
    assert.equal(await page.locator('#launchItems .choice').count(), 0)
    await page.click('dialog [data-a=cancel]')
    await page.unroute('**/api', mockHosting)
    await page.setViewportSize({ width: 1480, height: 900 })
    console.log('PASS Launchpad offline, retry, partial results, spacing and filtering')
    await click('exchange')
    await page.fill('[name=remote]', 'origin')
    await page.locator('[name=channel]').focus()
    await shot('team-form')
    if (process.env.SHOTS)
      await page.locator('dialog').screenshot({ path: path.join(process.env.SHOTS, 'channel.png') })
    const spacing = await page.evaluate(() => {
      const form = document.querySelector('dialog form')
      return [
        getComputedStyle(form).gap,
        getComputedStyle(form.querySelector('label')).gap,
        getComputedStyle(form.parentNode).padding,
        form.querySelector('input').offsetHeight,
        form.querySelector('.primary').offsetWidth,
      ]
    })
    assert.deepEqual(spacing.slice(0, 3), ['20px', '8px', '24px'])
    assert.ok(spacing[3] >= 40 && spacing[4] >= 84)
    await page.setViewportSize({ width: 1024, height: 660 })
    assert.ok(
      await page
        .locator('dialog')
        .evaluate(
          (d) =>
            d.scrollWidth <= d.clientWidth &&
            d.scrollHeight <= d.clientHeight &&
            d.querySelector('.primary').getBoundingClientRect().bottom < innerHeight,
        ),
    )
    await page.setViewportSize({ width: 1480, height: 900 })
    await page.keyboard.press('Escape')
    await page.click('#tabs > [data-a=home]')
    await page.waitForSelector('#repoSearch')
    await shot('home')
    await page.click('#repoResults [data-a=favorite]')
    await click('homeSection')
    await page.click('[data-a=homeSection][data-v=stars]')
    assert.equal(await page.locator('#repoResults [data-a=open]').count(), 1)
    if (process.env.SHOTS) await page.locator('#toast').waitFor({ state: 'hidden' })
    await shot('repositories')
    await page.fill('#repoSearch', 'main')
    assert.equal(await page.locator('.repoState').count(), 1)
    await click('createGroup')
    await page.fill('[name=group]', 'Team')
    await page.click('dialog .primary')
    await click('groupMenu')
    await click('addMember')
    await click('joinGroup')
    await click('groupMenu')
    await click('renameGroup')
    await page.fill('[name=group]', 'Team 2')
    await page.click('dialog .primary')
    await page.waitForSelector('[data-v="group/Team 2"]')
    await click('repoOptions')
    await click('removeMember')
    await page.waitForSelector('.repoEmpty')
    await click('groupMenu')
    page.once('dialog', (d) => d.accept())
    await click('removeGroup')
    await page.waitForSelector('[data-v="group/Team 2"]', { state: 'detached' })
    await page.waitForSelector('.repoState')
    console.log('PASS branch search, tracking counts and group lifecycle')
    await page.fill('#repoSearch', 'missing-example')
    assert.equal(await page.locator('#repoResults [data-a=open]').count(), 0)
    await page.keyboard.press('Control+Alt+f')
    await page.fill('#repoSearch', 'northwind')
    await page.keyboard.press('Enter')
    await action('commitRow').waitFor()
    await page.keyboard.press('Control+t')
    await page.waitForSelector('#repoSearch')
    await page.keyboard.press('Control+w')
    await action('commitRow').waitFor()
    console.log('PASS new tab, favorites, repository search, tab return and form spacing')

    assert.equal(await action('undo').isDisabled(), true)
    assert.equal(await action('commit').isDisabled(), true)
    await page.locator('aside [data-a=ref][data-v="heads/feature/editor"]').hover()
    await page.waitForSelector('.row.unrelated')
    await page.waitForTimeout(150)
    await page.screenshot({ path: path.join(process.env.SHOTS || dir, 'ancestry.png') })
    await click('authorFilter')
    await page.fill('#findOption', 'Mina')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.waitForSelector('dialog', { state: 'hidden' })
    const authors = await page.locator('#scroll .author .ell').allTextContents()
    assert.ok(authors.length && authors.every((a) => a === 'Mina'))
    await click('authorFilter')
    await click('pickAuthor')
    await page.locator('#stageGrip').press('ArrowUp')
    assert.equal(await page.getAttribute('#stageGrip', 'aria-valuenow'), '45')
    await page.locator('#stageGrip').press('Home')
    await write('watch-check.txt', 'test')
    await page.evaluate(() => checkWorkspace())
    await page.locator('[data-a=working][data-v="watch-check.txt"]').waitFor()
    await fs.unlink(path.join(repo, 'watch-check.txt'))
    await page.evaluate(() => checkWorkspace())
    await page.locator('[data-a=working][data-v="watch-check.txt"]').waitFor({ state: 'detached' })
    console.log('PASS external updates, branch hover, keyboard filters, commit controls and divider')

    await click('settings')
    await page.fill('#findOption', 'SSH')
    assert.equal(await action('ssh').count(), 1)
    await page.keyboard.press('Escape')
    await page.click('[data-category="2"]')
    await click('chooseCLI')
    await click('addCLI')
    await page.fill('dialog [name=label]', 'Testing')
    await page.click('dialog .primary')
    await page.waitForSelector('[data-a=chooseCLI]')
    assert.match(await action('chooseCLI').textContent(), /Testing/)
    await click('chooseCLI')
    await click('bindCLI')
    await page.keyboard.press('Escape')
    const headId = (await g('rev-parse', 'HEAD')).trim()
    await page.evaluate((id) => {
      const data = new DataTransfer()
      data.setData('text/plain', 'fjord://commit/' + id)
      document
        .querySelector('#search')
        .dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true }))
    }, headId)
    await action('compare').waitFor()
    assert.equal(await page.locator('#scroll .selected').getAttribute('data-v'), headId)
    await click('wip')
    await page.keyboard.press('Control+Shift+f')
    await page.waitForSelector('.historyResults button')
    await page.fill('.historyForm [name=author]', 'user@example.com')
    await page.fill('.historyForm [name=path]', 'change-1.md')
    await page.keyboard.press('Enter')
    await page.waitForSelector('.historyResults button')
    assert.equal(await page.locator('.historyResults button').count(), 1)
    await page.fill('.historyForm [name=path]', '')
    await page.keyboard.press('Enter')
    await page.waitForSelector('.historyResults button')
    await checkModal('advanced-history')
    const previousSize = page.viewportSize()
    await page.setViewportSize({ width: 960, height: 620 })
    await checkModal('history-small')
    await page.setViewportSize(previousSize)
    await page.focus('.historyForm [name=term]')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await action('compare').waitFor()
    await click('wip')
    await click('fileTree')
    await page.locator('article .folder summary').waitFor()
    await page.fill('#fileQuery', 'settings')
    assert.equal(await page.locator('[data-a=working]').count(), 1)
    assert.equal(await action('stageAll').isDisabled(), true)
    await page.fill('#fileQuery', '')
    assert.ok((await page.locator('article .folder .file .ell').boundingBox()).width > 55)
    await shot('tree')
    await page.click('.treeSwitch')
    await page.waitForSelector('article .folder:not([open])')
    await page.click('.treeSwitch')
    await page.locator('article .folder summary').click({ button: 'right' })
    await page.waitForSelector('#menu [data-a=selectFolder]')
    await page.waitForSelector('#toast', { state: 'hidden' })
    await shot('tree-menu')
    await page.click('#menu [data-a=stageFolder]')
    await page.waitForSelector('article [data-a=cached][data-v="config/settings.json"]')
    await page.click('article [data-side=cached] summary button')
    await page.click('#menu [data-a=stageFolder]')
    await page.waitForSelector('article [data-a=working][data-v="config/settings.json"]')
    console.log('PASS search stepping, scoped history, keyboard navigation, folder staging and unstaging')
    await click('fileList')
    await page.fill('#search', 'Merge feature/editor')
    await page.locator('.expandPath').first().click()
    const choices = page.locator('dialog [data-a=showParents]')
    assert.equal(await choices.count(), 3)
    const second = (await g('rev-parse', 'HEAD^2')).trim()
    await choices.nth(1).click()
    assert.equal(await page.locator('[data-a=commitRow]').count(), 2)
    assert.equal(await page.locator('[data-a=commitRow][data-v="' + second + '"]').count(), 1)
    await click('collapsePaths')
    await page.locator('.expandPath').first().click()
    await choices.last().click()
    assert.equal(await page.locator('[data-a=commitRow]').count(), 3)
    console.log('PASS select one merge parent or expand both')
    await click('collapsePaths')
    await page.fill('#search', '')
    for (const width of [960, 1080, 1280, 1480]) {
      await page.setViewportSize({ width, height: width < 1100 ? 660 : 900 })
      const issues = await page.evaluate(() =>
        [...document.querySelectorAll('nav,article,.fileControls,article .bar,article .editor,aside summary')]
          .filter((el) => el.scrollWidth > el.clientWidth + 2)
          .map((el) => el.tagName + ' ' + el.className + ' ' + (el.scrollWidth - el.clientWidth)),
      )
      assert.deepEqual(issues, [], String(width) + 'px layout ' + issues.join(','))
    }
    await click('settings')
    await shot('preferences')
    if (process.env.SHOTS)
      await page.locator('dialog').screenshot({ path: path.join(process.env.SHOTS, 'settings.png') })
    await page.setViewportSize({ width: 960, height: 660 })
    await page.fill('#findOption', '변경 감지')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Space')
    assert.equal(await page.locator('dialog [data-a=toggleWatch]').getAttribute('aria-checked'), 'false')
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowUp')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'findOption')
    await page.keyboard.press('Escape')
    assert.ok(
      await page
        .locator('dialog')
        .evaluate((d) => d.scrollHeight <= d.clientHeight && d.scrollWidth <= d.clientWidth),
    )
    await page.setViewportSize({ width: 1480, height: 900 })
    await click('density')
    await page.locator('[data-a=setDensity][data-v="24"]').click()
    assert.equal((await action('commitRow').boundingBox()).height, 24)
    await click('settings')
    await click('density')
    await page.locator('[data-a=setDensity][data-v="28"]').click()
    await click('settings')
    await click('theme')
    assert.equal(await page.locator('dialog [data-a=theme]').getAttribute('aria-checked'), 'true')
    await page.keyboard.press('Escape')
    await shot('light')
    await page.keyboard.press('Control+,')
    await click('theme')
    await page.keyboard.press('Escape')
    await page.fill('#message', 'Verify commit composition')
    await page.fill('#description', '본문 확인')
    await page.locator('[data-col="3"]').click({ button: 'right' })
    await page.locator('[data-a=toggleColumn][data-v="3"]').click()
    assert.equal(await page.locator('[data-col="3"]').isVisible(), false)
    await page.locator('[data-col="2"]').click({ button: 'right' })
    await click('resetColumns')
    await page.locator('[data-col="3"]').waitFor()
    assert.equal(
      await page.locator('summary').evaluateAll((a) => a.every((e) => e.scrollHeight <= e.clientHeight + 1)),
      true,
    )
    await click('commitRow')
    await action('compare').waitFor()
    await shot('detail')
    await click('wip')
    assert.equal(await page.inputValue('#message'), 'Verify commit composition')
    assert.equal(await page.inputValue('#description'), '본문 확인')
    await click('commit')
    await page.waitForFunction(() => document.querySelector('#message')?.value === '')
    assert.equal((await g('log', '-1', '--format=%B')).trim(), 'Verify commit composition\n\n본문 확인')
    console.log('PASS hide/reset columns, commit draft and contents')
    await click('working')
    await action('hunk').waitFor()
    await click('diffCharset')
    await page.locator('[data-a=decodeDiff][data-v=utf8]').click()
    await click('split')
    await page.waitForSelector('.split')
    await shot('diff')
    assert.ok(
      await page.evaluate(() => {
        const demo = splitDiff('@@ -1,1 +1,0 @@\n-moved unique line\n@@ -7,0 +7,1 @@\n+moved unique line')
        document.body.append(demo)
        const cells = demo.querySelectorAll('.movedLine')
        cells[0]?.click()
        const ok = cells.length === 2 && document.activeElement === cells[1]
        demo.remove()
        return ok
      }),
    )
    await click('findDiff')
    await page.fill('[name=q]', 'history')
    await page.click('dialog .primary')
    await page.waitForSelector('.split .hit')
    await click('nextChange')
    await click('prevChange')
    await click('split')
    await click('annotateDiff')
    await page.waitForSelector('.wordChange')
    await click('back')
    await action('ref').click({ button: 'right' })
    await page.waitForSelector('#menu [data-a=predict]')
    await page.keyboard.press('Escape')
    await click('settings')
    await page.waitForSelector('#findOption')
    await page.keyboard.press('Escape')
    await click('files')
    await page.waitForSelector('[data-a=edit]')
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 1080, height: 720 })
    await shot('compact')
    await page.setViewportSize({ width: 1480, height: 900 })
    const linked = path.join(dir, '연결 작업')
    const other = path.join(dir, 'second tree')
    await g('worktree', 'add', linked, 'feature/history')
    await click('refresh')
    await page.locator('[data-a=tree]').nth(1).waitFor({ state: 'attached' })
    await page.evaluate(() => act('treeGroup'))
    const tabCount = () => page.locator('#tabs .tab').count()
    assert.equal(await tabCount(), 2)
    await g('worktree', 'add', other, 'feature/editor')
    await click('refresh')
    await page.locator('#tabs .tab').nth(2).waitFor()
    assert.equal(await tabCount(), 3)
    await page.waitForSelector('#tabs .treeHandle')
    await shot('worktree-tabs')
    await page.locator('#tabs .treeHandle').click({ button: 'right' })
    await page.waitForSelector('[data-a=closeFamily]')
    await page.keyboard.press('Escape')
    await page.locator('#tabs .tab').nth(0).click({ button: 'right' })
    await click('closeSiblings')
    assert.equal(await tabCount(), 1)
    await page.keyboard.press('Control+Shift+t')
    await page.waitForFunction(() => tabs.length === 3)
    await page.locator('#tabs .tab [data-a=open]').first().click()
    await page.waitForFunction(() => s.name === 'Northwind')
    await g('worktree', 'remove', linked)
    await click('refresh')
    await page.locator('#tabs .tab').nth(2).waitFor({ state: 'detached' })
    assert.equal(await tabCount(), 2)
    await g('worktree', 'remove', other)
    await click('refresh')
    await page.locator('#tabs .tab').nth(1).waitFor({ state: 'detached' })
    assert.equal(await tabCount(), 1)
    console.log('PASS auto-update worktree tabs including non-ASCII paths')
    await g('reset', '--hard', 'HEAD')
    const originalLines = Array.from({ length: 15 }, (_, i) => 'shared ' + i).join('\n')
    await write('README.md', 'original first\n' + originalLines + '\noriginal last\n')
    await g('commit', '-am', 'prepare two conflicts')
    await g('switch', '-c', 'fix/navigation')
    await write('app.js', 'const panel = "incoming"\n')
    const common = Array.from({ length: 15 }, (_, i) => 'shared ' + i).join('\n')
    await write('README.md', 'incoming first\n' + common + '\nincoming last\n')
    await g('commit', '-am', 'Incoming changes')
    await g('switch', 'main')
    await write('app.js', 'const panel = "local"\n')
    await write('README.md', 'local first\n' + common + '\nlocal last\n')
    await g('commit', '-am', 'Local changes')
    await click('refresh')
    await page.waitForFunction(
      () => !waiting && s.log.some((c) => c.id === s.head && c.title === 'Local changes'),
    )
    await page.evaluate(() => go('predictMany'))
    await page.waitForSelector('#forecastRows [data-a=forecastFile]')
    await page.click('#forecastOnly')
    await page.fill('#forecastQuery', 'README')
    await page.check('#forecastRows [data-follow="refs/heads/fix/navigation"]')
    await page.waitForSelector('aside [data-key="heads/fix/navigation"] .forecastBadge.danger', {
      state: 'attached',
    })
    await checkModal('forecast')
    await page.locator('#forecastRows [data-a=forecastFile]').filter({ hasText: 'README' }).first().click()
    await page.waitForSelector('#center pre')
    assert.ok(!(await page.innerText('#center pre')).includes('app.js'))
    await click('back')
    const previousFix = (await g('rev-parse', 'fix/navigation')).trim()
    await g('branch', '-f', 'fix/navigation', 'HEAD')
    await page.evaluate(() => refresh())
    await page.waitForSelector('aside [data-key="heads/fix/navigation"] .forecastBadge:not(.danger)', {
      state: 'attached',
    })
    assert.equal(await page.textContent('aside [data-key="heads/fix/navigation"] .forecastBadge'), '✓')
    await g('branch', '-f', 'fix/navigation', previousFix)
    await git(repo, ['merge', 'fix/navigation'], '', [1])
    await write('safe-stage.txt', 'only safe')
    await click('refresh')
    await action('continue').waitFor()
    assert.ok(await page.isDisabled('article [data-a=continue]'))
    await page.click('article [data-a=stageAll]')
    await page.waitForSelector('article [data-a=cached][data-v="safe-stage.txt"]')
    assert.ok((await g('ls-files', '-u')).includes('app.js'))
    await page.waitForSelector('#toast', { state: 'hidden' })
    await shot('conflict-panel')
    await page.locator('[data-a=working][data-v="app.js"]').click()
    await page.waitForSelector('#mergeOut')
    await shot('conflict')
    await page.setViewportSize({ width: 960, height: 620 })
    await checkModal('conflict-small')
    assert.ok(
      await page.locator('#resolve').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
    )
    await page.evaluate(() => document.body.classList.add('light'))
    await checkModal('conflict-light')
    assert.ok(await page.isDisabled('#resolve'))
    await page.locator('.mergeLines input').last().check()
    await page.click('#applyLines')
    assert.equal(await page.inputValue('#mergeOut'), 'const panel = "incoming"\n')
    await page.keyboard.press('Control+z')
    assert.ok(await page.isDisabled('#resolve'))
    await page.click('#redoMerge')
    assert.ok(await page.isEnabled('#resolve'))
    await page.keyboard.press('Escape')
    await page.locator('[data-a=working][data-v="app.js"]').click()
    await page.waitForSelector('#mergeOut')
    assert.equal(await page.inputValue('#mergeOut'), 'const panel = "incoming"\n')
    await page.click('#resolveNext')
    await page.waitForFunction(() => document.querySelector('#mergePosition')?.textContent === '1 / 2')
    await page.keyboard.press('F7')
    assert.equal(await page.innerText('#mergePosition'), '2 / 2')
    await page.click('[data-block=reverse]')
    await page.click('[data-block=theirs]')
    await page.click('#resolve')
    await page.waitForFunction(() => !waiting && !s.changes.some((f) => f.conflict))
    assert.equal(await g('show', ':README.md'), 'incoming first\n' + common + '\nincoming last\nlocal last\n')
    console.log('PASS per-line conflict resolution, undo, draft restore, F7, reverse order and next file')
    await page.locator('[data-a=cached][data-v="app.js"]').waitFor()
    assert.equal(await g('show', ':app.js'), 'const panel = "incoming"\n')
    const clean = path.join(dir, 'Clean')
    await git(dir, ['clone', repo, clean])
    await page.evaluate((root) => openRoot('open', root), clean)
    await page.locator('aside [data-a=ref][data-v="remotes/origin/feature/editor"]').dblclick()
    await page.waitForFunction(() => s.branch === 'feature/editor' && selected === s.head && !waiting)
    assert.equal(
      (await git(clean, ['rev-parse', '--abbrev-ref', '@{upstream}'])).trim(),
      'origin/feature/editor',
    )
    await localRef('main').press('Enter')
    await page.waitForFunction(() => s.branch === 'main' && selected === s.head && !waiting)
    await git(clean, ['worktree', 'add', path.join(dir, 'linked-clean'), 'feature/editor'])
    await page.evaluate(() => refresh())
    await localRef('feature/editor').dblclick()
    await page.waitForFunction(() => s.name === 'linked-clean' && selected === s.head)
    assert.equal((await git(clean, ['branch', '--show-current'])).trim(), 'main')
    console.log('PASS remote checkout, keyboard switch, clean HEAD selection and linked worktree')
    const linkedRoot = path.join(dir, 'linked-clean')
    const before = await git(linkedRoot, ['show', ':app.js'])
    await fs.writeFile(path.join(linkedRoot, 'app.js'), before + 'first\nsecond\nthird\n')
    await page.evaluate(() => refresh())
    await page.locator('[data-a=working][data-v="app.js"]').click()
    const additions = page.locator('#center .line.add:has(input)')
    await additions.nth(2).waitFor()
    await additions.evaluateAll((rows) => {
      const range = document.createRange()
      range.setStart(rows[0].lastChild, 1)
      range.setEnd(rows[1].lastChild, 4)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
    })
    const startText = await additions.first().evaluate((row) => {
      const range = document.createRange()
      range.selectNodeContents(row.lastChild)
      const rect = range.getBoundingClientRect()
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    })
    await page.mouse.click(startText.x, startText.y, { button: 'right' })
    await page.waitForSelector('[data-a=copyRange]')
    assert.equal(await page.locator('#center .line.add').count(), 3)
    assert.equal(await page.locator('#toast').isVisible(), false)
    await shot('stage-selection')
    await page.click('[data-a=applyRange]')
    await page.waitForSelector('[data-a=cached][data-v="app.js"]')
    assert.equal(await git(linkedRoot, ['show', ':app.js']), before + 'first\nsecond\n')
    await click('cached')
    await additions.nth(1).click({ button: 'right' })
    await page.click('[data-a=applyRange]')
    await page.waitForFunction(() => !viewer && !waiting)
    assert.equal(await git(linkedRoot, ['show', ':app.js']), before + 'first\n')
    assert.equal(
      await fs.readFile(path.join(linkedRoot, 'app.js'), 'utf8'),
      before + 'first\nsecond\nthird\n',
    )
    console.log('PASS diff range stage and single-line unstage via context menu')
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.evaluate(() => document.body.classList.remove('light'))
    for (const name of ['one.txt', 'two.txt', 'three.txt', 'other.log'])
      await fs.writeFile(path.join(linkedRoot, name), name)
    await page.evaluate(() => refresh())
    const fileRow = (name, side = 'working') =>
      page.locator('article [data-a="' + side + '"][data-v="' + name + '"]')
    await page.fill('#fileQuery', '.txt')
    await fileRow('one.txt').focus()
    await page.keyboard.press('Control+Shift+s')
    await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('필터'))
    assert.equal(await page.evaluate(() => waiting), false)
    await fileRow('one.txt').click()
    await page.waitForSelector('pre')
    await fileRow('two.txt').click({ modifiers: ['Shift'] })
    assert.equal(await page.locator('.file.picked').count(), 3)
    await fileRow('three.txt').click({ modifiers: ['Control'] })
    assert.equal(await page.locator('.file.picked').count(), 2)
    await fileRow('one.txt').click({ button: 'right' })
    await page.waitForSelector('#menu [data-a=applyPicked]')
    await shot('working-selection')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await fileRow('one.txt', 'cached').waitFor()
    const stagedNames = async () =>
      (await git(linkedRoot, ['diff', '--cached', '--name-only'])).trim().split('\n')
    assert.deepEqual(await stagedNames(), ['app.js', 'one.txt', 'two.txt'])
    await fileRow('one.txt', 'cached').focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('u')
    await fileRow('one.txt').waitFor()
    assert.deepEqual(await stagedNames(), ['app.js'])
    await fileRow('one.txt').focus()
    await page.keyboard.press('Shift+ArrowDown')
    assert.equal(await page.locator('.file.picked').count(), 2)
    await fileRow('one.txt').dragTo(page.locator('article .group[data-side=cached] .bar'))
    await fileRow('one.txt', 'cached').waitFor()
    assert.deepEqual(await stagedNames(), ['app.js', 'one.txt', 'three.txt'])
    await fileRow('one.txt', 'cached').focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Shift+F10')
    await page.waitForSelector('#menu [data-a=selectionPatch]')
    await shot('file-selection')
    await page.keyboard.press('Escape')
    await page.fill('#fileQuery', '')
    await fileRow('other.log').click({ button: 'right' })
    await page.click('#menu [data-a=ignoreOptions]')
    await page.waitForSelector('[data-a=ignoreRule]')
    await page.keyboard.press('Escape')
    await page.fill('#search', 'Update')
    const matches = page.locator('#scroll .row[data-a=commitRow]')
    await matches.first().click()
    await page.waitForSelector('article .commitInfo')
    await matches.last().click({ modifiers: ['Shift'] })
    assert.equal(await page.evaluate(() => marked.size), await matches.count())
    await matches.last().click({ button: 'right' })
    await page.waitForSelector('[data-a=copyCommits]')
    await shot('commit-selection')
    await page.click('#menu [data-a=compareRefs]')
    await page.waitForSelector('#center pre')
    await click('back')
    await page.click('#commitSelection')
    await page.click('[data-a=clearMarks]')
    await page.fill('#search', '')
    await page.locator('#tabs [data-a=open]').first().click({ button: 'right' })
    await page.waitForSelector('[data-a=closeRight]')
    await page.keyboard.press('Escape')
    await matches.nth(1).dragTo(localRef('feature/editor'))
    await page.waitForSelector('#menu [data-a=cherries]')
    await page.keyboard.press('Escape')
    console.log('PASS filtered batch staging, keyboard unstage, drag, range comparison, tab and cherry menus')
    fixtures.stacks[0].baseRefName = 'main'
    const stackRepo = path.join(dir, 'Stack')
    await git(dir, ['init', '-b', 'main', stackRepo])
    const sg = (...args) => git(stackRepo, args)
    await sg('config', 'user.name', 'Fjord')
    await sg('config', 'user.email', 'test@example.com')
    const append = async (file) => {
      await fs.writeFile(path.join(stackRepo, file), file)
      await sg('add', '--', file)
      await sg('commit', '-m', file)
    }
    await append('base')
    for (let i = 1; i <= 3; i++) {
      await sg('switch', '-c', 'feature/' + i)
      await append('step' + i)
    }
    const bare = path.join(dir, 'Stack.git')
    await git(dir, ['init', '--bare', bare])
    await sg('remote', 'add', 'origin', bare)
    await sg('push', 'origin', '--all')
    const oldTip = await sg('rev-parse', 'feature/3')
    await sg('switch', 'main')
    await append('advance')
    for (const text of ['first', 'second']) {
      await fs.writeFile(path.join(stackRepo, 'advance'), text)
      await sg('stash', 'push', '-m', text)
    }
    await page.evaluate((path) => openRoot('open', path), stackRepo)
    await page.route('**/api', mockDialogs)
    await page.waitForFunction(() => document.querySelectorAll('.stashPill').length === 2)
    await page.locator('aside details[data-key="스태시"] summary').click({ button: 'right' })
    await page.locator('#menu [data-a=refGroup]').filter({ hasText: '모두 숨기기' }).click()
    assert.equal(await page.locator('.stashPill').count(), 0)
    await click('clearGraphFilters')
    await page.locator('.stashPill').last().click()
    await page.click('#menu [data-a=solo]')
    assert.equal(await page.locator('.stashPill').count(), 1)
    await click('clearGraphFilters')
    console.log('PASS stash graph, section hide and solo')
    await page.locator('#tabs .treeHandle').dragTo(page.locator('#tabs .tab.current'))
    await page.waitForFunction(
      () => tabs.indexOf(s.root) < tabs.indexOf(tabs.find((t) => t.endsWith('Clean'))),
    )
    await click('prStacks')
    await page.locator('[data-a=planStack]').last().waitFor()
    await shot('stack-list')
    await page.locator('[data-a=planStack]').last().click()
    await page.waitForSelector('#runStack')
    await checkModal('stack-plan')
    await page.click('#runStack')
    await page.waitForFunction(
      () => !waiting && document.querySelector('#toast').textContent.includes('스택 재배치 완료'),
    )
    assert.notEqual(await sg('rev-parse', 'feature/3'), oldTip)
    assert.equal(await sg('rev-parse', 'feature/3~3'), await sg('rev-parse', 'main'))
    await click('chooseStackRemote')
    await page.click('[data-a=reviewPush]')
    await page.waitForSelector('#sendStack')
    await checkModal('stack-push')
    await page.click('#sendStack')
    await page.waitForFunction(
      () => !waiting && document.querySelector('#toast').textContent.includes('스택 Push 완료'),
    )
    const publishedTip = await git(bare, ['rev-parse', 'feature/3'])
    assert.notEqual(publishedTip, oldTip)
    await click('prStacks')
    await page.waitForSelector('[data-a=reverseStack]')
    page.once('dialog', (d) => d.accept())
    await click('reverseStack')
    await page.waitForFunction(
      () => !waiting && document.querySelector('#toast').textContent.includes('재배치 전으로 되돌렸습니다.'),
    )
    assert.equal(await sg('rev-parse', 'feature/3'), oldTip)
    assert.equal(await git(bare, ['rev-parse', 'feature/3']), publishedTip)
    const account = await page.evaluate(() => {
      const data = {
        version: '0.3.0-rc.9',
        releases: ['v0.3.0-rc.8', 'v0.3.0-rc.10', 'invalid'].map((tagName) => ({
          tagName,
          isPrerelease: true,
        })),
      }
      return [
        availableUpdate(data, false)?.tagName || '',
        availableUpdate(data, true)?.tagName,
        compareTags('0.3.0', '0.3.0-rc.10') > 0,
      ]
    })
    assert.deepEqual(account, ['', 'v0.3.0-rc.10', true])
    await page.evaluate(() => {
      window.fjordAccount = async (action) =>
        action === 'begin'
          ? { code: 'TEST-DEMO', delay: 500 }
          : action === 'poll'
            ? { connected: true }
            : { connected: false }
      go('accountCenter')
    })
    await page.click('[data-a=deviceLogin]')
    await page.fill('dialog [name=client]', 'testclientid')
    await page.click('dialog .primary')
    await page.waitForSelector('#deviceOpen')
    await page.waitForSelector('[data-a=accountInfo]')
    await page.keyboard.press('Escape')
    console.log(
      'PASS group drag, stack preview, local rebase, atomic test remote push and undo, release channels and device login UI',
    )
    await page.unroute('**/api', mockDialogs)
    const renameRoot = path.join(dir, 'Rename')
    await git(dir, ['init', '-b', 'main', renameRoot])
    const rg = (...args) => git(renameRoot, args)
    await rg('config', 'user.name', 'Polar')
    await rg('config', 'user.email', 'polar@example.com')
    await fs.writeFile(path.join(renameRoot, 'index.ts'), 'export const version=1\n')
    await rg('add', '.')
    await rg('commit', '-m', 'initial')
    await rg('switch', '-c', 'topic')
    await rg('mv', 'index.ts', 'entry.ts')
    await rg('commit', '-m', 'entry')
    await rg('switch', 'main')
    await rg('mv', 'index.ts', 'main.ts')
    await rg('commit', '-m', 'main')
    await git(renameRoot, ['merge', 'topic'], '', [1])
    await page.evaluate((root) => openRoot('open', root), renameRoot)
    await page.click('.conflictNotice [data-a=conflict]')
    await page.waitForSelector('.renamePaths')
    await checkModal('rename')
    page.once('dialog', (d) => d.accept())
    await page.locator('[data-a=keepRename]').last().click()
    await page.waitForFunction(() => !waiting && !s.changes.some((f) => f.conflict))
    assert.equal(await rg('ls-files'), 'entry.ts\nmain.ts\n')
    console.log('PASS resolve both rename paths in Git index')
    await rg('commit', '-m', 'Keep both paths')
    const beforeEdit = (await rg('rev-parse', 'HEAD')).trim()
    const mergeBase = (await rg('rev-parse', 'HEAD^1^')).trim()
    await page.evaluate(async (id) => {
      await refresh()
      await rebasePlan(id)
    }, mergeBase)
    assert.equal(await page.locator('#steps select').last().locator('option').count(), 2)
    await page.locator('#steps select').last().selectOption('reword')
    await page.fill('#steps textarea', '두 경로 유지\n\n변경 사유도 남깁니다.')
    await checkModal('edit-merge')
    page.once('dialog', (d) => d.accept())
    await page.click('#rewriteNow')
    await page.waitForFunction((id) => !waiting && s.head !== id, beforeEdit)
    assert.equal(
      (await rg('show', '-s', '--format=%B', 'HEAD')).trim(),
      '두 경로 유지\n\n변경 사유도 남깁니다.',
    )
    await page.evaluate(() => act('historyBackups'))
    await page.click('[data-a=recoverHistory]')
    await page.fill('dialog [name=name]', 'backup/test')
    await page.click('dialog .primary')
    await page.waitForFunction(() => !waiting && s.refs.some((r) => r.name === 'backup/test'))
    assert.equal((await rg('rev-parse', 'backup/test')).trim(), beforeEdit)
    await page.evaluate(() => act('hooks'))
    await page.fill('#hookFilter', 'post-checkout')
    await page.click('[data-a=editHook]')
    await page.fill('dialog textarea', '#!/bin/sh\nexit 0\n')
    page.once('dialog', (d) => d.accept())
    await page.click('#writeHook')
    await page.waitForFunction(() => !waiting)
    await page.evaluate(() => act('hooks'))
    page.once('dialog', (d) => d.accept())
    await page.click('[data-a=hookToggle]')
    await page.waitForSelector('[data-a=hookToggle]:has-text("재개")')
    await checkModal('hook-table')
    page.once('dialog', (d) => d.accept())
    await page.click('[data-a=hookToggle]')
    await page.waitForSelector('[data-a=hookToggle]:has-text("일시 중지")')
    await page.keyboard.press('Escape')
    await page.evaluate(() => {
      go('branch', '')
    })
    await page.fill('dialog [name=name]', 'testing-hooks')
    await page.click('dialog .primary')
    await page.waitForFunction(() => !waiting && s.branch === 'testing-hooks')
    await page.evaluate(() => act('hookHistory'))
    await page.waitForSelector('.hookCenter tbody tr:has-text("post-checkout")')
    await checkModal('hook-history')
    await page.keyboard.press('Escape')
    await rg('commit', '--allow-empty', '-m', 'feature', '-m', 'original body')
    await rg('switch', '-c', 'onto-target', 'HEAD^')
    await rg('commit', '--allow-empty', '-m', 'target')
    await rg('switch', 'testing-hooks')
    await page.evaluate(() => refresh())
    const prevTip = (await rg('rev-parse', 'HEAD')).trim()
    await page.evaluate(() => branchDrop('heads/testing-hooks', 'heads/onto-target', 140, 220))
    await page.click('#menu [data-a=ontoPlan]')
    await page.locator('#steps select').first().selectOption('reword')
    assert.equal(await page.inputValue('#steps textarea'), 'feature\n\noriginal body')
    await page.fill('#steps textarea', 'updated feature\n\noriginal body')
    await checkModal('onto-plan')
    page.once('dialog', (d) => d.accept())
    await page.click('#rewriteNow')
    await page.waitForFunction((id) => !waiting && s.head !== id, prevTip, { timeout: 5000 })
    assert.equal(await rg('rev-parse', 'HEAD^'), await rg('rev-parse', 'onto-target'))
    await fs.writeFile(path.join(renameRoot, '한글.txt'), Buffer.from('first\n둘째\n', 'utf16le'))
    await page.evaluate(() => refresh())
    await page.click('article [data-a=working][data-v="한글.txt"]')
    await page.click('dialog [data-a=wideView]:has-text("UTF16LE")')
    await page.waitForSelector('#center [data-a=diffCharset]:has-text("UTF16LE")')
    await page.locator('#center input[data-part]').first().check()
    await page.click('#center [data-a=hunk]')
    await page.waitForFunction(() => !waiting && !viewer)
    const encoded = await git(renameRoot, ['show', ':한글.txt'], '', [0], {}, undefined, true)
    assert.deepEqual(encoded, Buffer.from('first\n', 'utf16le'))
    console.log('PASS interactive branch rebase and BOM-less UTF-16 line staging')
    console.log('PASS merge message and recovery, hook suspension, resume and history')
    assert.deepEqual(errors, [])
    console.log('PASS workspace, commit, WIP, diff, highlight, context, settings, files, conflict')
  } finally {
    await browser?.close()
    server.close()
    await fs.rm(dir, { recursive: true, force: true })
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
