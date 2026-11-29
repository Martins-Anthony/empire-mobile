import './styles.css'
import { disbandUnit, enqueueProduction, foundCity, moveOrAttack, setResearch, startImprovement, toggleSleep } from './core/actions'
import { TECHS } from './core/data'
import { endTurn as simEndTurn } from './core/sim'
import { newGame } from './core/state'
import { attackTargets, cityAt, reachable, unitAt, unitDef } from './core/rules'
import type { City, Difficulty, GameEvent, GameState, Improvement, ProdItem, Unit } from './core/types'
import { Input } from './ui/input'
import { HUD, type Controller } from './ui/hud'
import { Renderer, eraName, HEX_SIZE, type UIState } from './ui/render'
import { Sound } from './ui/audio'
import { hasSave, loadGame, saveGame } from './ui/storage'

const SQRT3 = Math.sqrt(3)

class App implements Controller {
  state: GameState | null = null
  ui: UIState = { selected: null, reachable: new Map(), attackTargets: [], time: 0 }
  renderer!: Renderer
  hud!: HUD
  sound = new Sound()
  input!: Input
  aiBusy = false
  lastSettings: { name: string; diff: Difficulty } = { name: 'Mon Empire', diff: 'normal' }
  minimapTimer = 0
  lastTs = 0

  constructor() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement
    this.renderer = new Renderer(canvas)
    this.hud = new HUD(this)
    this.input = new Input(canvas, {
      onTap: (sx, sy) => this.onTap(sx, sy),
      onDrag: (dx, dy) => {
        const cam = this.renderer.cam
        cam.tx -= dx / cam.zoom
        cam.ty -= dy / cam.zoom
      },
      onZoom: (f, sx, sy) => this.renderer.zoomBy(f, sx, sy)
    })
    const mm = document.getElementById('minimap') as HTMLCanvasElement
    mm.addEventListener('pointerdown', (e) => {
      const rect = mm.getBoundingClientRect()
      const mx = ((e.clientX - rect.left) / rect.width) * mm.width
      const my = ((e.clientY - rect.top) / rect.height) * mm.height
      const t = this.renderer.minimapToTile(mm, mx, my)
      if (t) this.renderer.centerOn(t.q, t.r)
    })
    this.hud.showTitle(hasSave())
    requestAnimationFrame((t) => this.loop(t))
  }

  loop(ts: number): void {
    const dt = Math.min(0.05, this.lastTs ? (ts - this.lastTs) / 1000 : 0.016)
    this.lastTs = ts
    if (this.state) {
      this.renderer.render(this.state, this.ui, dt)
      this.minimapTimer -= dt
      if (this.minimapTimer <= 0) {
        this.minimapTimer = 0.4
        const mm = document.getElementById('minimap') as HTMLCanvasElement
        this.renderer.drawMinimap(mm, this.state)
      }
    }
    requestAnimationFrame((t) => this.loop(t))
  }

  newGame(name: string, diff: Difficulty): void {
    this.lastSettings = { name: name.trim() || 'Mon Empire', diff }
    this.state = newGame({ name: this.lastSettings.name, difficulty: diff })
    this.enterGame()
    const cap = this.state.cities.find((c) => c.civ === 0)
    if (cap) this.renderer.centerOn(cap.q, cap.r)
    this.renderer.cam.zoom = this.renderer.cam.tzoom = this.fitZoom()
    this.hud.banner(`Tour 1 — Ère ${eraName(this.state).toLowerCase()}`)
    this.hud.toast('Fondez votre stratégie : explorez, aménagez, conquérez !', 'good')
    saveGame(this.state)
    this.refresh()
  }

  restart(): void {
    this.newGame(this.lastSettings.name, this.lastSettings.diff)
  }

  continueGame(): void {
    const s = loadGame()
    if (!s) {
      this.hud.toast('Aucune sauvegarde trouvée.', 'bad')
      return
    }
    this.state = s
    this.lastSettings.diff = s.difficulty
    this.enterGame()
    const cap = this.state.cities.find((c) => c.civ === 0) ?? this.state.cities[0]
    if (cap) this.renderer.centerOn(cap.q, cap.r)
    this.hud.banner(`Tour ${this.state.turn} — reprise de la partie`)
    this.refresh()
  }

  enterGame(): void {
    if (!this.state) return
    this.renderer.setState(this.state)
    this.ui.selected = null
    this.ui.reachable = new Map()
    this.ui.attackTargets = []
    this.hud.startGame()
    this.hud.updateTopbar(this.state)
    this.hud.refreshBottom(this.state, this.ui, null, null)
  }

  fitZoom(): number {
    const vw = window.innerWidth
    return Math.max(0.35, Math.min(1.1, vw / (11 * SQRT3 * HEX_SIZE)))
  }

  onTap(sx: number, sy: number): void {
    if (!this.state || this.state.phase !== 'player' || this.aiBusy) return
    const tile = this.renderer.pixelToTile(sx, sy)
    if (!tile) return
    this.sound.ensure()
    this.handleTapTile(tile.q, tile.r)
  }

  handleTapTile(q: number, r: number): void {
    const state = this.state
    if (!state) return
    const u = unitAt(state, q, r)
    const c = cityAt(state, q, r)
    const sel = this.ui.selected
    if (sel?.kind === 'unit') {
      const unit = state.units.find((x) => x.id === sel.id)
      if (unit && unit.civ === 0 && !unit.sleeping) {
        const events = moveOrAttack(state, unit, q, r)
        if (events.length > 0) {
          this.consume(events)
          if (state.units.includes(unit)) this.refreshSelection()
          else this.clearSelection()
          this.refresh()
          saveGame(state)
          return
        }
      }
    }
    if (u && u.civ === 0) {
      this.selectUnit(u.id)
    } else if (c && c.civ === 0) {
      this.selectCity(c.id)
      this.hud.openCityPanel(state, c)
    } else if (u) {
      const civ = state.civs[u.civ]
      this.hud.toast(`${UNIT_DEF(u)} — ${civ?.name ?? 'Barbares'} (PV ${u.hp})`)
      this.clearSelection()
    } else if (c) {
      this.hud.toast(`🏙️ ${c.name} — ${state.civs[c.civ]?.name ?? '?'} (pop ${c.pop})`)
      this.clearSelection()
    } else {
      this.clearSelection()
    }
    this.refresh()
  }

  selectUnit(id: number): void {
    if (!this.state) return
    const u = this.state.units.find((x) => x.id === id)
    if (!u) return
    this.ui.selected = { kind: 'unit', id }
    this.renderer.centerOn(u.q, u.r)
    this.sound.select()
    this.refreshSelection()
  }

  selectCity(id: number): void {
    if (!this.state) return
    const c = this.state.cities.find((x) => x.id === id)
    if (!c) return
    this.ui.selected = { kind: 'city', id }
    this.renderer.centerOn(c.q, c.r)
    this.sound.select()
    this.refreshSelection()
  }

  clearSelection(): void {
    this.ui.selected = null
    this.ui.reachable = new Map()
    this.ui.attackTargets = []
    this.hud.closePanel()
  }

  refreshSelection(): void {
    if (!this.state) return
    const sel = this.ui.selected
    if (sel?.kind === 'unit') {
      const u = this.state.units.find((x) => x.id === sel.id)
      if (u && u.civ === 0 && !u.sleeping && u.mp > 0) {
        this.ui.reachable = reachable(this.state, u)
        this.ui.attackTargets = attackTargets(this.state, u)
      } else {
        this.ui.reachable = new Map()
        this.ui.attackTargets = []
      }
    } else {
      this.ui.reachable = new Map()
      this.ui.attackTargets = []
    }
  }

  selectedUnit(): Unit | null {
    if (!this.state || this.ui.selected?.kind !== 'unit') return null
    return this.state.units.find((x) => x.id === this.ui.selected!.id) ?? null
  }

  selectedCity(): City | null {
    if (!this.state || this.ui.selected?.kind !== 'city') return null
    return this.state.cities.find((x) => x.id === this.ui.selected!.id) ?? null
  }

  refresh(): void {
    if (!this.state) return
    this.hud.updateTopbar(this.state)
    this.hud.refreshBottom(this.state, this.ui, this.selectedUnit(), this.selectedCity())
  }

  consume(events: GameEvent[]): void {
    for (const ev of events) {
      this.renderer.handleEvent(ev)
      if (ev.type === 'move') this.sound.move()
      else if (ev.type === 'attack') { this.sound.attack(); this.sound.hit() }
      else if (ev.type === 'kill') this.sound.hit()
      else if (ev.type === 'city') { this.sound.city(); if (ev.msg) this.hud.banner(ev.msg, 2200) }
      else if (ev.type === 'camp') { if (ev.msg) this.hud.toast(ev.msg, 'good') }
      else if (ev.type === 'build') this.sound.build()
      else if (ev.type === 'tech') { this.sound.tech(); if (ev.msg) this.hud.banner(ev.msg, 2400) }
      else if (ev.type === 'capture') { this.sound.city(); if (ev.msg) this.hud.banner(ev.msg, 2200) }
      else if (ev.type === 'produce' && ev.msg) this.hud.toast(ev.msg)
      if (ev.type === 'camp' || ev.type === 'build' || ev.type === 'city' || ev.type === 'capture') {
        this.renderer.mapDirty = true
      }
    }
    if (this.state) this.renderer.fogDirty = true
  }

  endTurn(): void {
    const state = this.state
    if (!state || state.phase !== 'player' || this.aiBusy) return
    this.aiBusy = true
    this.hud.showAiOverlay(true)
    this.hud.closePanel()
    this.clearSelection()
    setTimeout(() => {
      if (!this.state) return
      const events = simEndTurn(this.state)
      this.consume(events)
      this.aiBusy = false
      this.hud.showAiOverlay(false)
      if (this.state.phase === 'over') {
        saveGame(this.state)
        this.refresh()
        if (this.state.winner === 0) this.sound.victory()
        else this.sound.defeat()
        this.hud.showGameOver(this.state)
        return
      }
      this.hud.banner(`Tour ${this.state.turn} — Ère ${eraName(this.state).toLowerCase()}`)
      this.sound.turn()
      this.refresh()
      saveGame(this.state)
    }, 60)
  }

  unitSpecial(): void {
    const state = this.state
    const u = this.selectedUnit()
    if (!state || !u) return
    if (unitDef(u.type).canFound) {
      const events = foundCity(state, u)
      if (events.length === 0) {
        this.hud.toast('Impossible de fonder une ville ici (trop proche d\'une autre ville, terrain occupé…).', 'bad')
        this.sound.bad()
        return
      }
      this.consume(events)
      this.clearSelection()
      this.refresh()
      saveGame(state)
    }
  }

  buildImprovement(imp: Improvement): void {
    const state = this.state
    const u = this.selectedUnit()
    if (!state || !u) return
    const events = startImprovement(state, u, imp)
    if (events.length === 0) {
      this.hud.toast('Aménagement impossible ici.', 'bad')
      return
    }
    this.consume(events)
    this.hud.closePanel()
    this.refreshSelection()
    this.refresh()
    saveGame(state)
  }

  toggleSleep(): void {
    const u = this.selectedUnit()
    if (!this.state || !u) return
    toggleSleep(this.state, u)
    this.sound.click()
    this.refreshSelection()
    this.refresh()
  }

  disbandSelected(): void {
    const state = this.state
    const u = this.selectedUnit()
    if (!state || !u) return
    disbandUnit(state, u)
    this.sound.click()
    this.clearSelection()
    this.refresh()
    saveGame(state)
  }

  enqueueProduction(city: City, item: ProdItem): void {
    const state = this.state
    if (!state) return
    const err = enqueueProduction(state, city, item)
    if (err) {
      this.hud.toast(err, 'bad')
      this.sound.bad()
      return
    }
    this.sound.click()
    this.hud.openCityPanel(state, city)
    this.refresh()
    saveGame(state)
  }

  removeFromQueue(city: City, index: number): void {
    if (!this.state) return
    city.queue.splice(index, 1)
    this.sound.click()
    this.hud.openCityPanel(this.state, city)
    this.refresh()
  }

  setResearch(techId: string | null): void {
    const state = this.state
    if (!state) return
    const err = setResearch(state, 0, techId)
    if (err) {
      this.hud.toast(err, 'bad')
      return
    }
    this.sound.click()
    if (techId) this.hud.toast(`Recherche lancée : ${TECHS[techId].icon} ${TECHS[techId].name}`)
    this.hud.openTechPanel(state)
    this.refresh()
    saveGame(state)
  }

  saveNow(): void {
    if (this.state) saveGame(this.state)
  }

  quitToTitle(): void {
    if (this.state) saveGame(this.state)
    this.state = null
    this.aiBusy = false
    this.hud.showAiOverlay(false)
    this.hud.showTitle(hasSave())
  }

  toggleSound(): void {
    this.sound.setMuted(!this.sound.muted)
  }

  soundMuted(): boolean {
    return this.sound.muted
  }
}

function UNIT_DEF(u: Unit): string {
  const d = unitDef(u.type)
  return `${d.icon} ${d.name}`
}

const app = new App()
void app
