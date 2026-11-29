/* eslint-env mocha */

const World = require('prismarine-world')('1.16.4')
const Chunk = require('prismarine-chunk')('1.16.4')
const mcData = require('minecraft-data')('1.16.4')
const { Vec3 } = require('vec3')
const assert = require('assert')

describe('raycasting', function () {
  function generateFlatChunk () {
    const chunk = new Chunk()
    for (let x = 0; x < 16; x++) {
      for (let z = 0; z < 16; z++) {
        chunk.setBlockType(new Vec3(x, 0, z), mcData.blocksByName.bedrock.id)
        chunk.setBlockType(new Vec3(x, 1, z), mcData.blocksByName.dirt.id)
        chunk.setBlockType(new Vec3(x, 2, z), mcData.blocksByName.dirt.id)
        chunk.setBlockType(new Vec3(x, 3, z), mcData.blocksByName.grass_block.id)
      }
    }
    return chunk
  }

  const world = new World(generateFlatChunk, null)

  it('raycast cardinals', async () => {
    const head = new Vec3(0, 5.6, 0)
    for (const dir of [new Vec3(1, -1, 0), new Vec3(-1, -1, 0), new Vec3(0, -1, 1), new Vec3(0, -1, -1)]) {
      const block = await world.raycast(head, dir.normalize(), 10)
      assert.notStrictEqual(block, null)
    }
  })

  it('raycast diagonals', async () => {
    const head = new Vec3(0, 5.6, 0)
    for (const dir of [new Vec3(1, -1, 1), new Vec3(-1, -1, -1), new Vec3(-1, -1, 1), new Vec3(1, -1, -1)]) {
      const block = await world.raycast(head, dir.normalize(), 10)
      assert.notStrictEqual(block, null)
    }
  })

  it('raycast up/down', async () => {
    const head = new Vec3(0, 5.6, 0)
    const up = await world.raycast(head, new Vec3(0, 1, 0), 10)
    assert.strictEqual(up, null)

    const down = await world.raycast(head, new Vec3(0, -1, 0), 10)
    assert.notStrictEqual(down, null)
  })

  describe('starting inside a partial block (a ladder in the cell of the eye)', function () {
    // ladder facing north: its box is the south 3/16 of the cell (z 0.8125..1), stone behind it
    const ladderNorth = mcData.blocksByName.ladder.minStateId + 1
    const ladderPos = new Vec3(0, 4, 0)
    const generator = () => {
      const chunk = generateFlatChunk()
      chunk.setBlockStateId(ladderPos, ladderNorth)
      chunk.setBlockType(new Vec3(0, 4, 1), mcData.blocksByName.stone.id)
      return chunk
    }
    const head = new Vec3(0.3, 4.4, 0.3)
    const worlds = {
      World: async () => new World(generator, null),
      'World.sync': async () => {
        const w = new World(generator, null)
        await w.getBlock(ladderPos) // loads the column, the sync world only reads loaded ones
        return w.sync
      }
    }

    for (const [name, makeWorld] of Object.entries(worlds)) {
      it(`${name}: hits the ladder, not the block behind it`, async () => {
        const hit = await (await makeWorld()).raycast(head, new Vec3(0, 0, 1), 5)
        assert.strictEqual(hit.name, 'ladder')
        assert.ok(hit.position.equals(ladderPos))
        assert.ok(Math.abs(hit.intersect.z - 0.8125) < 1e-9, `intersect z ${hit.intersect.z}`)
        assert.ok(Math.abs(hit.intersect.x - 0.3) < 1e-9 && Math.abs(hit.intersect.y - 4.4) < 1e-9)
      })

      it(`${name}: looking away from the ladder does not hit it`, async () => {
        const hit = await (await makeWorld()).raycast(head, new Vec3(0, 0, -1), 5)
        assert.ok(!hit || hit.name !== 'ladder', `hit ${hit && hit.name}`)
      })
    }
  })

  it('raycast inside a block', async () => {
    const head = new Vec3(0, 3.6, 0)
    const inside = await world.raycast(head, new Vec3(0, 0, 1), 10)
    assert.strictEqual(inside.position.x, 0)
    assert.strictEqual(inside.position.y, 3)
    assert.strictEqual(inside.position.z, 0)
  })
})
