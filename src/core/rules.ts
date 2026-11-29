import { BUILDINGS, EMPTY_YIELD, FEATURE_INFO, IMPROVEMENTS, RESOURCE_INFO, TECHS, TERRAIN_INFO, UNIT_TYPES, XP_LEVELS, addYield, growNeed } from './data'
import { HEX_DIRS, hexDistance, hexNeighbors, hexRing, wrapQ } from './hex'
import type { City, Civ, GameState, Improvement, Tile, Unit, UnitType, Yield } from './types'

export function idx(W: number, q: number, r: number): number {
  return r * W + wrapQ(W, q)
}

export function tileAt(state: GameState, q: number, r: number): Tile {
  return state.tiles[idx(state.width, q, r)]
}

export function unitAt(state: GameState, q: number, r: number): Unit | undefined {
  return state.units.find((u) => u.q === wrapQ(state.width, q) && u.r === r)
}

export function cityAt(state: GameState, q: number, r: number): City | undefined {
  return state.cities.find((c) => c.q === wrapQ(state.width, q) && c.r === r)
}

export function civCities(state: GameState, civId: number): City[] {
  return state.cities.filter((c) => c.civ === civId)
}

export function civUnits(state: GameState, civId: number): Unit[] {
  return state.units.filter((u) => u.civ === civId)
}

export function isLand(t: Tile): boolean {
  return t.terrain !== 'deep' && t.terrain !== 'coast' && t.terrain !== 'mountain'
}

export function moveCost(t: Tile): number | null {
  if (!TERRAIN_INFO[t.terrain].passable) return null
  if (t.feature === 'forest') return 2
  if (t.terrain === 'hills') return 2
  return 1
}

export function tileYield(t: Tile): Yield {
  let y = { ...TERRAIN_INFO[t.terrain].y }
  if (t.feature === 'forest') y = addYield(y, FEATURE_INFO.forest.y)
  if (t.resource !== 'none') y = addYield(y, RESOURCE_INFO[t.resource].y)
  if (t.improvement !== 'none') {
    const imp = IMPROVEMENTS[t.improvement]
    y = addYield(y, imp.y)
    if (t.improvement === 'mine' && (t.resource === 'iron' || t.resource === 'stone')) y = addYield(y, { f: 0, p: 1, g: 0, s: 0 })
  }
  return y
}

export function yieldScore(y: Yield): number {
  return y.f * 1.25 + y.p * 1.05 + y.g * 0.55 + y.s * 1.1
}

export function recomputeWorked(state: GameState, city: City): void {
  const center = idx(state.width, city.q, city.r)
  const candidates: { i: number; score: number }[] = []
  for (const h of hexRing(city.q, city.r, 2, state.width, state.height)) {
    const i = idx(state.width, h.q, h.r)
    const t = state.tiles[i]
    if (t.owner !== city.civ) continue
    if (t.cityId !== -1 && t.cityId !== city.id) continue
    if (!isLand(t)) continue
    const y = tileYield(t)
    candidates.push({ i, score: yieldScore(y) + (t.improvement !== 'none' ? 0.5 : 0) })
  }
  candidates.sort((a, b) => b.score - a.score)
  const worked = [center]
  for (let k = 0; k < Math.min(city.pop, candidates.length); k++) worked.push(candidates[k].i)
  city.worked = worked
}

export function cityYields(state: GameState, city: City): Yield {
  let y = { ...EMPTY_YIELD }
  for (const i of city.worked) y = addYield(y, tileYield(state.tiles[i]))
  for (const b of city.buildings) y = addYield(y, BUILDINGS[b].y)
  y.g += 1
  y.s += 1
  return y
}

export function unitDef(type: UnitType) {
  return UNIT_TYPES[type]
}

export function unitStr(u: Unit): number {
  return UNIT_TYPES[u.type].str + u.level
}

export function sightOf(u: Unit): number {
  return UNIT_TYPES[u.type].sight
}

export function maxMp(u: Unit): number {
  return UNIT_TYPES[u.type].mp
}

export function terrainDefense(t: Tile): number {
  let d = 1
  if (t.feature === 'forest') d *= 1.35
  if (t.terrain === 'hills') d *= 1.3
  return Math.min(d, 1.7)
}

export function cityDefenseStr(city: City): number {
  let s = 6
  if (city.buildings.includes('walls')) s += BUILDINGS.walls.def
  return s
}

export function cityMaxHp(city: City): number {
  return city.buildings.includes('walls') ? 150 : 100
}

export function computeDamage(attStr: number, defStr: number, roll: number): number {
  const ratio = attStr / Math.max(1, defStr)
  const raw = 30 * ratio * (0.85 + 0.3 * roll)
  return Math.max(6, Math.min(85, Math.round(raw)))
}

export function updateVisibility(state: GameState, civId: number): void {
  for (const t of state.tiles) t.visible[civId] = false
  const reveal = (q: number, r: number, sight: number) => {
    for (const h of hexRing(q, r, sight, state.width, state.height)) {
      const t = tileAt(state, h.q, h.r)
      t.visible[civId] = true
      t.explored[civId] = true
    }
  }
  for (const u of state.units) if (u.civ === civId) reveal(u.q, u.r, sightOf(u))
  for (const c of state.cities) if (c.civ === civId) reveal(c.q, c.r, 2)
}

export interface ReachableEntry {
  q: number
  r: number
  cost: number
  path: { q: number; r: number }[]
}

export function reachable(state: GameState, unit: Unit): Map<number, ReachableEntry> {
  const W = state.width
  const blocked = new Set<number>()
  for (const u of state.units) if (u.civ !== unit.civ) blocked.add(idx(W, u.q, u.r))
  for (const c of state.cities) if (c.civ !== unit.civ) blocked.add(idx(W, c.q, c.r))
  const startIdx = idx(W, unit.q, unit.r)
  const dist = new Map<number, number>([[startIdx, 0]])
  const paths = new Map<number, { q: number; r: number }[]>([[startIdx, []]])
  const queue: { q: number; r: number }[] = [{ q: wrapQ(W, unit.q), r: unit.r }]
  while (queue.length > 0) {
    const cur = queue.shift()!
    const ci = idx(W, cur.q, cur.r)
    const d = dist.get(ci)!
    if (d >= unit.mp) continue
    for (const dir of HEX_DIRS) {
      const nq = wrapQ(W, cur.q + dir.q)
      const nr = cur.r + dir.r
      if (nr < 0 || nr >= state.height) continue
      const ni = idx(W, nq, nr)
      if (dist.has(ni)) continue
      const t = state.tiles[ni]
      const cost = moveCost(t)
      if (cost === null || blocked.has(ni)) continue
      if (d + cost > unit.mp) continue
      dist.set(ni, d + cost)
      paths.set(ni, [...paths.get(ci)!, { q: nq, r: nr }])
      queue.push({ q: nq, r: nr })
    }
  }
  const out = new Map<number, ReachableEntry>()
  for (const [i, d] of dist) {
    if (i === startIdx) continue
    const p = paths.get(i)!
    const last = p[p.length - 1]
    out.set(i, { q: last.q, r: last.r, cost: d, path: p })
  }
  return out
}

export interface AttackTarget {
  kind: 'unit' | 'city'
  id: number
  q: number
  r: number
}

export function attackTargets(state: GameState, unit: Unit): AttackTarget[] {
  const def = UNIT_TYPES[unit.type]
  if (def.civilian || def.rng === 0) return []
  const out: AttackTarget[] = []
  for (const u of state.units) {
    if (u.civ === unit.civ) continue
    if (hexDistance(unit.q, unit.r, u.q, u.r, state.width) <= def.rng) out.push({ kind: 'unit', id: u.id, q: u.q, r: u.r })
  }
  for (const c of state.cities) {
    if (c.civ === unit.civ) continue
    if (hexDistance(unit.q, unit.r, c.q, c.r, state.width) <= def.rng) out.push({ kind: 'city', id: c.id, q: c.q, r: c.r })
  }
  return out
}

export function canFoundCity(state: GameState, q: number, r: number, ignoreUnitId = -1): boolean {
  const t = tileAt(state, q, r)
  if (!isLand(t)) return false
  const occ = unitAt(state, q, r)
  if (occ && occ.id !== ignoreUnitId) return false
  if (cityAt(state, q, r)) return false
  if (t.barbCamp) return false
  for (const c of state.cities) {
    if (hexDistance(q, r, c.q, c.r, state.width) < 3) return false
  }
  return true
}

export function improvementOptions(state: GameState, worker: Unit): Improvement[] {
  const t = tileAt(state, worker.q, worker.r)
  const civ = state.civs[worker.civ]
  if (!civ || t.owner !== worker.civ || t.improvement !== 'none' || !isLand(t)) return []
  const out: Improvement[] = []
  const all = Object.keys(IMPROVEMENTS) as Improvement[]
  for (const imp of all) {
    if (imp === 'none') continue
    const def = IMPROVEMENTS[imp]
    if (def.reqTech && !civ.techs.includes(def.reqTech)) continue
    if (def.valid(t)) out.push(imp)
  }
  return out
}

export function bestImprovement(state: GameState, t: Tile): Improvement | null {
  const civ = state.civs[t.owner]
  if (!civ || !isLand(t) || t.improvement !== 'none') return null
  let best: Improvement | null = null
  let bestScore = 0
  for (const imp of Object.keys(IMPROVEMENTS) as Improvement[]) {
    if (imp === 'none') continue
    const def = IMPROVEMENTS[imp]
    if (def.reqTech && !civ.techs.includes(def.reqTech)) continue
    if (!def.valid(t)) continue
    const y = addYield(tileYield(t), def.y)
    const score = yieldScore(y)
    if (score > bestScore) {
      bestScore = score
      best = imp
    }
  }
  return best
}

export function unitXpCheck(u: Unit): boolean {
  if (u.level < XP_LEVELS.length && u.xp >= XP_LEVELS[u.level]) {
    u.level++
    u.hp = Math.min(100, u.hp + 20)
    return true
  }
  return false
}

export function eraOf(civ: Civ): number {
  let era = 0
  for (const t of civ.techs) {
    const def = TECHS[t]
    if (def) era = Math.max(era, def.era)
  }
  return era
}

export { growNeed, hexDistance }
