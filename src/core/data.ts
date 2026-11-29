import type { Building, Difficulty, Improvement, Resource, Terrain, UnitType, Yield, Tile } from './types'

export const GROW_BASE = 10
export const GROW_LINEAR = 6
export const BARB_CIV = -1

export function growNeed(pop: number): number {
  return GROW_BASE + pop * GROW_LINEAR
}

export function addYield(a: Yield, b: Yield): Yield {
  return { f: a.f + b.f, p: a.p + b.p, g: a.g + b.g, s: a.s + b.s }
}

export const EMPTY_YIELD: Yield = { f: 0, p: 0, g: 0, s: 0 }

export const TERRAIN_INFO: Record<Terrain, { name: string; c0: string; c1: string; y: Yield; passable: boolean }> = {
  deep: { name: 'Océan profond', c0: '#0d4470', c1: '#061e38', y: { f: 0, p: 0, g: 0, s: 0 }, passable: false },
  coast: { name: 'Côte', c0: '#2a7ab5', c1: '#124a7c', y: { f: 1, p: 0, g: 0, s: 0 }, passable: false },
  plains: { name: 'Plaines', c0: '#c9a95e', c1: '#a0813c', y: { f: 2, p: 1, g: 0, s: 0 }, passable: true },
  grass: { name: 'Prairies', c0: '#74b352', c1: '#4a8a37', y: { f: 2, p: 0, g: 0, s: 0 }, passable: true },
  desert: { name: 'Désert', c0: '#e6c87f', c1: '#c2a054', y: { f: 0, p: 0, g: 0, s: 0 }, passable: true },
  tundra: { name: 'Toundra', c0: '#d0d8d0', c1: '#a2ac9f', y: { f: 1, p: 0, g: 0, s: 0 }, passable: true },
  hills: { name: 'Collines', c0: '#a5905a', c1: '#7c683c', y: { f: 1, p: 1, g: 0, s: 0 }, passable: true },
  mountain: { name: 'Montagne', c0: '#93939e', c1: '#585862', y: { f: 0, p: 0, g: 0, s: 0 }, passable: false }
}

export const FEATURE_INFO = {
  forest: { name: 'Forêt', y: { f: 0, p: 1, g: 0, s: 0 } as Yield }
}

export const RESOURCE_INFO: Record<Resource, { name: string; icon: string; y: Yield; strategic?: boolean }> = {
  none: { name: '', icon: '', y: { f: 0, p: 0, g: 0, s: 0 } },
  fish: { name: 'Poisson', icon: '🐟', y: { f: 2, p: 0, g: 0, s: 0 } },
  wheat: { name: 'Blé', icon: '🌾', y: { f: 1, p: 0, g: 0, s: 0 } },
  cattle: { name: 'Bétail', icon: '🐄', y: { f: 1, p: 1, g: 0, s: 0 } },
  deer: { name: 'Gibier', icon: '🦌', y: { f: 1, p: 0, g: 0, s: 0 } },
  stone: { name: 'Pierre', icon: '🪨', y: { f: 0, p: 1, g: 0, s: 0 } },
  iron: { name: 'Fer', icon: '⚙️', y: { f: 0, p: 1, g: 0, s: 0 }, strategic: true },
  horses: { name: 'Chevaux', icon: '🐎', y: { f: 0, p: 1, g: 0, s: 0 }, strategic: true },
  gold: { name: 'Or', icon: '🪙', y: { f: 0, p: 0, g: 3, s: 0 } },
  gems: { name: 'Gemmes', icon: '💎', y: { f: 0, p: 0, g: 2, s: 0 } },
  silk: { name: 'Soie', icon: '🧣', y: { f: 0, p: 0, g: 2, s: 0 } },
  spices: { name: 'Épices', icon: '🌶️', y: { f: 0, p: 0, g: 2, s: 0 } }
}

export const IMPROVEMENTS: Record<
  Improvement,
  { name: string; icon: string; turns: number; reqTech: string | null; y: Yield; valid: (t: Tile) => boolean }
> = {
  none: { name: '', icon: '', turns: 0, reqTech: null, y: { f: 0, p: 0, g: 0, s: 0 }, valid: () => false },
  farm: {
    name: 'Ferme', icon: '🌿', turns: 3, reqTech: null,
    y: { f: 1, p: 0, g: 0, s: 0 },
    valid: (t) => (t.terrain === 'plains' || t.terrain === 'grass' || t.terrain === 'desert') && t.resource !== 'fish'
  },
  mine: {
    name: 'Mine', icon: '⛏️', turns: 3, reqTech: 'mining',
    y: { f: 0, p: 1, g: 0, s: 0 },
    valid: (t) => t.terrain === 'hills'
  },
  lumber: {
    name: 'Scierie', icon: '🪓', turns: 3, reqTech: null,
    y: { f: 0, p: 1, g: 0, s: 0 },
    valid: (t) => t.feature === 'forest'
  },
  camp: {
    name: 'Camp de chasse', icon: '🏕️', turns: 2, reqTech: null,
    y: { f: 1, p: 0, g: 0, s: 0 },
    valid: (t) => t.terrain === 'tundra' || t.terrain === 'plains' || t.terrain === 'grass'
  },
  pasture: {
    name: 'Pâturage', icon: '🐑', turns: 3, reqTech: 'animal_husbandry',
    y: { f: 0, p: 1, g: 0, s: 0 },
    valid: (t) => (t.terrain === 'grass' || t.terrain === 'plains') && (t.resource === 'cattle' || t.resource === 'horses')
  },
  plantation: {
    name: 'Plantation', icon: '🍇', turns: 3, reqTech: 'currency',
    y: { f: 0, p: 0, g: 2, s: 0 },
    valid: (t) => (t.terrain === 'grass' || t.terrain === 'desert') && (t.resource === 'spices' || t.resource === 'silk')
  },
  tradingpost: {
    name: 'Comptoir commercial', icon: '💰', turns: 3, reqTech: 'currency',
    y: { f: 0, p: 0, g: 3, s: 1 },
    valid: (t) => t.terrain !== 'deep' && t.terrain !== 'coast' && t.terrain !== 'mountain'
  }
}

export const UNIT_TYPES: Record<
  UnitType,
  { name: string; icon: string; cost: number; mp: number; str: number; rng: number; sight: number; reqTech: string | null; civilian: boolean; canFound: boolean; canBuild: boolean }
> = {
  scout: { name: 'Éclaireur', icon: '🧭', cost: 15, mp: 3, str: 2, rng: 1, sight: 3, reqTech: null, civilian: false, canFound: false, canBuild: false },
  warrior: { name: 'Guerrier', icon: '⚔️', cost: 20, mp: 2, str: 4, rng: 1, sight: 2, reqTech: null, civilian: false, canFound: false, canBuild: false },
  archer: { name: 'Archer', icon: '🏹', cost: 25, mp: 2, str: 3, rng: 2, sight: 2, reqTech: 'archery', civilian: false, canFound: false, canBuild: false },
  swordsman: { name: 'Épéiste', icon: '🗡️', cost: 40, mp: 2, str: 6, rng: 1, sight: 2, reqTech: 'bronze_working', civilian: false, canFound: false, canBuild: false },
  horseman: { name: 'Cavalier', icon: '🐴', cost: 50, mp: 4, str: 7, rng: 1, sight: 2, reqTech: 'horseback_riding', civilian: false, canFound: false, canBuild: false },
  settler: { name: 'Colon', icon: '🚩', cost: 40, mp: 2, str: 0, rng: 0, sight: 2, reqTech: null, civilian: true, canFound: true, canBuild: false },
  worker: { name: 'Ouvrier', icon: '🔨', cost: 25, mp: 2, str: 0, rng: 0, sight: 2, reqTech: null, civilian: true, canFound: false, canBuild: true }
}

export const BUILDINGS: Record<Building, { name: string; icon: string; cost: number; y: Yield; def: number; reqTech: string | null }> = {
  granary: { name: 'Grenier', icon: '🏺', cost: 40, y: { f: 2, p: 0, g: 0, s: 0 }, def: 0, reqTech: 'pottery' },
  library: { name: 'Bibliothèque', icon: '📚', cost: 50, y: { f: 0, p: 0, g: 0, s: 2 }, def: 0, reqTech: 'writing' },
  market: { name: 'Marché', icon: '🏪', cost: 60, y: { f: 0, p: 0, g: 3, s: 0 }, def: 0, reqTech: 'currency' },
  workshop: { name: 'Atelier', icon: '⚒️', cost: 70, y: { f: 0, p: 2, g: 0, s: 0 }, def: 0, reqTech: 'mathematics' },
  walls: { name: 'Murailles', icon: '🧱', cost: 60, y: { f: 0, p: 0, g: 0, s: 0 }, def: 6, reqTech: 'construction' },
  university: { name: 'Université', icon: '🎓', cost: 90, y: { f: 0, p: 0, g: 0, s: 4 }, def: 0, reqTech: 'education' }
}

export interface TechDef {
  id: string
  name: string
  icon: string
  cost: number
  era: number
  req: string[]
  desc: string
}

export const TECHS: Record<string, TechDef> = {
  pottery: { id: 'pottery', name: 'Poterie', icon: '🏺', cost: 12, era: 0, req: [], desc: 'Débloque le Grenier (+2 nourriture).' },
  agriculture: { id: 'agriculture', name: 'Agriculture', icon: '🌾', cost: 12, era: 0, req: [], desc: 'Débloque la Ferme (+1 nourriture).' },
  mining: { id: 'mining', name: 'Exploitation minière', icon: '⛏️', cost: 18, era: 0, req: ['agriculture'], desc: 'Débloque la Mine (+1 production sur les collines).' },
  archery: { id: 'archery', name: "Tir à l'arc", icon: '🏹', cost: 20, era: 0, req: ['agriculture'], desc: 'Débloque l\'Archer (attaque à distance 2).' },
  animal_husbandry: { id: 'animal_husbandry', name: 'Élevage', icon: '🐄', cost: 22, era: 0, req: ['agriculture'], desc: 'Débloque le Pâturage et révèle les Chevaux.' },
  bronze_working: { id: 'bronze_working', name: 'Travail du bronze', icon: '⚒️', cost: 30, era: 0, req: ['mining'], desc: 'Débloque l\'Épéiste (force 6).' },
  writing: { id: 'writing', name: 'Écriture', icon: '📜', cost: 35, era: 1, req: ['pottery'], desc: 'Débloque la Bibliothèque (+2 science).' },
  currency: { id: 'currency', name: 'Monnaie', icon: '🪙', cost: 45, era: 1, req: ['writing'], desc: 'Débloque le Marché, la Plantation et le Comptoir commercial.' },
  mathematics: { id: 'mathematics', name: 'Mathématiques', icon: '➗', cost: 55, era: 1, req: ['writing'], desc: 'Débloque l\'Atelier (+2 production).' },
  horseback_riding: { id: 'horseback_riding', name: 'Équitation', icon: '🐴', cost: 60, era: 1, req: ['animal_husbandry'], desc: 'Débloque le Cavalier (force 7, 4 mouvements).' },
  construction: { id: 'construction', name: 'Construction', icon: '🧱', cost: 65, era: 1, req: ['mathematics'], desc: 'Débloque les Murailles (ville plus résistante).' },
  education: { id: 'education', name: 'Éducation', icon: '🎓', cost: 80, era: 2, req: ['mathematics'], desc: 'Débloque l\'Université (+4 science).' },
  machinery: { id: 'machinery', name: 'Machines', icon: '⚙️', cost: 95, era: 2, req: ['construction'], desc: 'Les mines produisent +1 production supplémentaire.' }
}

export const TECH_LIST: TechDef[] = Object.values(TECHS).sort((a, b) => a.cost - b.cost)

export const ERAS = ['Antique', 'Classique', 'Médiéval', 'Industrielle']

export const DIFFICULTY: Record<Difficulty, { label: string; aiMod: number; aggression: number; camps: number }> = {
  easy: { label: 'Facile', aiMod: 0.7, aggression: 0.4, camps: 4 },
  normal: { label: 'Normal', aiMod: 1, aggression: 0.7, camps: 6 },
  hard: { label: 'Difficile', aiMod: 1.3, aggression: 1, camps: 8 }
}

export const CIV_DEFS = [
  { name: 'Empire du Soleil', color: '#e05252', dark: '#8f2f3a' },
  { name: 'Royaume d’Azur', color: '#a06cf0', dark: '#6238a8' },
  { name: 'Khanat des Steppes', color: '#3ecf7a', dark: '#1f8a4c' }
]

export const CITY_NAMES = [
  'Rivage', 'Fort-Lune', 'Port-Orient', 'Montclar', 'Valombre', 'Cap-Ardent', 'Bourg-Neuf', 'Clairval',
  'Rochelune', 'Port-Franc', 'Valgris', 'Coralys', 'Aubepine', 'Sombreval', 'Clairmont', 'Grand-Pas',
  'Valcor', 'Neufport', 'Hauterive', 'Belleroche', 'Montsombre', 'Clairbois', 'Port-Lys', 'Valombre'
]

export const XP_LEVELS = [30, 70, 120]
