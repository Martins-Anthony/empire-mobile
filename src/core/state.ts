import { CIV_DEFS, CITY_NAMES, DIFFICULTY, UNIT_TYPES } from './data'
import { hexDistance, hexNeighbors, wrapQ } from './hex'
import { MAP_H, MAP_W, generateTerrain, tileScore } from './mapgen'
import { mulberry32, pick } from './rng'
import { cityAt, idx, tileAt, unitAt, updateVisibility } from './rules'
import type { City, Civ, Difficulty, GameState, Tile, Unit, UnitType } from './types'

export interface NewGameOpts {
  name: string
  difficulty: Difficulty
  seed?: number
  allAI?: boolean
}

export function newGame(opts: NewGameOpts): GameState {
  const seed = opts.seed ?? ((Math.random() * 2 ** 31) | 0)
  const W = MAP_W
  const H = MAP_H
  const tiles = generateTerrain(seed, W, H)
  const diff = DIFFICULTY[opts.difficulty]
  const civs: Civ[] = [
    {
      id: 0, name: opts.name.trim() || 'Mon Empire', color: '#4da3ff', dark: '#1d5fa8',
      isPlayer: !opts.allAI, alive: true, gold: 30, science: 0, currentTech: null, techs: [],
      cityIds: [], unitIds: [], mod: 1
    }
  ]
  for (let i = 0; i < CIV_DEFS.length; i++) {
    civs.push({
      id: i + 1, name: CIV_DEFS[i].name, color: CIV_DEFS[i].color, dark: CIV_DEFS[i].dark,
      isPlayer: false, alive: true, gold: 30, science: 0, currentTech: null, techs: [],
      cityIds: [], unitIds: [], mod: diff.aiMod
    })
  }
  const state: GameState = {
    seed, width: W, height: H, turn: 1, tiles, units: [], cities: [], civs,
    nextUnitId: 1, nextCityId: 1, phase: 'player', winner: -1, difficulty: opts.difficulty, log: []
  }
  for (const t of tiles) {
    t.explored = civs.map(() => false)
    t.visible = civs.map(() => false)
  }
  placeStarts(state)
  placeBarbCamps(state, diff.camps)
  for (const civ of civs) updateVisibility(state, civ.id)
  state.log.push(`Partie lancée — ${civs[0].name} contre ${civs.length - 1} civilisations.`)
  return state
}

function placeStarts(state: GameState): void {
  const rng = mulberry32(state.seed ^ 0xabcdef)
  const spots: { q: number; r: number }[] = []
  const minDist = 13
  for (let civId = 0; civId < state.civs.length; civId++) {
    let best: { q: number; r: number; score: number } | null = null
    for (let tries = 0; tries < 400; tries++) {
      const q = Math.floor(rng() * state.width)
      const r = Math.floor(rng() * state.height)
      const t = tileAt(state, q, r)
      if (t.terrain !== 'plains' && t.terrain !== 'grass' && t.terrain !== 'desert' && t.terrain !== 'tundra' && t.terrain !== 'hills') continue
      if (spots.some((s) => hexDistance(q, r, s.q, s.r, state.width) < minDist)) continue
      let score = tileScore(t) + rng() * 4
      for (const h of hexNeighbors(q, r, state.width, state.height)) score += tileScore(tileAt(state, h.q, h.r)) * 0.5
      if (!best || score > best.score) best = { q, r, score }
    }
    if (!best) {
      outer: for (let q = 0; q < state.width; q++) {
        for (let r = 0; r < state.height; r++) {
          const t = tileAt(state, q, r)
          if ((t.terrain === 'plains' || t.terrain === 'grass') && spots.every((s) => hexDistance(q, r, s.q, s.r, state.width) >= minDist)) {
            best = { q, r, score: 0 }
            break outer
          }
        }
      }
    }
    const spot = best ?? { q: Math.floor(state.width / 2), r: Math.floor(state.height / 2), score: 0 }
    spots.push({ q: spot.q, r: spot.r })
    foundCapital(state, state.civs[civId], spot.q, spot.r)
    for (const type of ['warrior', 'scout', 'worker'] as UnitType[]) {
      const near = freeAdjacent(state, spot.q, spot.r)
      if (near) addUnit(state, type, civId, near.q, near.r)
    }
  }
}

function placeBarbCamps(state: GameState, count: number): void {
  const rng = mulberry32(state.seed ^ 0xbeef)
  let placed = 0
  for (let tries = 0; tries < 600 && placed < count; tries++) {
    const q = Math.floor(rng() * state.width)
    const r = Math.floor(rng() * state.height)
    const t = tileAt(state, q, r)
    if (t.terrain === 'deep' || t.terrain === 'coast' || t.terrain === 'mountain') continue
    if (t.barbCamp) continue
    if (state.cities.some((c) => hexDistance(q, r, c.q, c.r, state.width) < 7)) continue
    t.barbCamp = true
    placed++
  }
}

export function freeAdjacent(state: GameState, q: number, r: number): { q: number; r: number } | null {
  const options = [{ q: wrapQ(state.width, q), r }, ...hexNeighbors(q, r, state.width, state.height)]
  for (const o of options) {
    const t = tileAt(state, o.q, o.r)
    if (t.terrain === 'deep' || t.terrain === 'coast' || t.terrain === 'mountain') continue
    if (unitAt(state, o.q, o.r)) continue
    if (cityAt(state, o.q, o.r)) continue
    return o
  }
  return null
}

export function addUnit(state: GameState, type: UnitType, civ: number, q: number, r: number): Unit {
  const def = UNIT_TYPES[type]
  const u: Unit = {
    id: state.nextUnitId++, type, civ, q: wrapQ(state.width, q), r,
    hp: 100, mp: def.mp, xp: 0, level: 0, sleeping: false, building: null, buildTurns: 0
  }
  state.units.push(u)
  const c = state.civs[civ]
  if (c) c.unitIds.push(u.id)
  return u
}

export function removeUnit(state: GameState, unit: Unit): void {
  state.units = state.units.filter((u) => u.id !== unit.id)
  const c = state.civs[unit.civ]
  if (c) c.unitIds = c.unitIds.filter((id) => id !== unit.id)
}

export function foundCapital(state: GameState, civ: Civ, q: number, r: number): City {
  const city = makeCity(state, civ, q, r, civ.name, true)
  claimArea(state, city)
  return city
}

export function makeCity(state: GameState, civ: Civ, q: number, r: number, name: string, capital: boolean): City {
  const city: City = {
    id: state.nextCityId++, civ: civ.id, q: wrapQ(state.width, q), r, name,
    pop: 1, food: 0, prod: 0, queue: [], buildings: [], worked: [], hp: 100, maxHp: 100, capital
  }
  state.cities.push(city)
  civ.cityIds.push(city.id)
  tileAt(state, q, r).cityId = city.id
  return city
}

export function claimArea(state: GameState, city: City): void {
  for (let dq = -2; dq <= 2; dq++) {
    for (let dr = Math.max(-2, -dq - 2); dr <= Math.min(2, -dq + 2); dr++) {
      const nr = city.r + dr
      if (nr < 0 || nr >= state.height) continue
      const t = tileAt(state, city.q + dq, nr)
      if (isLandTile(t)) t.owner = city.civ
    }
  }
}

function isLandTile(t: Tile): boolean {
  return t.terrain !== 'deep' && t.terrain !== 'coast' && t.terrain !== 'mountain'
}

export function nextCityName(state: GameState, civ: Civ): string {
  const used = new Set(state.cities.filter((c) => c.civ === civ.id).map((c) => c.name))
  const rng = mulberry32(state.seed ^ (civ.id * 7919) ^ state.nextCityId)
  for (let i = 0; i < CITY_NAMES.length; i++) {
    const n = pick(rng, CITY_NAMES)
    if (!used.has(n)) return n
  }
  return `Ville ${state.nextCityId}`
}

export function serialize(state: GameState): string {
  return JSON.stringify({ v: 1, state })
}

export function deserialize(json: string): GameState | null {
  try {
    const parsed = JSON.parse(json)
    if (!parsed || parsed.v !== 1 || !parsed.state || !Array.isArray(parsed.state.tiles)) return null
    const s = parsed.state as GameState
    s.log = Array.isArray(s.log) ? s.log : []
    return s
  } catch {
    return null
  }
}


