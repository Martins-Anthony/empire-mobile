import { BARB_CIV, DIFFICULTY, IMPROVEMENTS, TECH_LIST, UNIT_TYPES } from './data'
import { hexDistance, hexNeighbors, hexRing } from './hex'
import { mulberry32, pick, rand } from './rng'
import { attack, enqueueProduction, foundCity, moveUnit, resetMp, startImprovement } from './actions'
import { addUnit, freeAdjacent } from './state'
import {
  attackTargets, bestImprovement, canFoundCity, civCities, civUnits, idx, isLand, maxMp,
  reachable, tileAt, unitAt, unitStr, updateVisibility
} from './rules'
import type { Building, City, Civ, GameState, ProdItem, Unit } from './types'

function hexRingList(state: GameState, q: number, r: number, dist: number) {
  return hexRing(q, r, dist, state.width, state.height)
}

export function aiTakeTurn(state: GameState, civ: Civ): void {
  resetMp(state, civ.id)
  if (!civ.currentTech) civ.currentTech = chooseTech(state, civ)
  for (const city of civCities(state, civ.id)) {
    if (city.queue.length === 0) {
      const item = chooseProduction(state, civ, city)
      if (item) enqueueProduction(state, city, item)
    }
  }
  const rng = mulberry32(((state.seed ^ Math.imul(state.turn, 2654435761) ^ Math.imul(civ.id + 1, 97)) >>> 0))
  const aggression = DIFFICULTY[state.difficulty].aggression
  for (const u of [...civUnits(state, civ.id)]) {
    if (!state.units.includes(u)) continue
    if (u.building) continue
    const def = UNIT_TYPES[u.type]
    if (def.canBuild) workerLogic(state, civ, u, rng)
    else if (def.canFound) settlerLogic(state, civ, u, rng)
    else if (u.type === 'scout') exploreLogic(state, civ, u, rng)
    else militaryLogic(state, civ, u, rng, aggression)
  }
  updateVisibility(state, civ.id)
}

function chooseTech(state: GameState, civ: Civ): string | null {
  const available = TECH_LIST.filter((t) => !civ.techs.includes(t.id) && t.req.every((r) => civ.techs.includes(r)))
  if (available.length === 0) return null
  available.sort((a, b) => a.era - b.era || a.cost - b.cost)
  return available[0].id
}

function hasImprovementWork(state: GameState, city: City): boolean {
  for (const h of hexRingList(state, city.q, city.r, 3)) {
    const t = tileAt(state, h.q, h.r)
    if (t.owner === city.civ && isLand(t) && t.improvement === 'none' && bestImprovement(state, t)) return true
  }
  return false
}

function threatened(state: GameState, city: City): boolean {
  for (const u of state.units) {
    if (u.civ === city.civ || u.civ === BARB_CIV) continue
    if (hexDistance(u.q, u.r, city.q, city.r, state.width) <= 5) return true
  }
  return false
}

function chooseProduction(state: GameState, civ: Civ, city: City): ProdItem | null {
  const units = civUnits(state, civ.id)
  const military = units.filter((u) => !UNIT_TYPES[u.type].civilian).length
  const workers = units.filter((u) => u.type === 'worker').length
  const settlers = units.filter((u) => u.type === 'settler').length
  const cities = civCities(state, civ.id).length
  const has = (b: Building) => city.buildings.includes(b)
  const rng = mulberry32((state.seed ^ state.turn ^ city.id) >>> 0)
  if (workers < 2 && hasImprovementWork(state, city)) return { kind: 'unit', type: 'worker' }
  if (settlers < 1 && cities < 3 && state.turn < 90) return { kind: 'unit', type: 'settler' }
  if (military < cities * 2 + 1) {
    if (civ.techs.includes('bronze_working') && rand(rng, 0, 1) < 0.4) return { kind: 'unit', type: 'swordsman' }
    if (civ.techs.includes('horseback_riding') && rand(rng, 0, 1) < 0.25) return { kind: 'unit', type: 'horseman' }
    if (civ.techs.includes('archery') && rand(rng, 0, 1) < 0.45) return { kind: 'unit', type: 'archer' }
    return { kind: 'unit', type: 'warrior' }
  }
  if (!has('granary') && civ.techs.includes('pottery')) return { kind: 'building', type: 'granary' }
  if (!has('library') && civ.techs.includes('writing')) return { kind: 'building', type: 'library' }
  if (!has('market') && civ.techs.includes('currency')) return { kind: 'building', type: 'market' }
  if (!has('workshop') && civ.techs.includes('mathematics')) return { kind: 'building', type: 'workshop' }
  if (!has('walls') && civ.techs.includes('construction') && threatened(state, city)) return { kind: 'building', type: 'walls' }
  if (!has('university') && civ.techs.includes('education')) return { kind: 'building', type: 'university' }
  if (military < cities * 3) {
    if (civ.techs.includes('bronze_working') && rand(rng, 0, 1) < 0.5) return { kind: 'unit', type: 'swordsman' }
    if (civ.techs.includes('archery') && rand(rng, 0, 1) < 0.4) return { kind: 'unit', type: 'archer' }
    return { kind: 'unit', type: 'warrior' }
  }
  if (state.turn % 6 === 0) return { kind: 'unit', type: 'scout' }
  return null
}

function moveToward(state: GameState, u: Unit, tq: number, tr: number, rng: () => number): boolean {
  const reach = reachable(state, u)
  if (reach.size === 0) return false
  const targetIdx = idx(state.width, tq, tr)
  const direct = reach.get(targetIdx)
  if (direct) {
    moveUnit(state, u, direct.path)
    return true
  }
  let bestI = -1
  let bestScore = -Infinity
  for (const [i, e] of reach) {
    let score = -hexDistance(e.q, e.r, tq, tr, state.width) + rand(rng, 0, 0.6)
    for (const n of hexNeighbors(e.q, e.r, state.width, state.height)) {
      const eu = unitAt(state, n.q, n.r)
      if (eu && eu.civ !== u.civ && unitStr(eu) > unitStr(u)) score -= 2.5
    }
    if (score > bestScore) {
      bestScore = score
      bestI = i
    }
  }
  if (bestI >= 0) {
    moveUnit(state, u, reach.get(bestI)!.path)
    return true
  }
  return false
}

function workerLogic(state: GameState, civ: Civ, u: Unit, rng: () => number): void {
  const here = tileAt(state, u.q, u.r)
  if (here.owner === civ.id && here.improvement === 'none') {
    const imp = bestImprovement(state, here)
    if (imp) {
      startImprovement(state, u, imp)
      return
    }
  }
  let target: { q: number; r: number; score: number } | null = null
  for (const h of hexRingList(state, u.q, u.r, 8)) {
    const t = tileAt(state, h.q, h.r)
    if (t.owner !== civ.id || !isLand(t) || t.improvement !== 'none') continue
    const imp = bestImprovement(state, t)
    if (!imp) continue
    const score = IMPROVEMENTS[imp].y.p * 2 + IMPROVEMENTS[imp].y.f * 2 + IMPROVEMENTS[imp].y.g + rand(rng, 0, 1)
      - hexDistance(h.q, h.r, u.q, u.r, state.width) * 0.2
    if (!target || score > target.score) target = { q: h.q, r: h.r, score }
  }
  if (target) moveToward(state, u, target.q, target.r, rng)
  else exploreLogic(state, civ, u, rng)
}

function settlerLogic(state: GameState, civ: Civ, u: Unit, rng: () => number): void {
  if (canFoundCity(state, u.q, u.r, u.id)) {
    const own = civCities(state, civ.id)
    const minDist = own.length === 0 ? 0 : Math.min(...own.map((c) => hexDistance(u.q, u.r, c.q, c.r, state.width)))
    if (minDist >= 5) {
      foundCity(state, u)
      return
    }
  }
  let target: { q: number; r: number; score: number } | null = null
  for (const h of hexRingList(state, u.q, u.r, 12)) {
    if (!canFoundCity(state, h.q, h.r, u.id)) continue
    let score = rand(rng, 0, 2)
    for (const n of hexRingList(state, h.q, h.r, 2)) {
      const t = tileAt(state, n.q, n.r)
      if (t.terrain === 'coast') score += 1.5
      if (t.terrain === 'hills') score += 1
      if (t.resource !== 'none') score += 1.5
      if (t.feature === 'forest') score += 0.5
    }
    const own = civCities(state, civ.id)
    const dOwn = own.length === 0 ? 99 : Math.min(...own.map((c) => hexDistance(h.q, h.r, c.q, c.r, state.width)))
    score += Math.min(4, dOwn) * 0.8
    if (!target || score > target.score) target = { q: h.q, r: h.r, score }
  }
  if (target) moveToward(state, u, target.q, target.r, rng)
}

function exploreLogic(state: GameState, civ: Civ, u: Unit, rng: () => number): void {
  let target: { q: number; r: number } | null = null
  let bestD = Infinity
  for (let i = 0; i < 60; i++) {
    const q = Math.floor(rand(rng, 0, state.width))
    const r = Math.floor(rand(rng, 0, state.height))
    const t = tileAt(state, q, r)
    if (t.explored[civ.id]) continue
    const d = hexDistance(q, r, u.q, u.r, state.width)
    if (d < bestD) {
      bestD = d
      target = { q, r }
    }
  }
  if (target) {
    moveToward(state, u, target.q, target.r, rng)
    return
  }
  const reach = reachable(state, u)
  const entries = [...reach.values()]
  if (entries.length > 0) moveUnit(state, u, pick(rng, entries).path)
}

function militaryLogic(state: GameState, civ: Civ, u: Unit, rng: () => number, aggression: number): void {
  const def = UNIT_TYPES[u.type]
  const targets = attackTargets(state, u)
  if (targets.length > 0 && rand(rng, 0, 1) < aggression) {
    targets.sort((a, b) => {
      const ah = a.kind === 'unit' ? (state.units.find((x) => x.id === a.id)?.hp ?? 0) : 0
      const bh = b.kind === 'unit' ? (state.units.find((x) => x.id === b.id)?.hp ?? 0) : 0
      return ah - bh
    })
    attack(state, u, { kind: targets[0].kind, id: targets[0].id })
    return
  }
  let nearest: { q: number; r: number; d: number } | null = null
  for (const eu of state.units) {
    if (eu.civ === civ.id) continue
    const d = hexDistance(eu.q, eu.r, u.q, u.r, state.width)
    if (d <= 12 && (!nearest || d < nearest.d)) nearest = { q: eu.q, r: eu.r, d }
  }
  for (const c of state.cities) {
    if (c.civ === civ.id) continue
    const d = hexDistance(c.q, c.r, u.q, u.r, state.width)
    if (d <= 14 && (!nearest || d < nearest.d)) nearest = { q: c.q, r: c.r, d }
  }
  if (nearest && nearest.d > def.rng) {
    moveToward(state, u, nearest.q, nearest.r, rng)
  } else if (!nearest) {
    exploreLogic(state, civ, u, rng)
  }
}

export function barbTurn(state: GameState): void {
  const rng = mulberry32(((state.seed ^ Math.imul(state.turn + 1, 40503)) >>> 0))
  const barbs = state.units.filter((u) => u.civ === BARB_CIV)
  for (const u of barbs) {
    u.mp = maxMp(u)
    u.sleeping = false
  }
  for (const u of [...barbs]) {
    let nearest: { q: number; r: number; d: number; kind: 'unit' | 'city'; id: number } | null = null
    for (const eu of state.units) {
      if (eu.civ === BARB_CIV) continue
      const d = hexDistance(eu.q, eu.r, u.q, u.r, state.width)
      if (d <= 10 && (!nearest || d < nearest.d)) nearest = { q: eu.q, r: eu.r, d, kind: 'unit', id: eu.id }
    }
    if (nearest && nearest.d === 1) {
      attack(state, u, { kind: nearest.kind, id: nearest.id })
    } else if (nearest) {
      moveToward(state, u, nearest.q, nearest.r, rng)
    } else {
      const opts = hexNeighbors(u.q, u.r, state.width, state.height).filter((n) => {
        const t = tileAt(state, n.q, n.r)
        return t.terrain !== 'deep' && t.terrain !== 'coast' && t.terrain !== 'mountain' && !unitAt(state, n.q, n.r)
      })
      if (opts.length > 0) {
        const n = pick(rng, opts)
        moveUnit(state, u, [n])
      }
    }
  }
  if (state.turn % 4 === 0) {
    const total = state.units.filter((u) => u.civ === BARB_CIV).length
    if (total >= 10) return
    for (const t of state.tiles) {
      if (!t.barbCamp) continue
      const near = state.units.filter((u) => u.civ === BARB_CIV && hexDistance(u.q, u.r, t.q, t.r, state.width) <= 3).length
      if (near >= 1) continue
      const spot = freeAdjacent(state, t.q, t.r) ?? { q: t.q, r: t.r }
      if (!unitAt(state, spot.q, spot.r)) addUnit(state, 'warrior', BARB_CIV, spot.q, spot.r)
      break
    }
  }
}
