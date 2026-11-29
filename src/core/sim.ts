import { aiTakeTurn, barbTurn } from './ai'
import { costOf, produceItem, resetMp } from './actions'
import { TECHS, IMPROVEMENTS, UNIT_TYPES, growNeed } from './data'
import { hexDistance } from './hex'
import { mulberry32 } from './rng'
import { civCities, civUnits, cityDefenseStr, computeDamage, recomputeWorked, terrainDefense, tileAt, cityYields, unitStr, updateVisibility } from './rules'
import { removeUnit } from './state'
import type { GameEvent, GameState } from './types'

function cityBombard(state: GameState): GameEvent[] {
  const events: GameEvent[] = []
  const rng = mulberry32((state.seed ^ Math.imul(state.turn, 7919)) >>> 0)
  for (const city of state.cities) {
    for (const u of [...state.units]) {
      if (u.civ === city.civ) continue
      if (hexDistance(u.q, u.r, city.q, city.r, state.width) !== 1) continue
      const defTile = tileAt(state, u.q, u.r)
      const dmg = Math.round(computeDamage(cityDefenseStr(city), unitStr(u) * terrainDefense(defTile), rng()) * 0.45)
      u.hp -= dmg
      events.push({ type: 'attack', targetId: u.id, targetKind: 'unit', q: u.q, r: u.r, dmg })
      if (u.hp <= 0) {
        removeUnit(state, u)
        events.push({ type: 'kill', targetId: u.id, q: u.q, r: u.r })
      }
    }
  }
  return events
}

export function economyTurn(state: GameState): GameEvent[] {
  const events: GameEvent[] = []
  for (const civ of state.civs) {
    if (!civ.alive) continue
    let gold = 0
    let science = 0
    for (const city of civCities(state, civ.id)) {
      recomputeWorked(state, city)
      const y = cityYields(state, city)
      city.food += y.f
      const need = growNeed(city.pop)
      while (city.food >= need) {
        city.food -= need
        city.pop++
      }
      city.prod += y.p * civ.mod
      while (city.queue.length > 0 && city.prod >= costOf(city.queue[0])) {
        const item = city.queue.shift()!
        city.prod -= costOf(item)
        events.push(...produceItem(state, city, item))
      }
      gold += y.g * civ.mod
      science += y.s * civ.mod
    }
    const upkeep = civUnits(state, civ.id).filter((u) => !UNIT_TYPES[u.type].civilian).length
    civ.gold += gold - upkeep
    civ.science += science
    if (civ.currentTech) {
      const tech = TECHS[civ.currentTech]
      if (tech && civ.science >= tech.cost) {
        civ.science -= tech.cost
        civ.techs.push(civ.currentTech)
        const name = tech.name
        civ.currentTech = null
        state.log.push(`Tour ${state.turn}: ${civ.name} découvre « ${name} » !`)
        events.push({ type: 'tech', msg: `${tech.icon} ${civ.name} découvre ${name} !` })
      }
    }
  }
  for (const u of [...state.units]) {
    if (u.building) {
      u.buildTurns--
      if (u.buildTurns <= 0) {
        const t = tileAt(state, u.q, u.r)
        t.improvement = u.building
        const imp = IMPROVEMENTS[u.building]
        events.push({ type: 'build', q: u.q, r: u.r, msg: `${imp.icon} ${imp.name} terminé !` })
        state.log.push(`Tour ${state.turn}: ${imp.name} terminé.`)
        u.building = null
      }
    }
  }
  return events
}

export function checkVictory(state: GameState): void {
  for (const civ of state.civs) civ.alive = civCities(state, civ.id).length > 0
  const alive = state.civs.filter((c) => c.alive)
  if (alive.length === 1) {
    state.phase = 'over'
    state.winner = alive[0].id
    state.log.push(`Tour ${state.turn}: ${alive[0].name} remporte la partie !`)
  } else if (alive.length === 0) {
    state.phase = 'over'
    state.winner = -1
  }
}

export function endTurn(state: GameState): GameEvent[] {
  const events: GameEvent[] = []
  for (const civ of state.civs) {
    if (!civ.alive || civ.isPlayer) continue
    aiTakeTurn(state, civ)
  }
  barbTurn(state)
  events.push(...cityBombard(state))
  events.push(...economyTurn(state))
  for (const civ of state.civs) {
    if (civ.alive) updateVisibility(state, civ.id)
  }
  checkVictory(state)
  state.turn++
  resetMp(state, 0)
  return events
}
