export interface Hex {
  q: number
  r: number
}

const SQRT3 = Math.sqrt(3)

export function hexToPixel(q: number, r: number, size: number): { x: number; y: number } {
  return { x: size * SQRT3 * (q + r / 2), y: size * 1.5 * r }
}

export function pixelToHex(x: number, y: number, size: number): Hex {
  const q = (SQRT3 / 3) * x / size - (1 / 3) * y / size
  const r = (2 / 3) * y / size
  return hexRound(q, r)
}

export function hexRound(q: number, r: number): Hex {
  const x = q
  const z = r
  const y = -x - z
  let rx = Math.round(x)
  let ry = Math.round(y)
  let rz = Math.round(z)
  const dx = Math.abs(rx - x)
  const dy = Math.abs(ry - y)
  const dz = Math.abs(rz - z)
  if (dx > dy && dx > dz) rx = -ry - rz
  else if (dy > dz) ry = -rx - rz
  else rz = -rx - ry
  return { q: rx, r: rz }
}

export const HEX_DIRS: Hex[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 }
]

export function wrapQ(width: number, q: number): number {
  return ((q % width) + width) % width
}

export function hexDistance(aq: number, ar: number, bq: number, br: number, width: number): number {
  let dq = bq - aq
  dq = ((dq % width) + width) % width
  if (dq > width / 2) dq -= width
  const dr = br - ar
  const dx = dq
  const dz = dr
  const dy = -dx - dz
  return (Math.abs(dx) + Math.abs(dy) + Math.abs(dz)) / 2
}

export function hexRing(q: number, r: number, dist: number, width: number, height: number): Hex[] {
  const out: Hex[] = []
  for (let dq = -dist; dq <= dist; dq++) {
    const r1 = Math.max(-dist, -dq - dist)
    const r2 = Math.min(dist, -dq + dist)
    for (let dr = r1; dr <= r2; dr++) {
      const nr = r + dr
      if (nr < 0 || nr >= height) continue
      out.push({ q: wrapQ(width, q + dq), r: nr })
    }
  }
  return out
}

export function hexNeighbors(q: number, r: number, width: number, height: number): Hex[] {
  const out: Hex[] = []
  for (const d of HEX_DIRS) {
    const nr = r + d.r
    if (nr < 0 || nr >= height) continue
    out.push({ q: wrapQ(width, q + d.q), r: nr })
  }
  return out
}
