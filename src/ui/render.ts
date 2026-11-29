import { ERAS, IMPROVEMENTS, RESOURCE_INFO, TECHS, TERRAIN_INFO, UNIT_TYPES } from '../core/data'
import { hexToPixel, pixelToHex, wrapQ } from '../core/hex'
import { hash2 } from '../core/rng'
import { cityAt, idx, tileAt, unitAt } from '../core/rules'
import type { City, GameState, Tile, Unit } from '../core/types'

export const HEX_SIZE = 40
const SQRT3 = Math.sqrt(3)

export interface Cam {
  x: number
  y: number
  zoom: number
  tx: number
  ty: number
  tzoom: number
}

export interface UIState {
  selected: { kind: 'unit' | 'city'; id: number } | null
  reachable: Map<number, { q: number; r: number; cost: number; path: { q: number; r: number }[] }>
  attackTargets: { kind: 'unit' | 'city'; id: number; q: number; r: number }[]
  time: number
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
  text: string | null
}

export class Renderer {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  mapCanvas: HTMLCanvasElement
  mapCtx: CanvasRenderingContext2D
  fogCanvas: HTMLCanvasElement
  fogCtx: CanvasRenderingContext2D
  cam: Cam
  dpr = 1
  vw = 0
  vh = 0
  mapDirty = true
  fogDirty = true
  particles: Particle[] = []
  unitPos = new Map<number, { x: number; y: number }>()
  shake = 0
  periodW = 0
  worldH = 0
  state: GameState | null = null
  vignette: CanvasGradient | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D non supporté')
    this.ctx = ctx
    this.mapCanvas = document.createElement('canvas')
    this.mapCtx = this.mapCanvas.getContext('2d')!
    this.fogCanvas = document.createElement('canvas')
    this.fogCtx = this.fogCanvas.getContext('2d')!
    this.cam = { x: 0, y: 0, zoom: 1, tx: 0, ty: 0, tzoom: 1 }
    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.vw = window.innerWidth
    this.vh = window.innerHeight
    this.canvas.width = Math.round(this.vw * this.dpr)
    this.canvas.height = Math.round(this.vh * this.dpr)
    this.canvas.style.width = this.vw + 'px'
    this.canvas.style.height = this.vh + 'px'
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    const g = this.ctx.createRadialGradient(this.vw / 2, this.vh / 2, Math.min(this.vw, this.vh) * 0.45, this.vw / 2, this.vh / 2, Math.max(this.vw, this.vh) * 0.75)
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(1, 'rgba(2,4,10,0.55)')
    this.vignette = g
  }

  setState(state: GameState): void {
    this.state = state
    this.periodW = HEX_SIZE * SQRT3 * state.width
    this.worldH = HEX_SIZE * 1.5 * (state.height - 1) + HEX_SIZE * 2
    this.mapCanvas.width = Math.ceil(this.periodW)
    this.mapCanvas.height = Math.ceil(this.worldH)
    this.fogCanvas.width = Math.ceil(this.periodW)
    this.fogCanvas.height = Math.ceil(this.worldH)
    this.mapDirty = true
    this.fogDirty = true
    this.unitPos.clear()
    this.particles = []
  }

  tilePixel(q: number, r: number): { x: number; y: number } {
    const p = hexToPixel(q, r, HEX_SIZE)
    return { x: ((p.x % this.periodW) + this.periodW) % this.periodW, y: p.y + HEX_SIZE }
  }

  centerOn(q: number, r: number): void {
    const p = this.tilePixel(q, r)
    this.cam.tx = p.x
    this.cam.ty = p.y
    if (this.cam.x === 0 && this.cam.y === 0) {
      this.cam.x = p.x
      this.cam.y = p.y
    }
  }

  zoomBy(f: number, sx?: number, sy?: number): void {
    const nz = Math.max(0.35, Math.min(2.4, this.cam.tzoom * f))
    if (sx !== undefined && sy !== undefined) {
      const w = this.screenToWorld(sx, sy)
      this.cam.tzoom = nz
      const w2 = this.screenToWorld(sx, sy)
      this.cam.tx += w.x - w2.x
      this.cam.ty += w.y - w2.y
    } else {
      this.cam.tzoom = nz
    }
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: this.cam.x + (sx - this.vw / 2) / this.cam.zoom,
      y: this.cam.y + (sy - this.vh / 2) / this.cam.zoom
    }
  }

  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: (wx - this.cam.x) * this.cam.zoom + this.vw / 2,
      y: (wy - this.cam.y) * this.cam.zoom + this.vh / 2
    }
  }

  pixelToTile(sx: number, sy: number): { q: number; r: number } | null {
    if (!this.state) return null
    const w = this.screenToWorld(sx, sy)
    const wx = ((w.x % this.periodW) + this.periodW) % this.periodW
    const h = pixelToHex(wx, w.y - HEX_SIZE, HEX_SIZE)
    const q = wrapQ(this.state.width, h.q)
    if (h.r < 0 || h.r >= this.state.height) return null
    return { q, r: h.r }
  }

  hexPath(c: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
    c.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30)
      const x = cx + size * Math.cos(a)
      const y = cy + size * Math.sin(a)
      if (i === 0) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    c.closePath()
  }

  bakeMap(): void {
    const state = this.state
    if (!state) return
    const c = this.mapCtx
    c.clearRect(0, 0, this.mapCanvas.width, this.mapCanvas.height)
    for (const t of state.tiles) {
      const p = this.tilePixel(t.q, t.r)
      this.drawTile(c, t, p.x, p.y)
      if (p.x > this.periodW - HEX_SIZE * 2) this.drawTile(c, t, p.x - this.periodW, p.y)
      if (p.x < HEX_SIZE * 2) this.drawTile(c, t, p.x + this.periodW, p.y)
    }
    this.mapDirty = false
  }

  drawTile(c: CanvasRenderingContext2D, t: Tile, cx: number, cy: number): void {
    const info = TERRAIN_INFO[t.terrain]
    const g = c.createLinearGradient(cx, cy - HEX_SIZE, cx, cy + HEX_SIZE)
    g.addColorStop(0, info.c0)
    g.addColorStop(1, info.c1)
    this.hexPath(c, cx, cy, HEX_SIZE - 0.5)
    c.fillStyle = g
    c.fill()
    const h = hash2(t.q, t.r, 1234)
    if (h > 0.5) {
      this.hexPath(c, cx, cy, HEX_SIZE - 0.5)
      c.fillStyle = `rgba(0,0,0,${(h - 0.5) * 0.14})`
      c.fill()
    }
    if (t.terrain === 'coast') {
      this.hexPath(c, cx, cy, HEX_SIZE - 3)
      c.strokeStyle = 'rgba(235,205,130,0.4)'
      c.lineWidth = 2.5
      c.stroke()
    }
    if (t.terrain === 'hills') {
      c.strokeStyle = 'rgba(60,45,20,0.5)'
      c.lineWidth = 2
      for (const [ox, oy, r] of [[-8, 4, 7], [7, -5, 6], [0, 10, 5]] as const) {
        c.beginPath()
        c.arc(cx + ox, cy + oy, r, Math.PI * 1.05, Math.PI * 1.95)
        c.stroke()
      }
    }
    if (t.terrain === 'mountain') {
      c.fillStyle = 'rgba(40,40,50,0.85)'
      c.beginPath()
      c.moveTo(cx, cy - HEX_SIZE * 0.62)
      c.lineTo(cx + HEX_SIZE * 0.55, cy + HEX_SIZE * 0.35)
      c.lineTo(cx - HEX_SIZE * 0.55, cy + HEX_SIZE * 0.35)
      c.closePath()
      c.fill()
      c.fillStyle = 'rgba(240,245,255,0.9)'
      c.beginPath()
      c.moveTo(cx, cy - HEX_SIZE * 0.62)
      c.lineTo(cx + HEX_SIZE * 0.22, cy - HEX_SIZE * 0.2)
      c.lineTo(cx - HEX_SIZE * 0.22, cy - HEX_SIZE * 0.2)
      c.closePath()
      c.fill()
    }
    if (t.feature === 'forest') {
      const spots = [[-9, 2], [8, 5], [0, -9]] as const
      for (const [ox, oy] of spots) {
        const s = HEX_SIZE * 0.34
        c.fillStyle = '#1d5a2c'
        c.beginPath()
        c.moveTo(cx + ox, cy + oy - s)
        c.lineTo(cx + ox + s * 0.7, cy + oy + s * 0.6)
        c.lineTo(cx + ox - s * 0.7, cy + oy + s * 0.6)
        c.closePath()
        c.fill()
        c.fillStyle = 'rgba(90,160,80,0.55)'
        c.beginPath()
        c.moveTo(cx + ox - s * 0.2, cy + oy - s * 0.4)
        c.lineTo(cx + ox + s * 0.45, cy + oy + s * 0.25)
        c.lineTo(cx + ox - s * 0.55, cy + oy + s * 0.25)
        c.closePath()
        c.fill()
      }
    }
    if (t.resource !== 'none') {
      const ri = RESOURCE_INFO[t.resource]
      c.font = `${HEX_SIZE * 0.52}px serif`
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.shadowColor = 'rgba(0,0,0,0.6)'
      c.shadowBlur = 4
      c.fillText(ri.icon, cx, cy + HEX_SIZE * 0.18)
      c.shadowBlur = 0
    }
    if (t.improvement !== 'none') {
      const imp = IMPROVEMENTS[t.improvement]
      if (t.improvement === 'farm') {
        c.strokeStyle = 'rgba(90,60,25,0.85)'
        c.lineWidth = 2.4
        for (let i = -1; i <= 1; i++) {
          c.beginPath()
          c.moveTo(cx - HEX_SIZE * 0.4, cy + i * 7 - 4)
          c.quadraticCurveTo(cx, cy + i * 7 + 3, cx + HEX_SIZE * 0.4, cy + i * 7 - 4)
          c.stroke()
        }
      } else {
        c.font = `${HEX_SIZE * 0.46}px serif`
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.shadowColor = 'rgba(0,0,0,0.6)'
        c.shadowBlur = 4
        c.fillText(imp.icon, cx, cy - HEX_SIZE * 0.14)
        c.shadowBlur = 0
      }
    }
    if (t.barbCamp) {
      c.font = `${HEX_SIZE * 0.6}px serif`
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText('⛺', cx, cy)
    }
    if (t.owner >= 0 && this.state) {
      const civ = this.state.civs[t.owner]
      if (civ) {
        this.hexPath(c, cx, cy, HEX_SIZE - 2.5)
        c.strokeStyle = civ.color
        c.globalAlpha = 0.55
        c.lineWidth = 2.5
        c.stroke()
        c.globalAlpha = 1
      }
    }
    this.hexPath(c, cx, cy, HEX_SIZE - 0.5)
    c.strokeStyle = 'rgba(0,0,0,0.12)'
    c.lineWidth = 1
    c.stroke()
  }

  bakeFog(): void {
    const state = this.state
    if (!state) return
    const c = this.fogCtx
    const pid = 0
    c.clearRect(0, 0, this.fogCanvas.width, this.fogCanvas.height)
    for (const t of state.tiles) {
      const p = this.tilePixel(t.q, t.r)
      const draw = (x: number) => {
        this.hexPath(c, x, p.y, HEX_SIZE - 0.5)
        if (!t.explored[pid]) c.fillStyle = 'rgba(4,6,14,0.94)'
        else if (!t.visible[pid]) c.fillStyle = 'rgba(4,6,14,0.45)'
        else return
        c.fill()
      }
      draw(p.x)
      if (p.x > this.periodW - HEX_SIZE * 2) draw(p.x - this.periodW)
      if (p.x < HEX_SIZE * 2) draw(p.x + this.periodW)
    }
    this.fogDirty = false
  }

  spawnBurst(x: number, y: number, color: string, n: number, speed = 60): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const v = speed * (0.4 + Math.random() * 0.8)
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20,
        life: 0, maxLife: 0.5 + Math.random() * 0.5, size: 2 + Math.random() * 3, color, text: null
      })
    }
  }

  spawnText(x: number, y: number, text: string, color: string): void {
    this.particles.push({ x, y, vx: 0, vy: -46, life: 0, maxLife: 1.1, size: 15, color, text })
  }

  render(state: GameState, ui: UIState, dt: number): void {
    this.state = state
    ui.time += dt
    const periodW = this.periodW
    const dx = (((this.cam.tx - this.cam.x + periodW / 2) % periodW) + periodW) % periodW - periodW / 2
    this.cam.x = ((this.cam.x + dx * Math.min(1, dt * 9) + periodW) % periodW + periodW) % periodW
    this.cam.y += (this.cam.ty - this.cam.y) * Math.min(1, dt * 9)
    this.cam.zoom += (this.cam.tzoom - this.cam.zoom) * Math.min(1, dt * 10)
    this.shake = Math.max(0, this.shake - dt * 30)

    if (this.mapDirty) this.bakeMap()
    if (this.fogDirty) this.bakeFog()

    const ctx = this.ctx
    ctx.fillStyle = '#05070d'
    ctx.fillRect(0, 0, this.vw, this.vh)

    const shx = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0
    const shy = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0
    ctx.save()
    ctx.translate(shx, shy)

    const vw = this.vw
    const vh = this.vh
    const z = this.cam.zoom
    const sx = this.cam.x - vw / (2 * z)
    const sy = this.cam.y - vh / (2 * z)
    const sw = vw / z
    const sh = vh / z

    const drawLayer = (src: HTMLCanvasElement) => {
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, vw, vh)
      if (sx < 0) ctx.drawImage(src, sx + periodW, sy, sw, sh, 0, 0, vw, vh)
      else if (sx + sw > periodW) ctx.drawImage(src, sx - periodW, sy, sw, sh, 0, 0, vw, vh)
    }
    drawLayer(this.mapCanvas)

    this.drawHighlights(state, ui)
    this.drawCities(state, ui)
    this.drawUnits(state, ui, dt)
    drawLayer(this.fogCanvas)
    this.drawWaterFx(state)
    this.drawParticles(dt)

    ctx.restore()

    if (this.vignette) {
      ctx.fillStyle = this.vignette
      ctx.fillRect(0, 0, this.vw, this.vh)
    }
  }

  drawHighlights(state: GameState, ui: UIState): void {
    const ctx = this.ctx
    const pulse = 0.5 + 0.5 * Math.sin(ui.time * 4)
    for (const [i, e] of ui.reachable) {
      const p = this.tilePixel(e.q, e.r)
      const s = this.worldToScreen(p.x, p.y)
      if (s.x < -60 || s.x > this.vw + 60 || s.y < -60 || s.y > this.vh + 60) continue
      const r = HEX_SIZE * this.cam.zoom
      ctx.beginPath()
      this.screenHexPath(ctx, s.x, s.y, r - 1)
      ctx.fillStyle = 'rgba(120,200,255,0.10)'
      ctx.fill()
      ctx.strokeStyle = `rgba(120,200,255,${0.25 + 0.25 * pulse})`
      ctx.lineWidth = 1.5
      ctx.stroke()
      void i
    }
    for (const t of ui.attackTargets) {
      const p = this.tilePixel(t.q, t.r)
      const s = this.worldToScreen(p.x, p.y)
      if (s.x < -60 || s.x > this.vw + 60 || s.y < -60 || s.y > this.vh + 60) continue
      const r = HEX_SIZE * this.cam.zoom
      ctx.beginPath()
      this.screenHexPath(ctx, s.x, s.y, r - 1)
      ctx.strokeStyle = `rgba(255,80,90,${0.5 + 0.5 * pulse})`
      ctx.lineWidth = 3
      ctx.stroke()
    }
    if (ui.selected) {
      let q = -1
      let r = -1
      if (ui.selected.kind === 'unit') {
        const u = state.units.find((x) => x.id === ui.selected!.id)
        if (u) { q = u.q; r = u.r }
      } else {
        const c = state.cities.find((x) => x.id === ui.selected!.id)
        if (c) { q = c.q; r = c.r }
      }
      if (q >= 0) {
        const p = this.tilePixel(q, r)
        const s = this.worldToScreen(p.x, p.y)
        ctx.beginPath()
        this.screenHexPath(ctx, s.x, s.y, HEX_SIZE * this.cam.zoom + 2)
        ctx.strokeStyle = `rgba(247,208,96,${0.6 + 0.4 * pulse})`
        ctx.lineWidth = 3
        ctx.stroke()
      }
    }
  }

  screenHexPath(c: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
    c.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30)
      const x = cx + size * Math.cos(a)
      const y = cy + size * Math.sin(a)
      if (i === 0) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    c.closePath()
  }

  drawCities(state: GameState, ui: UIState): void {
    const ctx = this.ctx
    const pid = 0
    for (const city of state.cities) {
      const t = tileAt(state, city.q, city.r)
      if (city.civ !== pid && !t.visible[pid]) continue
      const p = this.tilePixel(city.q, city.r)
      const s = this.worldToScreen(p.x, p.y)
      if (s.x < -80 || s.x > this.vw + 80 || s.y < -80 || s.y > this.vh + 80) continue
      const z = this.cam.zoom
      const civ = state.civs[city.civ]
      const color = civ?.color ?? '#fff'
      const dark = civ?.dark ?? '#333'
      const R = HEX_SIZE * z * 0.62
      ctx.beginPath()
      this.screenHexPath(ctx, s.x, s.y, R + 3)
      ctx.fillStyle = dark
      ctx.fill()
      ctx.strokeStyle = color
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(s.x, s.y, R * 0.62, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.font = `${Math.max(12, R * 0.9)}px serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(city.capital ? '👑' : '🏠', s.x, s.y + R * 0.05)
      const houses = Math.min(city.pop, 6)
      for (let i = 0; i < houses; i++) {
        const hx = s.x - R * 0.75 + i * (R * 0.3)
        const hy = s.y + R * 0.72
        ctx.fillStyle = 'rgba(20,16,10,0.85)'
        ctx.fillRect(hx, hy, R * 0.22, R * 0.16)
        ctx.beginPath()
        ctx.moveTo(hx - 1, hy)
        ctx.lineTo(hx + R * 0.11, hy - R * 0.12)
        ctx.lineTo(hx + R * 0.22 + 1, hy)
        ctx.closePath()
        ctx.fillStyle = '#7a2e2e'
        ctx.fill()
      }
      if (city.hp < city.maxHp) {
        const bw = R * 1.6
        ctx.fillStyle = 'rgba(0,0,0,0.6)'
        ctx.fillRect(s.x - bw / 2, s.y - R - 10 * z, bw, 5)
        ctx.fillStyle = '#ff5d6c'
        ctx.fillRect(s.x - bw / 2, s.y - R - 10 * z, bw * Math.max(0, city.hp / city.maxHp), 5)
      }
      ctx.font = `600 ${Math.max(10, 11 * z)}px system-ui`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.shadowColor = 'rgba(0,0,0,0.9)'
      ctx.shadowBlur = 4
      ctx.fillStyle = '#fff'
      ctx.fillText(`${city.name} (${city.pop})`, s.x, s.y + R + 6)
      ctx.shadowBlur = 0
      if (ui.selected?.kind === 'city' && ui.selected.id === city.id) {
        ctx.beginPath()
        ctx.arc(s.x, s.y, R + 6 + Math.sin(ui.time * 4) * 2, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(247,208,96,0.9)'
        ctx.lineWidth = 2.5
        ctx.stroke()
      }
    }
  }

  drawUnits(state: GameState, ui: UIState, dt: number): void {
    const ctx = this.ctx
    const pid = 0
    for (const u of state.units) {
      const t = tileAt(state, u.q, u.r)
      if (u.civ !== pid && !t.visible[pid]) continue
      const p = this.tilePixel(u.q, u.r)
      let pos = this.unitPos.get(u.id)
      if (!pos) {
        pos = { x: p.x, y: p.y }
        this.unitPos.set(u.id, pos)
      }
      let ddx = p.x - pos.x
      if (ddx > this.periodW / 2) ddx -= this.periodW
      if (ddx < -this.periodW / 2) ddx += this.periodW
      const ddy = p.y - pos.y
      const k = Math.min(1, dt * 10)
      pos.x += ddx * k
      pos.y += ddy * k
      const s = this.worldToScreen(pos.x, pos.y)
      if (s.x < -60 || s.x > this.vw + 60 || s.y < -60 || s.y > this.vh + 60) continue
      const z = this.cam.zoom
      const civ = state.civs[u.civ]
      const color = u.civ === -1 ? '#8d939e' : civ?.color ?? '#fff'
      const R = HEX_SIZE * z * 0.42
      ctx.beginPath()
      ctx.ellipse(s.x, s.y + R * 0.75, R * 0.8, R * 0.3, 0, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(s.x, s.y, R, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'
      ctx.stroke()
      const def = UNIT_TYPES[u.type]
      ctx.font = `${Math.max(11, R * 1.05)}px serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(def.icon, s.x, s.y + 1)
      if (u.hp < 100) {
        const bw = R * 1.7
        ctx.fillStyle = 'rgba(0,0,0,0.65)'
        ctx.fillRect(s.x - bw / 2, s.y - R - 8 * z, bw, 4)
        ctx.fillStyle = u.hp > 50 ? '#4ade80' : u.hp > 25 ? '#f7d060' : '#ff5d6c'
        ctx.fillRect(s.x - bw / 2, s.y - R - 8 * z, bw * (u.hp / 100), 4)
      }
      if (u.mp < def.mp && !u.sleeping) {
        ctx.fillStyle = 'rgba(255,255,255,0.75)'
        for (let i = 0; i < u.mp; i++) {
          ctx.beginPath()
          ctx.arc(s.x - (u.mp - 1) * 4 * z + i * 8 * z, s.y + R + 4 * z, 2 * z, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      if (u.sleeping) {
        ctx.font = `${Math.max(10, R * 0.8)}px serif`
        ctx.fillText('💤', s.x + R * 0.8, s.y - R * 0.8)
      }
      if (u.building) {
        const frac = 1 - u.buildTurns / Math.max(1, IMPROVEMENTS[u.building].turns)
        ctx.beginPath()
        ctx.arc(s.x, s.y, R + 4 * z, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2)
        ctx.strokeStyle = '#f7d060'
        ctx.lineWidth = 3
        ctx.stroke()
      }
      if (ui.selected?.kind === 'unit' && ui.selected.id === u.id) {
        ctx.beginPath()
        ctx.arc(s.x, s.y, R + 5 + Math.sin(ui.time * 4) * 2, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(247,208,96,0.95)'
        ctx.lineWidth = 2.5
        ctx.stroke()
      }
    }
  }

  drawWaterFx(state: GameState): void {
    const ctx = this.ctx
    const pid = 0
    const z = this.cam.zoom
    const time = performance.now() / 1000
    for (const t of state.tiles) {
      if (t.terrain !== 'coast' && t.terrain !== 'deep') continue
      if (!t.visible[pid]) continue
      const p = this.tilePixel(t.q, t.r)
      const s = this.worldToScreen(p.x, p.y)
      if (s.x < -80 || s.x > this.vw + 80 || s.y < -80 || s.y > this.vh + 80) continue
      const R = HEX_SIZE * z
      const a = time * 1.4 + hash2(t.q, t.r, 99) * Math.PI * 2
      ctx.beginPath()
      ctx.arc(s.x, s.y, R * 0.72, a, a + 1.1)
      ctx.strokeStyle = t.terrain === 'coast' ? 'rgba(255,255,255,0.28)' : 'rgba(160,210,255,0.12)'
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }

  drawParticles(dt: number): void {
    const ctx = this.ctx
    this.particles = this.particles.filter((p) => p.life < p.maxLife)
    for (const p of this.particles) {
      p.life += dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 60 * dt
      const s = this.worldToScreen(p.x, p.y)
      const a = 1 - p.life / p.maxLife
      if (p.text) {
        ctx.font = `800 ${p.size}px system-ui`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.shadowColor = 'rgba(0,0,0,0.8)'
        ctx.shadowBlur = 4
        ctx.fillStyle = p.color
        ctx.globalAlpha = a
        ctx.fillText(p.text, s.x, s.y)
        ctx.globalAlpha = 1
        ctx.shadowBlur = 0
      } else {
        ctx.globalAlpha = a
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(s.x, s.y, p.size * (0.5 + a * 0.5), 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
      }
    }
  }

  drawMinimap(mm: HTMLCanvasElement, state: GameState): void {
    const ctx = mm.getContext('2d')
    if (!ctx) return
    const W = mm.width
    const H = mm.height
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = '#05070d'
    ctx.fillRect(0, 0, W, H)
    const sx = W / this.periodW
    const sy = H / this.worldH
    const s = Math.min(sx, sy)
    const ox = (W - this.periodW * s) / 2
    const oy = (H - this.worldH * s) / 2
    const pid = 0
    for (const t of state.tiles) {
      const p = this.tilePixel(t.q, t.r)
      if (!t.explored[pid]) {
        ctx.fillStyle = '#0a0e1c'
      } else {
        ctx.fillStyle = TERRAIN_INFO[t.terrain].c0
      }
      ctx.fillRect(ox + p.x * s - s, oy + p.y * s - s, Math.max(1.5, HEX_SIZE * s), Math.max(1.5, HEX_SIZE * s))
    }
    for (const c of state.cities) {
      const p = this.tilePixel(c.q, c.r)
      ctx.fillStyle = state.civs[c.civ]?.color ?? '#fff'
      ctx.fillRect(ox + p.x * s - 2.5, oy + p.y * s - 2.5, 5, 5)
    }
    for (const u of state.units) {
      if (u.civ !== pid) continue
      const p = this.tilePixel(u.q, u.r)
      ctx.fillStyle = '#fff'
      ctx.fillRect(ox + p.x * s - 1.5, oy + p.y * s - 1.5, 3, 3)
    }
    const camRect = { x: ox + ((this.cam.x - this.vw / (2 * this.cam.zoom)) % this.periodW + this.periodW) % this.periodW * s, y: oy + (this.cam.y - this.vh / (2 * this.cam.zoom)) * s }
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'
    ctx.lineWidth = 1
    ctx.strokeRect(camRect.x, camRect.y, (this.vw / this.cam.zoom) * s, (this.vh / this.cam.zoom) * s)
  }

  minimapToTile(mm: HTMLCanvasElement, mx: number, my: number): { q: number; r: number } | null {
    if (!this.state) return null
    const W = mm.width
    const H = mm.height
    const s = Math.min(W / this.periodW, H / this.worldH)
    const ox = (W - this.periodW * s) / 2
    const oy = (H - this.worldH * s) / 2
    const wx = (mx - ox) / s
    const wy = (my - oy) / s
    const h = pixelToHex(wx, wy - HEX_SIZE, HEX_SIZE)
    const q = wrapQ(this.state.width, h.q)
    if (h.r < 0 || h.r >= this.state.height) return null
    return { q, r: h.r }
  }

  handleEvent(ev: { type: string; q?: number; r?: number; dmg?: number; msg?: string }): void {
    if (ev.q === undefined || ev.r === undefined || !this.state) return
    const p = this.tilePixel(ev.q, ev.r)
    if (ev.type === 'attack') {
      this.spawnBurst(p.x, p.y, '#ffd166', 10, 90)
      this.spawnBurst(p.x, p.y, '#ff5d6c', 6, 70)
      if (ev.dmg) this.spawnText(p.x, p.y - HEX_SIZE * 0.6, `-${ev.dmg}`, '#ff8f8f')
      this.shake = Math.min(10, this.shake + 4)
    } else if (ev.type === 'kill') {
      this.spawnBurst(p.x, p.y, '#ffffff', 14, 110)
      this.spawnBurst(p.x, p.y, '#ff5d6c', 10, 90)
      this.shake = Math.min(12, this.shake + 6)
    } else if (ev.type === 'city') {
      this.spawnBurst(p.x, p.y, '#f7d060', 26, 120)
      this.shake = Math.min(10, this.shake + 5)
    } else if (ev.type === 'camp') {
      this.spawnBurst(p.x, p.y, '#c98f4e', 18, 100)
    } else if (ev.type === 'build') {
      this.spawnBurst(p.x, p.y, '#8fd0ff', 8, 50)
    }
  }

  markDirty(): void {
    this.mapDirty = true
    this.fogDirty = true
  }
}

export function eraName(state: GameState): string {
  let era = 0
  for (const civ of state.civs) {
    for (const t of civ.techs) {
      const def = TECHS[t]
      if (def) era = Math.max(era, def.era)
    }
  }
  return ERAS[Math.min(era, ERAS.length - 1)]
}

export type { City, Unit }
