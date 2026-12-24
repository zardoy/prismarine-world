/* eslint-env mocha */

const assert = require('assert')
const { Vec3 } = require('vec3')
const World = require('../')('1.18')
const Chunk = require('prismarine-chunk')('1.18')

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const pos = new Vec3(1, 60, 1)

// keeps the chunks as they were when `save` was called, like the anvil provider does
function slowStorage (ms) {
  const saved = new Map()
  return {
    saved,
    fail: false,
    async load (x, z) {
      const json = saved.get(`${x},${z}`)
      await sleep(ms)
      return json ? Chunk.fromJson(json) : null
    },
    async save (x, z, chunk) {
      const json = chunk.toJson()
      await sleep(ms)
      if (this.fail) throw new Error('disk full')
      saved.set(`${x},${z}`, json)
    },
    stateAt (p) { return Chunk.fromJson(saved.get('0,0')).getBlockStateId(p) }
  }
}

describe('saving', function () {
  this.timeout(5000)

  it('keeps a change made while the same chunk is being written', async () => {
    const storage = slowStorage(30)
    const world = new World(() => new Chunk(), storage, 0)
    await world.setBlockStateId(pos, 1)
    const saving = world.saveNow()
    await sleep(10)
    await world.setBlockStateId(pos, 2)
    await saving
    await world.saveNow()
    assert.strictEqual(storage.stateAt(pos), 2)
  })

  it('loads a column once, so an early change is not replaced by a second copy', async () => {
    let made = 0
    const world = new World(async () => { made++; await sleep(made * 20); return new Chunk() }, slowStorage(1), 0)
    const first = world.setBlockStateId(pos, 3)
    const second = world.getColumn(0, 0)
    await Promise.all([first, second])
    assert.strictEqual(made, 1)
    assert.strictEqual(await world.getBlockStateId(pos), 3)
  })

  it('does not replace a column that was set while it was loading', async () => {
    const world = new World(async () => { await sleep(20); return new Chunk() }, null, 0)
    const loading = world.getColumn(0, 0)
    await sleep(5)
    const own = new Chunk()
    await world.setColumn(0, 0, own)
    assert.ok(await loading === own)
  })

  it('tries again after a failed write', async () => {
    const storage = slowStorage(1)
    const world = new World(() => new Chunk(), storage, 0)
    await world.setBlockStateId(pos, 4)
    storage.fail = true
    await assert.rejects(world.saveNow(), /disk full/)
    storage.fail = false
    await world.saveNow()
    assert.strictEqual(storage.stateAt(pos), 4)
  })

  it('unloads a column only when its last change is written', async () => {
    const storage = slowStorage(30)
    const world = new World(() => new Chunk(), storage, 0)
    await world.setBlockStateId(pos, 5)
    const saving = world.saveNow()
    await sleep(10)
    world.unloadColumn(0, 0)
    assert.ok(world.getLoadedColumn(0, 0), 'still being written')
    await world.setBlockStateId(pos, 6)
    await saving
    assert.ok(world.getLoadedColumn(0, 0), 'changed again')
    await world.saveNow()
    assert.ok(!world.getLoadedColumn(0, 0), 'written, so unloaded')
    assert.strictEqual(await world.getBlockStateId(pos), 6)
  })
})
