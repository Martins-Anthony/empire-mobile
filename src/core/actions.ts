import { BUILDINGS, IMPROVEMENTS, TECHS, UNIT_TYPES } from './data'
import { hexDistance } from './hex'
import { mulberry32 } from './rng'
import {
  attackTargets, canFoundCity, cityDefenseStr, cityMaxHp, computeDamage,
  improvementOptions, idx, maxMp, moveCost, reachable, terrainDefense, tileAt, unitAt,
  unitStr, unitXpCheck, updateVisibility
} from './rules'
import { addUnit, claimArea, freeAdjacent, makeCity, nextCityName, removeUnit as removeUnitState } from './state'
import type { Building, City, GameEvent, GameState, Improvement, ProdItem, Unit, UnitType } from './types'

export function costOf(item: ProdItem): number {
  return item.kind === 'unit' ? UNIT_TYPES[item.type].cost : BUILDINGS[item.type].cost
}

export function moveUnit(state: GameState, unit: Unit, path: { q: number; r: number }[]): GameEvent[] {
  const events: GameEvent[] = []
  if (path.length === 0) return events
  let cost = 0
  for (const step of path) cost += moveCost(tileAt(state, step.q, step.r)) ?? 1
  const last = path[path.length - 1]
  unit.q = last.q
  unit.r = last.r
  unit.mp = Math.max(0, unit.mp - cost)
  unit.sleeping = false
  unit.building = null
  const t = tileAt(state, unit.q, unit.r)
  if (t.barbCamp) {
    t.barbCamp = false
    const civ = state.civs[unit.civ]
    if (civ) {
      civ.gold += 15
      civ.science += 5
    }
    events.push({ type: 'camp', q: unit.q, r: unit.r, msg: 'Campement barbare rasé ! +15 🪙 +5 🔬' })
    state.log.push(`Tour ${state.turn}: campement barbare rasé par ${civ?.name ?? 'un barbare'}.`)
  }
  updateVisibility(state, unit.civ)
  events.push({ type: 'move', unitId: unit.id, q: unit.q, r: unit.r, path })
  return events
}

export function attack(state: GameState, att: Unit, target: { kind: 'unit' | 'city'; id: number }): GameEvent[] {
  const events: GameEvent[] = []
  const def = UNIT_TYPES[att.type]
  if (def.civilian || def.rng === 0) return events
  const rng = mulberry32((state.seed ^ (state.turn << 8) ^ (att.id << 4) ^ state.units.length) >>> 0)
  if (target.kind === 'city') {
    const city = state.cities.find((c) => c.id === target.id)
    if (!city || city.civ === att.civ) return events
    const dist = hexDistance(att.q, att.r, city.q, city.r, state.width)
    if (dist > def.rng) return events
    const str = unitStr(att) * (def.rng > 1 ? 0.75 : 1)
    const dmg = computeDamage(str, cityDefenseStr(city), rng())
    city.hp -= dmg
    att.mp = 0
    events.push({ type: 'attack', unitId: att.id, targetId: city.id, targetKind: 'city', q: city.q, r: city.r, dmg })
    if (city.hp <= 0) {
      const oldCiv = state.civs[city.civ]
      const newCiv = state.civs[att.civ]
      oldCiv?.cityIds.splice(oldCiv.cityIds.indexOf(city.id), 1)
      city.civ = att.civ
      newCiv?.cityIds.push(city.id)
      city.pop = Math.max(1, Math.floor(city.pop / 2))
      city.hp = Math.round(cityMaxHp(city) * 0.35)
      city.queue = []
      state.log.push(`Tour ${state.turn}: ${city.name} a été conquise par ${newCiv?.name ?? '?'} !`)
      events.push({ type: 'capture', q: city.q, r: city.r, msg: `${city.name} conquise !` })
      if (oldCiv && oldCiv.cityIds.length === 0) state.log.push(`Tour ${state.turn}: ${oldCiv.name} a été éliminé !`)
      updateVisibility(state, att.civ)
      moveUnit(state, att, [{ q: city.q, r: city.r }])
    }
    return events
  }
  const defender = state.units.find((u) => u.id === target.id)
  if (!defender || defender.civ === att.civ) return events
  const dist = hexDistance(att.q, att.r, defender.q, defender.r, state.width)
  if (dist > def.rng) return events
  const defTile = tileAt(state, defender.q, defender.r)
  const defStr = unitStr(defender) * terrainDefense(defTile)
  const dmg = computeDamage(unitStr(att), defStr, rng())
  defender.hp -= dmg
  att.xp += Math.round(dmg / 8)
  unitXpCheck(att)
  att.mp = 0
  events.push({ type: 'attack', unitId: att.id, targetId: defender.id, targetKind: 'unit', q: defender.q, r: defender.r, dmg })
  if (defender.hp <= 0) {
    removeUnitState(state, defender)
    att.xp += 15
    unitXpCheck(att)
    events.push({ type: 'kill', unitId: att.id, targetId: defender.id, q: defender.q, r: defender.r })
    state.log.push(`Tour ${state.turn}: unité de ${state.civs[defender.civ]?.name ?? 'barbares'} détruite.`)
    if (def.rng === 1 && att.hp > 0) {
      const step = { q: defender.q, r: defender.r }
      att.q = step.q
      att.r = step.r
      events.push({ type: 'move', unitId: att.id, q: att.q, r: att.r, path: [step] })
    }
  } else {
    const defRng = UNIT_TYPES[defender.type].rng
    if (defRng > 0 && !UNIT_TYPES[defender.type].civilian && (def.rng === 1 || dist === 1)) {
      const attTile = tileAt(state, att.q, att.r)
      const counter = computeDamage(defStr, unitStr(att) * terrainDefense(attTile), rng()) * (def.rng > 1 ? 0.6 : 1)
      att.hp -= Math.round(counter)
      defender.xp += Math.round(counter / 8)
      unitXpCheck(defender)
      events.push({ type: 'attack', unitId: defender.id, targetId: att.id, targetKind: 'unit', q: att.q, r: att.r, dmg: Math.round(counter), counterDmg: Math.round(counter) })
      if (att.hp <= 0) {
        removeUnitState(state, att)
        events.push({ type: 'kill', unitId: defender.id, targetId: att.id, q: att.q, r: att.r })
        state.log.push(`Tour ${state.turn}: unité de ${state.civs[att.civ]?.name ?? '?'} détruite.`)
      }
    }
  }
  updateVisibility(state, att.civ)
  return events
}

export function tryAttackFrom(state: GameState, unit: Unit, q: number, r: number): GameEvent[] {
  const targets = attackTargets(state, unit)
  const t = targets.find((x) => x.q === q && x.r === r)
  if (!t) return []
  return attack(state, unit, { kind: t.kind, id: t.id })
}

export function foundCity(state: GameState, settler: Unit): GameEvent[] {
  if (!UNIT_TYPES[settler.type].canFound) return []
  if (!canFoundCity(state, settler.q, settler.r, settler.id)) return []
  const civ = state.civs[settler.civ]
  if (!civ) return []
  const isCapital = civ.cityIds.length === 0
  const name = isCapital ? civ.name : nextCityName(state, civ)
  const city = makeCity(state, civ, settler.q, settler.r, name, isCapital)
  claimArea(state, city)
  removeUnitState(state, settler)
  updateVisibility(state, civ.id)
  state.log.push(`Tour ${state.turn}: ${civ.name} fonde ${name} !`)
  return [{ type: 'city', q: city.q, r: city.r, msg: `${name} fondée ! 🏙️` }]
}

export function startImprovement(state: GameState, worker: Unit, imp: Improvement): GameEvent[] {
  if (!UNIT_TYPES[worker.type].canBuild) return []
  const options = improvementOptions(state, worker)
  if (!options.includes(imp)) return []
  worker.building = imp
  worker.buildTurns = IMPROVEMENTS[imp].turns
  worker.mp = 0
  return [{ type: 'build', unitId: worker.id, q: worker.q, r: worker.r, msg: `${IMPROVEMENTS[imp].name} en construction…` }]
}

export function cancelImprovement(state: GameState, worker: Unit): void {
  worker.building = null
  worker.buildTurns = 0
}

export function toggleSleep(state: GameState, unit: Unit): void {
  unit.sleeping = !unit.sleeping
  if (unit.sleeping) unit.mp = 0
}

export function resetMp(state: GameState, civId: number): void {
  for (const u of state.units) {
    if (u.civ === civId) {
      u.mp = maxMp(u)
      u.sleeping = false
    }
  }
}

export function enqueueProduction(state: GameState, city: City, item: ProdItem): string | null {
  if (city.queue.length >= 4) return 'File pleine (4 max).'
  if (item.kind === 'unit') {
    const def = UNIT_TYPES[item.type]
    if (def.reqTech && !state.civs[city.civ].techs.includes(def.reqTech)) return `Technologie requise : ${TECHS[def.reqTech].name}.`
  } else {
    const def = BUILDINGS[item.type]
    if (city.buildings.includes(item.type)) return 'Bâtiment déjà construit.'
    if (def.reqTech && !state.civs[city.civ].techs.includes(def.reqTech)) return `Technologie requise : ${TECHS[def.reqTech].name}.`
  }
  city.queue.push(item)
  return null
}

export function clearProduction(state: GameState, city: City): void {
  city.queue = []
  city.prod = 0
}

export function setResearch(state: GameState, civId: number, techId: string | null): string | null {
  const civ = state.civs[civId]
  if (!civ) return 'Civilisation inconnue.'
  if (techId === null) {
    civ.currentTech = null
    return null
  }
  const tech = TECHS[techId]
  if (!tech) return 'Technologie inconnue.'
  if (civ.techs.includes(techId)) return 'Déjà recherchée.'
  for (const r of tech.req) if (!civ.techs.includes(r)) return `Prérequis : ${TECHS[r].name}.`
  civ.currentTech = techId
  return null
}

export function produceItem(state: GameState, city: City, item: ProdItem): GameEvent[] {
  const events: GameEvent[] = []
  if (item.kind === 'building') {
    city.buildings.push(item.type as Building)
    if (item.type === 'walls') {
      city.maxHp = cityMaxHp(city)
      city.hp = Math.min(city.maxHp, city.hp + 50)
    }
    state.log.push(`Tour ${state.turn}: ${city.name} a construit ${BUILDINGS[item.type].name}.`)
    events.push({ type: 'produce', q: city.q, r: city.r, msg: `${BUILDINGS[item.type].icon} ${BUILDINGS[item.type].name} construit à ${city.name}` })
  } else {
    const spot = unitAt(state, city.q, city.r) ? freeAdjacent(state, city.q, city.r) : { q: city.q, r: city.r }
    if (spot) {
      const u = addUnit(state, item.type as UnitType, city.civ, spot.q, spot.r)
      u.mp = 0
      state.log.push(`Tour ${state.turn}: ${city.name} a produit un ${UNIT_TYPES[item.type].name}.`)
      events.push({ type: 'produce', unitId: u.id, q: spot.q, r: spot.r, msg: `${UNIT_TYPES[item.type].icon} ${UNIT_TYPES[item.type].name} produit à ${city.name}` })
    }
  }
  return events
}

export function disbandUnit(state: GameState, unit: Unit): void {
  const civ = state.civs[unit.civ]
  if (civ) civ.gold += 5
  removeUnitState(state, unit)
}

export function moveOrAttack(state: GameState, unit: Unit, q: number, r: number): GameEvent[] {
  if (unit.sleeping) return []
  const events = tryAttackFrom(state, unit, q, r)
  if (events.length > 0) return events
  const reach = reachable(state, unit)
  const entry = reach.get(idx(state.width, q, r))
  if (entry) return moveUnit(state, unit, entry.path)
  return []
}
