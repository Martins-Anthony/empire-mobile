import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
mkdirSync(root, { recursive: true })

function crc32(buf) {
  let table = crc32.table
  if (!table) {
    table = crc32.table = new Int32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c
    }
  }
  let c = -1
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}

function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function hexPoints(cx, cy, radius, pointyTop = true) {
  const pts = []
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI / 180) * (60 * i - (pointyTop ? 30 : 0))
    pts.push([cx + radius * Math.cos(ang), cy + radius * Math.sin(ang)])
  }
  return pts
}

function pointInPolygon(x, y, pts) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function roundedRectPath(x, y, w, h, r) {
  return { x, y, w, h, r }
}

function inRoundedRect(px, py, rect) {
  const { x, y, w, h, r } = rect
  if (px < x || px > x + w || py < y || py > y + h) return false
  const cx = Math.max(x + r, Math.min(px, x + w - r))
  const cy = Math.max(y + r, Math.min(py, y + h - r))
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r
}

const GLYPH_E = [
  '#####',
  '#....',
  '#....',
  '####.',
  '#....',
  '#....',
  '#####'
]

function drawIcon(size, maskable) {
  const rgba = Buffer.alloc(size * size * 4)
  const cx = size / 2
  const cy = size / 2
  const hexR = size * (maskable ? 0.42 : 0.46)
  const outer = hexPoints(cx, cy, hexR)
  const inner = hexPoints(cx, cy, hexR * 0.78)
  const bg = roundedRectPath(0, 0, size, size, maskable ? 0 : size * 0.19)
  const glyphScale = size / 64
  const glyphW = 5 * 7 * glyphScale
  const glyphH = 7 * 7 * glyphScale

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      let r = 0, g = 0, b = 0, a = 0
      const t = y / size
      if (maskable || inRoundedRect(x, y, bg)) {
        r = lerp(22, 11, t)
        g = lerp(38, 16, t)
        b = lerp(77, 32, t)
        a = 255
        if (pointInPolygon(x, y, outer)) {
          const edge = hexR - Math.max(
            ...outer.map(([ox, oy]) => {
              const dx = x - cx, dy = y - cy
              return 0
            })
          )
          void edge
          const gt = Math.min(1, Math.max(0, (y - (cy - hexR)) / (2 * hexR)))
          r = lerp(247, 200, gt)
          g = lerp(208, 144, gt)
          b = lerp(96, 26, gt)
          if (pointInPolygon(x, y, inner)) {
            const it = Math.min(1, Math.max(0, (y - (cy - hexR * 0.78)) / (2 * hexR * 0.78)))
            r = lerp(16, 9, it)
            g = lerp(30, 14, it)
            b = lerp(64, 28, it)
            const gx = x - (cx - glyphW / 2)
            const gy = y - (cy - glyphH / 2)
            const col = Math.floor(gx / (7 * glyphScale))
            const row = Math.floor(gy / (7 * glyphScale))
            if (col >= 0 && col < 5 && row >= 0 && row < 7 && GLYPH_E[row][col] === '#') {
              const tt = Math.min(1, Math.max(0, (y - (cy - glyphH / 2)) / glyphH))
              r = lerp(247, 200, tt)
              g = lerp(208, 144, tt)
              b = lerp(96, 26, tt)
            }
          }
        }
      }
      rgba[i] = Math.round(r)
      rgba[i + 1] = Math.round(g)
      rgba[i + 2] = Math.round(b)
      rgba[i + 3] = Math.round(a)
    }
  }
  return encodePNG(size, size, rgba)
}

writeFileSync(join(root, 'icon-192.png'), drawIcon(192, false))
writeFileSync(join(root, 'icon-512.png'), drawIcon(512, false))
writeFileSync(join(root, 'icon-maskable-512.png'), drawIcon(512, true))
console.log('icons generated in public/')
