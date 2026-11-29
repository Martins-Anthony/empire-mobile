import { fbm, hash2, makeNoise2D } from './rng'
import type { Feature, Terrain, Tile } from './types'

export const MAP_W = 56
export const MAP_H = 36

export function generateTerrain(seed: number, W: number, H: number): Tile[] {
  const eNoise = makeNoise2D(seed ^ 0x9e3779b9)
  const mNoise = makeNoise2D(seed ^ 0x85ebca6b)
  const hNoise = makeNoise2D(seed ^ 0xc2b2ae35)
  const tiles: Tile[] = []
  for (let r = 0; r < H; r++) {
    for (let q = 0; q < W; q++) {
      const nx = q / W - 0.5
      const ny = r / H - 0.5
      const continent = 1 - Math.min(1, nx * nx * 2.4 + ny * ny * 5.0)
      const e = fbm(eNoise, q * 0.085, r * 0.085, 4) * 0.78 + continent * 0.42 - 0.14
      const m = fbm(mNoise, q * 0.07 + 40, r * 0.07 + 40, 3)
      const hills = fbm(hNoise, q * 0.13 + 90, r * 0.13 + 90, 3)
      const lat = Math.abs(r - H / 2) / (H / 2)
      let terrain: Terrain
      if (e < 0.3) terrain = 'deep'
      else if (e < 0.42) terrain = 'coast'
      else if (e > 0.8) terrain = 'mountain'
      else if (hills > 0.62 && e > 0.46) terrain = 'hills'
      else if (lat > 0.78) terrain = 'tundra'
      else if (m < 0.34) terrain = 'desert'
      else if (m > 0.6) terrain = 'grass'
      else terrain = 'plains'
      let feature: Feature = 'none'
      if (terrain !== 'deep' && terrain !== 'coast' && terrain !== 'mountain' && m > 0.45 && hash2(q, r, seed ^ 7) < 0.3) {
        feature = 'forest'
      }
      tiles.push({
        q, r, terrain, feature, resource: 'none', improvement: 'none',
        owner: -1, cityId: -1, explored: [], visible: [], barbCamp: false
      })
    }
  }
  for (const t of tiles) {
    const h = hash2(t.q, t.r, seed ^ 0x51f15e)
    const h2v = hash2(t.q, t.r, seed ^ 0x77aa11)
    if (t.terrain === 'coast') {
      if (h < 0.35) t.resource = 'fish'
    } else if (t.terrain === 'hills') {
      if (h < 0.14) t.resource = 'iron'
      else if (h < 0.26) t.resource = 'stone'
      else if (h < 0.31) t.resource = 'gold'
    } else if (t.terrain !== 'deep' && t.terrain !== 'mountain') {
      if (t.feature === 'forest') {
        if (h < 0.45) t.resource = 'deer'
      } else if (h2v < 0.1 && t.terrain === 'grass') t.resource = 'cattle'
      else if (h2v < 0.2 && (t.terrain === 'plains' || t.terrain === 'grass')) t.resource = 'wheat'
      else if (h2v < 0.27 && (t.terrain === 'plains' || t.terrain === 'grass')) t.resource = 'horses'
      else if (h2v < 0.31) t.resource = 'gold'
      else if (h2v < 0.34) t.resource = 'gems'
      else if (h2v < 0.37 && t.terrain === 'grass') t.resource = 'silk'
      else if (h2v < 0.4 && (t.terrain === 'desert' || t.terrain === 'grass')) t.resource = 'spices'
    }
  }
  return tiles
}

export function tileScore(t: Tile): number {
  let s = 0
  if (t.terrain === 'coast') s += 1
  if (t.terrain === 'hills') s += 2
  if (t.feature === 'forest') s += 1
  if (t.resource !== 'none') s += t.resource === 'horses' || t.resource === 'iron' ? 3 : 2
  if (t.terrain === 'mountain' || t.terrain === 'deep') s -= 10
  return s
}
