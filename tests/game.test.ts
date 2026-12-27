import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from '../src/data/actions'
import { applyAction, createGame, nextStage, resolveEnding } from '../src/game/engine'
import { applyCheatStats, registerCheatClick } from '../src/game/cheat'
import { loadGame, saveGame } from '../src/game/storage'
import { pickOne, randomInt } from '../src/game/random'
import type { CharacterDraft, GameState } from '../src/game/types'

type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

const character: CharacterDraft = {
  name: '测试角色',
  gender: '无定',
  origin: '普通家庭',
  talent: '天生乐观',
  difficulty: '普通',
}

const createModernGame = () => createGame('modern', character, false)

const createMemoryStorage = () => {
  const values = new Map<string, string>()
  const storage: StorageLike = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
  return { storage, values }
}

const withStorage = async (storage: StorageLike, callback: () => void | Promise<void>) => {
  const globalObject = globalThis as typeof globalThis & { localStorage?: StorageLike }
  const previous = Object.getOwnPropertyDescriptor(globalObject, 'localStorage')
  Object.defineProperty(globalObject, 'localStorage', { configurable: true, value: storage })
  try {
    await callback()
  } finally {
    if (previous) Object.defineProperty(globalObject, 'localStorage', previous)
    else delete globalObject.localStorage
  }
}

test('创建新局会生成完整初始状态', () => {
  const game = createModernGame()

  assert.equal(game.worldId, 'modern')
  assert.equal(game.character.name, character.name)
  assert.equal(game.stage, 1)
  assert.equal(game.stats.age, 18)
  assert.equal(game.routes['modern-family'], 0)
  assert.deepEqual(game.actionCooldowns, {})
  assert.equal(game.pendingEvent, undefined)
})

test('阶段推进会增加年龄并生成事件，重复推进被阻止', () => {
  const game = createModernGame()
  const advanced = nextStage(game)
  const repeated = nextStage(advanced)

  assert.equal(advanced.stage, 2)
  assert.equal(advanced.stats.age, 19)
  assert.ok(advanced.pendingEvent)
  assert.deepEqual(repeated, advanced)
})

test('行动冷却会阻止重复行动并在推进后解除', () => {
  const game = createModernGame()
  const action = actions.find((item) => item.id === 'modern-sidejob')
  if (!action) throw new Error('测试行动不存在')

  const acted = applyAction(game, action)
  const blocked = applyAction(acted, action)
  const advanced = nextStage(acted)

  assert.equal(acted.actionCooldowns[action.id], 1)
  assert.equal(blocked.stats.money, acted.stats.money)
  assert.match(blocked.logs[0].text, /仍在冷却中/)
  assert.equal(advanced.actionCooldowns[action.id], 0)
})

test('满足条件且已过前期阶段时会判定结局', () => {
  const game = createModernGame()
  const eligible: GameState = {
    ...game,
    stage: 18,
    stats: { ...game.stats, family: 100, love: 100, health: 100 },
  }

  const resolved = resolveEnding(eligible)

  assert.equal(resolved.endingId, 'modern-warm')
  assert.equal(resolved.pendingEvent, undefined)
})

test('存档可以往返，旧字段可迁移，损坏存档会回退为空', async () => {
  const { storage, values } = createMemoryStorage()
  await withStorage(storage, () => {
    const game = nextStage(createGame('xianxia', { ...character, origin: '山村孤儿' }, false))
    saveGame(game)
    const loaded = loadGame()

    assert.ok(loaded)
    assert.equal(loaded.character.name, game.character.name)
    assert.equal(loaded.worldId, 'xianxia')
    assert.equal(loaded.pendingEvent?.id, game.pendingEvent?.id)
    assert.equal(loaded.version, 1)

    values.set('text-life-simulator-save', JSON.stringify({ worldId: 'modern', character: game.character, stats: game.stats }))
    assert.equal(loadGame()?.version, 1)

    values.set('text-life-simulator-save', JSON.stringify({ version: 1, worldId: 'modern', character: {}, stats: {} }))
    assert.equal(loadGame(), null)

    values.set('text-life-simulator-save', '{broken json')
    assert.equal(loadGame(), null)
  })
})

test('随机整数会钳制边界值，pickOne 不会越界', () => {
  assert.equal(randomInt(3, () => 1), 2)
  assert.equal(randomInt(3, () => Number.POSITIVE_INFINITY), 0)
  assert.equal(pickOne(['唯一值'], () => 1), '唯一值')
})

test('localStorage 抛错时存取不会让应用崩溃', async () => {
  const throwingStorage: StorageLike = {
    getItem: () => {
      throw new Error('storage disabled')
    },
    setItem: () => {
      throw new Error('storage disabled')
    },
    removeItem: () => {
      throw new Error('storage disabled')
    },
  }

  await withStorage(throwingStorage, () => {
    assert.doesNotThrow(() => saveGame(createModernGame()))
    assert.doesNotThrow(() => loadGame())
    assert.equal(loadGame(), null)
  })
})

test('logo 三击只在三秒窗口内激活，极快点击也不依赖 React state 刷新', () => {
  let state = { count: 0, lastClickAt: 0 }

  const first = registerCheatClick(state, 1000)
  state = first
  const second = registerCheatClick(state, 2500)
  state = second
  const activated = registerCheatClick(state, 4000)
  const afterWindow = registerCheatClick(activated, 7001)

  assert.equal(first.count, 1)
  assert.equal(second.count, 2)
  assert.equal(activated.activated, true)
  assert.equal(activated.count, 0)
  assert.equal(afterWindow.activated, false)
  assert.equal(afterWindow.count, 1)
})

test('开挂属性只在显式开启的新局生效，关闭后不会残留', () => {
  const normal = createGame('wuxia', { ...character, origin: '武馆学徒' }, false)
  const cheated = createGame('wuxia', { ...character, origin: '武馆学徒' }, true)
  const boosted = applyCheatStats(normal.stats, 'wuxia')

  assert.ok(normal.stats.blood < 999)
  assert.equal(normal.cheatApplied, false)
  assert.equal(cheated.stats.blood, 999)
  assert.equal(cheated.stats.combat, 999)
  assert.equal(cheated.cheatApplied, true)
  assert.equal(boosted.blood, 999)
  assert.equal(boosted.age, normal.stats.age)
})
