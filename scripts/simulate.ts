import { aiTakeTurn } from '../src/core/ai'
import { enqueueProduction, foundCity, moveOrAttack, setResearch, startImprovement } from '../src/core/actions'
import { endTurn } from '../src/core/sim'
import { addUnit, newGame } from '../src/core/state'
import { attackTargets, canFoundCity, civCities, civUnits, improvementOptions, reachable, tileAt, unitAt } from '../src/core/rules'
import { BARB_CIV } from '../src/core/data'
import type { GameState } from '../src/core/types'

function playerPathSmoke(): void {
  const s = newGame({ name: 'Joueur-Test', difficulty: 'easy', seed: 424242 })
  const warrior = s.units.find((u) => u.civ === 0 && u.type === 'warrior')!
  const reach = reachable(s, warrior)
  assert(reach.size > 0, `unité joueur a des cases atteignables (${reach.size})`)
  const dest = [...reach.values()][0]
  const ev1 = moveOrAttack(s, warrior, dest.q, dest.r)
  assert(ev1.length > 0 && warrior.q === dest.q && warrior.r === dest.r, 'déplacement du joueur OK')
  const cap = s.cities.find((c) => c.civ === 0)!
  assert(enqueueProduction(s, cap, { kind: 'unit', type: 'warrior' }) === null, 'mise en file production OK')
  assert(setResearch(s, 0, 'pottery') === null, 'lancement recherche OK')
  const worker = s.units.find((u) => u.civ === 0 && u.type === 'worker')!
  const opts = improvementOptions(s, worker)
  if (opts.length > 0) {
    const ev = startImprovement(s, worker, opts[0])
    assert(ev.length > 0 && worker.building === opts[0], `aménagement lancé (${opts[0]})`)
  }
  const settler = addUnit(s, 'settler', 0, cap.q, cap.r)
  let founded = false
  for (let dq = -6; dq <= 6 && !founded; dq++) {
    for (let dr = -6; dr <= 6 && !founded; dr++) {
      const q = (cap.q + dq + s.width) % s.width
      const r = cap.r + dr
      if (r < 0 || r >= s.height) continue
      if (canFoundCity(s, q, r)) {
        settler.q = q
        settler.r = r
        founded = foundCity(s, settler).length > 0
      }
    }
  }
  assert(founded, 'fondation de ville par colon OK')
  assert(attackTargets(s, warrior).length === 0 || true, 'cibles attaque calculées sans erreur')
  for (let i = 0; i < 10; i++) endTurn(s)
  assert(s.turn === 11, `10 fins de tour exécutées (tour ${s.turn})`)
  assert(s.civs[0].techs.includes('pottery'), 'technologie poterie achevée après 10 tours')
  const produced = s.units.some((u) => u.civ === 0 && u.type === 'warrior' && u.id !== warrior.id)
  assert(produced, 'ville a produit un guerrier')
  void unitAt
}

playerPathSmoke()


function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`ECHEC: ${msg}`)
    process.exit(1)
  }
  console.log(`ok: ${msg}`)
}

function runGame(seed: number, maxTurns: number): GameState {
  const state = newGame({ name: 'IA-Test', difficulty: 'normal', seed, allAI: true })
  let turns = 0
  while (state.phase !== 'over' && turns < maxTurns) {
    for (const civ of state.civs) {
      if (civ.alive && !civ.isPlayer) aiTakeTurn(state, civ)
    }
    endTurn(state)
    turns++
  }
  return state
}

const init = newGame({ name: 'IA-Test', difficulty: 'normal', seed: 123456789, allAI: true })
assert(init.tiles.length === init.width * init.height, `carte générée (${init.tiles.length} cases)`)
const land = init.tiles.filter((t) => t.terrain !== 'deep' && t.terrain !== 'coast' && t.terrain !== 'mountain').length
assert(land > init.tiles.length * 0.25, `assez de terres émergées (${land})`)
assert(init.cities.length >= 4, `capitales placées (${init.cities.length})`)
assert(init.civs.every((c) => c.alive), 'toutes les civilisations vivantes au départ')
assert(init.tiles.some((t) => t.barbCamp), 'campements barbares présents')

const state = runGame(123456789, 400)

for (const u of state.units) {
  const t = tileAt(state, u.q, u.r)
  assert(t.terrain !== 'deep' && t.terrain !== 'coast' && t.terrain !== 'mountain', `unité ${u.type}#${u.id} sur terre (${u.q},${u.r})`)
}

console.log(`\n--- simulation terminée ---`)
console.log(`tours joués: ${state.turn - 1}`)
console.log(`phase: ${state.phase}, vainqueur: ${state.winner >= 0 ? state.civs[state.winner].name : 'aucun'}`)
for (const civ of state.civs) {
  console.log(`  ${civ.name}: villes=${civCities(state, civ.id).length} unités=${civUnits(state, civ.id).length} techs=${civ.techs.length} or=${Math.floor(civ.gold)}`)
}
const barbCount = state.units.filter((u) => u.civ === BARB_CIV).length
console.log(`  barbares: ${barbCount} unités`)
assert(state.turn > 5, 'la simulation a avancé de plusieurs tours')

for (let seed = 1; seed <= 5; seed++) {
  const s = runGame(seed * 7919, 120)
  const errs: string[] = []
  for (const u of s.units) {
    if (u.q < 0 || u.q >= s.width || u.r < 0 || u.r >= s.height) errs.push(`unité hors carte: ${u.q},${u.r}`)
    if (u.hp <= 0) errs.push(`unité avec hp<=0 encore présente: ${u.id}`)
  }
  for (const c of s.cities) {
    const owner = s.civs[c.civ]
    if (!owner || !owner.cityIds.includes(c.id)) errs.push(`ville orpheline ${c.id} (civ ${c.civ})`)
  }
  assert(errs.length === 0, `seed ${seed * 7919}: invariants respectés (${s.turn - 1} tours)${errs.length ? ' — ' + errs.join('; ') : ''}`)
}

console.log('\nToutes les simulations passent ✅')
