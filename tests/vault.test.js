/**
 * 本机存储回归测试。只模拟浏览器存储和锁，密码派生与加解密使用 Node 22
 * 自带的 Web Crypto。全部数据保存在用例自己的 Map 中，不接触用户浏览器。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { STORAGE_KEY } from '../src/vault.js'
import { blank, makeRecord, upsert, validate } from '../src/model.js'

// ESM 按完整 URL 缓存模块。不同的查询参数让每个“标签页”拥有各自的密钥和快照，
// 同时共享当前用例的 localStorage，能够复现旧标签页尝试覆盖新记录的场景。
let tabNumber = 0
function openTab() {
  const url = new URL('../src/vault.js', import.meta.url)
  url.searchParams.set('tab', String(++tabNumber))
  return import(url.href)
}

/** 保存全局变量原本的描述符，确保即使断言失败，下一个测试也不会继承本次环境。 */
function replaceGlobal(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, value })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original)
    else delete globalThis[name]
  })
}

/** 默认模拟没有 Web Locks 的浏览器。个别用例会安装排队锁或主动抛出存储错误。 */
function browser(t) {
  const disk = new Map()
  const storage = {
    getItem: key => disk.get(key) ?? null,
    setItem: (key, value) => disk.set(key, String(value)),
    removeItem: key => disk.delete(key)
  }
  const navigator = {}
  replaceGlobal(t, 'localStorage', storage)
  replaceGlobal(t, 'navigator', navigator)
  return { disk, storage, navigator, raw: () => disk.get(STORAGE_KEY) }
}

// 保留真实的记录结构，让加密后的读取结果也接受数据层导入校验。
function journal(note = '虚拟日记 🌿') {
  return upsert(blank(), {
    ...makeRecord('event', '2024-02-29'), time: '10:20', name: '测试事件', note
  })
}
const password = ' 仅供自动化测试🔑 '

test('首次读取为空，免密码保存可在其他页面打开，擦除只影响本应用', async t => {
  const { disk } = browser(t)
  disk.set('other-app', '保留')
  const first = await openTab()
  const data = journal()
  assert.equal(first.inspectVault(), 'empty')
  assert.equal(await first.readVault(), null)
  await first.saveVault(data)
  const next = await openTab()
  assert.equal(next.inspectVault(), 'open')
  assert.equal(next.isProtected(), false)
  assert.deepEqual(validate(await next.readVault()), data)
  next.eraseVault()
  assert.equal(first.inspectVault(), 'empty')
  assert.equal(disk.get('other-app'), '保留')
  assert.equal(disk.has(STORAGE_KEY), false)
  // 旧页面的缓存不能在用户删除后悄悄复活。
  await assert.rejects(first.saveVault(data), /重新读取/)
})

test('保护整份日记，重存更换 IV，锁定后须验证完整密码，支持改密和移除保护', async t => {
  const { raw } = browser(t)
  const tab = await openTab()
  // 多条长记录让密文超过单次 Base64 分块阈值，覆盖中文与非 BMP 字符的编码。
  const data = validate({
    version: 1, records: Array.from({ length: 6 }, () => journal('虚拟内容🌿'.repeat(250)).records[0])
  })
  await tab.protectVault(data, password)
  const first = JSON.parse(raw())
  assert.equal(tab.isProtected(), true)
  assert.equal(tab.inspectVault(), 'open')
  assert.equal(raw().includes('虚拟内容'), false)
  assert.equal(raw().includes(password), false)
  await tab.saveVault(data)
  const second = JSON.parse(raw())
  assert.equal(second.salt, first.salt)
  assert.notEqual(second.iv, first.iv)
  assert.notEqual(second.ciphertext, first.ciphertext)
  assert.deepEqual(validate(await tab.readVault()), data)

  tab.lockVault()
  const locked = raw()
  assert.equal(tab.inspectVault(), 'locked')
  await assert.rejects(tab.readVault(), /密码/)
  await assert.rejects(tab.readVault(password.trim()), /密码/)
  await assert.rejects(tab.saveVault(blank()), /锁定/)
  await assert.rejects(tab.protectVault(blank(), ''), /锁定/)
  assert.throws(() => tab.eraseVault(), /锁定/)
  assert.equal(raw(), locked)

  assert.deepEqual(await tab.readVault(password), data)
  const changed = password + '第二次'
  await tab.protectVault(data, changed)
  assert.notEqual(JSON.parse(raw()).salt, first.salt)
  const next = await openTab()
  await assert.rejects(next.readVault(password), /密码/)
  assert.deepEqual(await next.readVault(changed), data)
  await next.protectVault(data, '')
  assert.equal(next.isProtected(), false)
  assert.deepEqual(await tab.readVault(), data)
})

test('旧页不能覆盖其他页面的新记录，检查状态不会自动接受新版本', async t => {
  const { navigator, raw } = browser(t)
  // 部分浏览器允许 localStorage，但读取锁接口会直接抛异常，仍应检查快照。
  Object.defineProperty(navigator, 'locks', { get() { throw new Error('锁接口不可用') } })
  const a = await openTab()
  const b = await openTab()
  await a.saveVault(blank())
  await b.readVault()
  const current = journal()
  await a.saveVault(current)
  const afterWrite = raw()
  assert.equal(b.inspectVault(), 'open')
  await assert.rejects(b.saveVault(blank()), /重新读取/)
  assert.throws(() => b.eraseVault(), /重新读取/)
  assert.equal(raw(), afterWrite)
  assert.deepEqual(await b.readVault(), current)
  await b.saveVault(blank())
  assert.deepEqual(await a.readVault(), blank())
})

test('Web Locks 排队时仅首个有效快照可提交，避免两个页面先后覆盖', async t => {
  const { navigator } = browser(t)
  // 用 Promise 链让两个保存操作都先捕获空库快照，再按登记顺序进入临界区。
  // 不靠定时器制造竞争，慢机器也能稳定复现。
  let tail = Promise.resolve()
  let count = 0
  navigator.locks = {
    request(name, callback) {
      assert.equal(name, STORAGE_KEY)
      count++
      const result = tail.then(callback)
      tail = result.catch(() => {})
      return result
    }
  }
  const a = await openTab()
  const b = await openTab()
  await a.readVault()
  await b.readVault()
  const data = journal()
  const outcomes = await Promise.allSettled([a.saveVault(data), b.saveVault(blank())])
  assert.equal(count, 2)
  assert.equal(outcomes[0].status, 'fulfilled')
  assert.equal(outcomes[1].status, 'rejected')
  assert.deepEqual(await b.readVault(), data)
})

test('异步读写过程中锁定，完成后的旧任务不能解锁或覆盖记录', async t => {
  const { raw } = browser(t)
  const tab = await openTab()
  const data = journal()
  await tab.protectVault(data, password)
  const original = raw()
  const pendingSave = tab.saveVault(blank())
  tab.lockVault()
  await assert.rejects(pendingSave, /已变化/)
  assert.equal(raw(), original)
  const pendingRead = tab.readVault(password)
  tab.lockVault()
  await assert.rejects(pendingRead, /已变化/)
  assert.equal(tab.inspectVault(), 'locked')
  assert.deepEqual(await tab.readVault(password), data)
})

test('存储空间不足时保留已加密的数据与当前密钥，不重复执行失败的写入', async t => {
  const { storage, navigator, raw } = browser(t)
  const tab = await openTab()
  const data = journal()
  await tab.protectVault(data, password)
  const original = raw()
  let writes = 0
  navigator.locks = { request: async (name, commit) => commit() }
  storage.setItem = () => {
    writes++
    throw new Error('模拟空间不足')
  }
  await assert.rejects(tab.protectVault(data, ''), /保存失败/)
  assert.equal(writes, 1)
  assert.equal(raw(), original)
  assert.equal(tab.isProtected(), true)
  assert.deepEqual(await tab.readVault(), data)
})

test('格式损坏、未支持版本和读取权限错误均不会被当成空库', async t => {
  const { disk, storage, raw } = browser(t)
  const tab = await openTab()
  for (const invalid of ['{', '{"v":99}', '{"v":1,"mode":"plain","data":null}']) {
    disk.set(STORAGE_KEY, invalid)
    assert.equal(tab.inspectVault(), 'unavailable')
    await assert.rejects(tab.readVault())
    await assert.rejects(tab.saveVault(blank()))
    assert.equal(raw(), invalid)
  }
  storage.getItem = () => { throw new Error('模拟存储访问受限') }
  assert.equal(tab.inspectVault(), 'unavailable')
  await assert.rejects(tab.readVault(), /存储权限/)
})

test('密文意外损坏时拒绝读取，旧页面失去写权限，恢复原数据后仍可解锁', async t => {
  const { disk, raw } = browser(t)
  const tab = await openTab()
  const data = journal()
  await tab.protectVault(data, password)
  const original = raw()
  const envelope = JSON.parse(original)
  // 模拟本地存储中的一个字符损坏，保留合法的 JSON 和 Base64 格式。
  // 这能单独覆盖浏览器解密失败时的错误路径，避免与 JSON 解析失败混淆。
  const replacement = envelope.ciphertext.startsWith('A') ? 'B' : 'A'
  envelope.ciphertext = replacement + envelope.ciphertext.slice(1)
  const damaged = JSON.stringify(envelope)
  disk.set(STORAGE_KEY, damaged)
  assert.equal(tab.inspectVault(), 'locked')
  await assert.rejects(tab.readVault(password), /损坏/)
  await assert.rejects(tab.protectVault(blank(), ''), /重新读取/)
  assert.equal(raw(), damaged)
  disk.set(STORAGE_KEY, original)
  assert.deepEqual(await tab.readVault(password), data)
})

test('缺少 Web Crypto 时保留可用的普通模式，选择保护后禁止静默降级', async t => {
  const { raw } = browser(t)
  const tab = await openTab()
  const data = journal()
  replaceGlobal(t, 'crypto', undefined)
  await tab.saveVault(data)
  const original = raw()
  await assert.rejects(tab.protectVault(data, password), /加密功能/)
  assert.equal(raw(), original)
  assert.deepEqual(await tab.readVault(), data)
})
