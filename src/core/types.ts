export type Terrain = 'deep' | 'coast' | 'plains' | 'grass' | 'desert' | 'tundra' | 'hills' | 'mountain'
export type Feature = 'none' | 'forest'
export type Resource = 'none' | 'fish' | 'wheat' | 'cattle' | 'deer' | 'stone' | 'iron' | 'horses' | 'gold' | 'gems' | 'silk' | 'spices'
export type Improvement = 'none' | 'farm' | 'mine' | 'lumber' | 'camp' | 'pasture' | 'plantation' | 'tradingpost'
export type UnitType = 'scout' | 'warrior' | 'archer' | 'swordsman' | 'horseman' | 'settler' | 'worker'
export type Building = 'granary' | 'library' | 'market' | 'workshop' | 'walls' | 'university'
export type Difficulty = 'easy' | 'normal' | 'hard'

export type ProdItem = { kind: 'unit'; type: UnitType } | { kind: 'building'; type: Building }

export interface Yield {
  f: number
  p: number
  g: number
  s: number
}

export interface Tile {
  q: number
  r: number
  terrain: Terrain
  feature: Feature
  resource: Resource
  improvement: Improvement
  owner: number
  cityId: number
  explored: boolean[]
  visible: boolean[]
  barbCamp: boolean
}

export interface Unit {
  id: number
  type: UnitType
  civ: number
  q: number
  r: number
  hp: number
  mp: number
  xp: number
  level: number
  sleeping: boolean
  building: Improvement | null
  buildTurns: number
}

export interface City {
  id: number
  civ: number
  q: number
  r: number
  name: string
  pop: number
  food: number
  prod: number
  queue: ProdItem[]
  buildings: Building[]
  worked: number[]
  hp: number
  maxHp: number
  capital: boolean
}

export interface Civ {
  id: number
  name: string
  color: string
  dark: string
  isPlayer: boolean
  alive: boolean
  gold: number
  science: number
  currentTech: string | null
  techs: string[]
  cityIds: number[]
  unitIds: number[]
  mod: number
}

export interface GameState {
  seed: number
  width: number
  height: number
  turn: number
  tiles: Tile[]
  units: Unit[]
  cities: City[]
  civs: Civ[]
  nextUnitId: number
  nextCityId: number
  phase: 'player' | 'over'
  winner: number
  difficulty: Difficulty
  log: string[]
}

export interface GameEvent {
  type: 'move' | 'attack' | 'kill' | 'city' | 'camp' | 'tech' | 'capture' | 'build' | 'produce'
  q?: number
  r?: number
  unitId?: number
  targetId?: number
  targetKind?: 'unit' | 'city'
  dmg?: number
  counterDmg?: number
  msg?: string
  path?: { q: number; r: number }[]
}
