import { endings } from '../data/endings'
import { events } from '../data/events'
import { getWorldRoutes } from '../data/routes'
import { getWorld, worlds } from '../data/worlds'
import { talents } from '../data/talents'
import { baseStats, hydrateGameState } from './engine'
import type { CharacterDraft, GameEvent, GameState, Gender, MetaState, Stats, WorldId } from './types'

const SAVE_KEY = 'text-life-simulator-save'
const META_KEY = 'text-life-simulator-meta'

export const CURRENT_SAVE_VERSION = 1
export const CURRENT_META_VERSION = 1

const genders: Gender[] = ['男', '女', '无定']
const difficulties = ['轻松', '普通', '残酷'] as const
const worldIds = new Set<WorldId>(worlds.map((world) => world.id))
const statKeys = Object.keys(baseStats('modern')) as (keyof Stats)[]

const makeDefaultMeta = (): MetaState => ({
  version: CURRENT_META_VERSION,
  endings: [],
  achievements: [],
  settings: { autoSave: true, compactText: false },
  cheatNext: false,
})

export const defaultMeta: MetaState = makeDefaultMeta()

const getStorage = () => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

const readJson = (key: string): unknown => {
  try {
    const raw = getStorage()?.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const writeJson = (key: string, value: unknown) => {
  try {
    getStorage()?.setItem(key, JSON.stringify(value))
  } catch {
    return
  }
}

const removeJson = (key: string) => {
  try {
    getStorage()?.removeItem(key)
  } catch {
    return
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isWorldId = (value: unknown): value is WorldId => typeof value === 'string' && worldIds.has(value as WorldId)

const getVersion = (value: Record<string, unknown>) =>
  typeof value.version === 'number' && Number.isFinite(value.version) ? Math.floor(value.version) : 0

const uniqueStrings = (value: unknown) => {
  if (!Array.isArray(value)) return []
  return Array.from(new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0)))
}

const numberRecord = (value: unknown) => {
  if (!isRecord(value)) return {}
  const entries: Array<[string, number]> = []
  Object.entries(value).forEach(([key, item]) => {
    if (typeof item === 'number' && Number.isFinite(item)) entries.push([key, Math.max(0, Math.floor(item))])
  })
  return Object.fromEntries(entries)
}

const clampStat = (value: unknown, fallback: number) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(0, Math.min(999, Math.round(value)))
}

const normalizeStats = (value: Record<string, unknown>, worldId: WorldId): Stats => {
  const defaults = baseStats(worldId)
  return Object.fromEntries(statKeys.map((key) => [key, clampStat(value[key], defaults[key])])) as Stats
}

const normalizeRoutes = (value: unknown, worldId: WorldId) => {
  const raw = isRecord(value) ? value : {}
  return Object.fromEntries(
    getWorldRoutes(worldId).map((route) => [route.id, clampStat(raw[route.id], 0)]),
  )
}

const normalizeLogs = (value: unknown, fallbackYear: number) => {
  if (!Array.isArray(value)) return []
  return value
    .flatMap((item) => {
      if (!isRecord(item) || typeof item.text !== 'string' || !item.text.trim()) return []
      return [{ year: clampStat(item.year, fallbackYear), text: item.text.slice(0, 500) }]
    })
    .slice(0, 100)
}

const normalizeCharacter = (value: Record<string, unknown>, worldId: WorldId): CharacterDraft => {
  const world = getWorld(worldId)
  const firstTalent = talents[0]?.name ?? '无名天赋'
  const origin = typeof value.origin === 'string' && world.origins.includes(value.origin) ? value.origin : world.origins[0]
  const talent = typeof value.talent === 'string' && talents.some((item) => item.name === value.talent) ? value.talent : firstTalent
  const gender = genders.includes(value.gender as Gender) ? (value.gender as Gender) : '无定'
  const difficulty = difficulties.includes(value.difficulty as (typeof difficulties)[number])
    ? (value.difficulty as (typeof difficulties)[number])
    : '普通'
  const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim().slice(0, 40) : '无名者'
  return { name, gender, origin, talent, difficulty }
}

const normalizePendingEvent = (value: unknown, worldId: WorldId): GameEvent | undefined => {
  if (!isRecord(value) || typeof value.id !== 'string') return undefined
  return events.find((event) => event.id === value.id && event.world === worldId)
}

export const migrateGameState = (raw: unknown): GameState | null => {
  if (!isRecord(raw) || getVersion(raw) > CURRENT_SAVE_VERSION || !isWorldId(raw.worldId)) return null
  const rawCharacter = raw.character
  const rawStats = raw.stats
  if (!isRecord(rawCharacter) || !isRecord(rawStats)) return null

  const hasNumericStat = statKeys.some((key) => typeof rawStats[key] === 'number' && Number.isFinite(rawStats[key]))
  if (!hasNumericStat) return null

  const worldId = raw.worldId
  const stats = normalizeStats(rawStats, worldId)
  const endingId = typeof raw.endingId === 'string' && endings.some((ending) => ending.id === raw.endingId) ? raw.endingId : undefined
  const pendingEvent = endingId ? undefined : normalizePendingEvent(raw.pendingEvent, worldId)

  return {
    version: CURRENT_SAVE_VERSION,
    ...(typeof raw.seed === 'string' ? { seed: raw.seed } : {}),
    worldId,
    character: normalizeCharacter(rawCharacter, worldId),
    stats,
    routes: normalizeRoutes(raw.routes, worldId),
    stage: Math.max(1, clampStat(raw.stage, 1)),
    logs: normalizeLogs(raw.logs, stats.age),
    inventory: uniqueStrings(raw.inventory),
    skills: uniqueStrings(raw.skills),
    relations: uniqueStrings(raw.relations),
    achievements: uniqueStrings(raw.achievements),
    flags: uniqueStrings(raw.flags),
    actionCooldowns: numberRecord(raw.actionCooldowns),
    ...(pendingEvent ? { pendingEvent } : {}),
    ...(endingId ? { endingId } : {}),
    cheatApplied: typeof raw.cheatApplied === 'boolean' ? raw.cheatApplied : false,
  }
}

export const migrateMetaState = (raw: unknown): MetaState => {
  if (!isRecord(raw) || getVersion(raw) > CURRENT_META_VERSION) return makeDefaultMeta()

  const rawSettings = isRecord(raw.settings) ? raw.settings : {}
  return {
    ...makeDefaultMeta(),
    version: CURRENT_META_VERSION,
    settings: {
      autoSave: typeof rawSettings.autoSave === 'boolean' ? rawSettings.autoSave : true,
      compactText: typeof rawSettings.compactText === 'boolean' ? rawSettings.compactText : false,
    },
    cheatNext: typeof raw.cheatNext === 'boolean' ? raw.cheatNext : false,
    endings: uniqueStrings(raw.endings),
    achievements: uniqueStrings(raw.achievements),
  }
}

export const loadGame = () => {
  try {
    const state = migrateGameState(readJson(SAVE_KEY))
    return state ? hydrateGameState(state) : null
  } catch {
    return null
  }
}

export const saveGame = (state: GameState) => writeJson(SAVE_KEY, { ...state, version: CURRENT_SAVE_VERSION })
export const clearGame = () => removeJson(SAVE_KEY)

export const loadMeta = () => migrateMetaState(readJson(META_KEY))

export const saveMeta = (meta: MetaState) => writeJson(META_KEY, migrateMetaState({ ...meta, version: CURRENT_META_VERSION }))

export const resetAllData = () => {
  removeJson(SAVE_KEY)
  removeJson(META_KEY)
}
