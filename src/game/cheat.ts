import type { Stats, WorldId } from './types'

export const CHEAT_CLICK_WINDOW_MS = 3000

export type CheatClickState = {
  count: number
  lastClickAt: number
}

export type CheatClickResult = CheatClickState & {
  activated: boolean
}

export const registerCheatClick = (
  state: CheatClickState,
  now: number,
  windowMs = CHEAT_CLICK_WINDOW_MS,
): CheatClickResult => {
  const inWindow = state.count > 0 && now >= state.lastClickAt && now - state.lastClickAt <= windowMs
  const count = inWindow ? state.count + 1 : 1
  const activated = count >= 3
  return {
    count: activated ? 0 : count,
    lastClickAt: now,
    activated,
  }
}

export const applyCheatStats = (stats: Stats, worldId: WorldId): Stats => {
  const boosted: Stats = { ...stats }
  ;(['money', 'ability', 'health', 'reputation', 'charm', 'mind', 'luck'] as const).forEach((key) => {
    boosted[key] = 999
  })
  if (worldId === 'modern') {
    ;(['education', 'career', 'property', 'investment', 'love', 'family'] as const).forEach((key) => {
      boosted[key] = 999
    })
  }
  if (worldId === 'xianxia') {
    ;(['realm', 'spiritRoot', 'comprehension', 'bone', 'spiritPower', 'karma', 'alchemy', 'artifact', 'sect'] as const).forEach((key) => {
      boosted[key] = 999
    })
  }
  if (worldId === 'wuxia') {
    ;(['blood', 'combat', 'martial', 'dojo', 'arena', 'legion', 'breakthrough'] as const).forEach((key) => {
      boosted[key] = 999
    })
  }
  return boosted
}
