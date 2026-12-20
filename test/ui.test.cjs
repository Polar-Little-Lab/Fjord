const { test } = require('node:test'),
  vm = require('node:vm'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path')
test('home, graph, detail, sidebar and staged view render functions', () => {
  const elements = new Map()
  function get(key) {
    if (!elements.has(key))
      elements.set(key, {
        classList: {
          add() {},
          toggle() {},
          contains() {
            return false
          },
        },
        style: { setProperty() {} },
        dataset: {},
        setAttribute(key, value) {
          this[key] = value
        },
        value: '',
        dispatchEvent() {},
        scrollIntoView() {},
      })
    return elements.get(key)
  }
  const document = { body: get('body'), querySelector: get, querySelectorAll: () => [] }
  const c = vm.createContext({ innerWidth: 1440, document, localStorage: {}, Event })
  for (const name of ['icons', 'graph', 'home', 'app'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../ui/' + name + '.js'), 'utf8'), c)
  assert.match(get('#center').innerHTML, /저장소 열기/)
  c.repo = {
    root: '/test',
    branch: 'main',
    refs: [{ name: 'main', type: 'heads', id: 'id' }],
    remotes: [],
    changes: [{ name: '<file>', x: 'A', y: ' ' }],
    stash: [],
    trees: [],
    modules: [],
    head: 'id',
    log: [{ id: 'id', parents: [], time: 10, title: '<script>', author: 'Author' }],
  }
  vm.runInContext('s=repo;render()', c)
  assert.match(get('#scroll').innerHTML, /&lt;script&gt;/)
  assert.match(get('article').innerHTML, /&lt;file&gt;/)
  assert.match(get('aside').innerHTML, /main/)
  vm.runInContext("selected='id';details={body:'title',files:['one']};right()", c)
  assert.match(get('article').innerHTML, /one/)
})
