import { costOf } from '../core/actions'
import { BUILDINGS, DIFFICULTY, ERAS, IMPROVEMENTS, TECHS, TECH_LIST, UNIT_TYPES, growNeed } from '../core/data'
import { cityYields, civCities, civUnits, improvementOptions, tileAt } from '../core/rules'
import type { City, Difficulty, GameState, Improvement, ProdItem, Unit } from '../core/types'
import { eraName, type UIState } from './render'

export interface Controller {
  state: GameState | null
  newGame(name: string, diff: Difficulty): void
  restart(): void
  continueGame(): void
  handleTapTile(q: number, r: number): void
  endTurn(): void
  unitSpecial(): void
  buildImprovement(imp: Improvement): void
  toggleSleep(): void
  disbandSelected(): void
  enqueueProduction(city: City, item: ProdItem): void
  removeFromQueue(city: City, index: number): void
  setResearch(techId: string | null): void
  saveNow(): void
  quitToTitle(): void
  toggleSound(): void
  soundMuted(): boolean
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

export class HUD {
  c: Controller
  bannerTimer = 0

  constructor(c: Controller) {
    this.c = c
    $('btn-new').addEventListener('click', () => {
      $('title-menu').classList.add('hidden')
      $('newgame-form').classList.remove('hidden')
      $('inp-name').focus()
    })
    $('btn-cancel-form').addEventListener('click', () => {
      $('newgame-form').classList.add('hidden')
      $('title-menu').classList.remove('hidden')
    })
    let diff: Difficulty = 'normal'
    document.querySelectorAll<HTMLElement>('.diff-btn').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelectorAll('.diff-btn').forEach((x) => x.classList.remove('selected'))
        b.classList.add('selected')
        diff = b.dataset.diff as Difficulty
      })
    })
    $('btn-start').addEventListener('click', () => {
      const name = ($('inp-name') as HTMLInputElement).value
      this.c.newGame(name, diff)
    })
    $('btn-continue').addEventListener('click', () => this.c.continueGame())
    $('btn-help').addEventListener('click', () => this.showHelp())
    $('btn-tech').addEventListener('click', () => {
      if (this.c.state) this.openTechPanel(this.c.state)
    })
    $('btn-sound').addEventListener('click', () => {
      this.c.toggleSound()
      this.refreshSoundBtn()
    })
    $('btn-menu').addEventListener('click', () => this.openMenu())
    $('modal-close').addEventListener('click', () => $('modal').classList.add('hidden'))
    $('btn-again').addEventListener('click', () => this.c.restart())
    $('btn-title').addEventListener('click', () => this.c.quitToTitle())
    this.refreshSoundBtn()
  }

  refreshSoundBtn(): void {
    $('btn-sound').textContent = this.c.soundMuted() ? '🔇' : '🔊'
  }

  showTitle(hasSave: boolean): void {
    $('screen-title').classList.remove('hidden')
    $('screen-over').classList.add('hidden')
    $('hud').classList.add('hidden')
    $('btn-continue').classList.toggle('hidden', !hasSave)
    $('newgame-form').classList.add('hidden')
    $('title-menu').classList.remove('hidden')
  }

  startGame(): void {
    $('screen-title').classList.add('hidden')
    $('screen-over').classList.add('hidden')
    $('hud').classList.remove('hidden')
    this.closePanel()
  }

  updateTopbar(state: GameState): void {
    $('tb-turn').textContent = `Tour ${state.turn}`
    $('tb-era').textContent = `Ère ${eraName(state).toLowerCase()}`
    const civ = state.civs[0]
    let gpt = 0
    let spt = 0
    for (const city of civCities(state, civ.id)) {
      const y = cityYields(state, city)
      gpt += y.g
      spt += y.s
    }
    $('tb-gold').textContent = `🪙 ${Math.floor(civ.gold)}${gpt > 0 ? ` (+${Math.round(gpt)})` : ''}`
    const tech = civ.currentTech ? TECHS[civ.currentTech] : null
    $('tb-science').textContent = `🔬 ${Math.floor(civ.science)}${tech ? `/${tech.cost}` : ` (+${Math.round(spt)})`}`
    $('btn-tech').textContent = tech ? tech.icon : '🌐'
    $('btn-tech').title = tech ? `Recherche : ${tech.name}` : 'Technologies'
  }

  refreshBottom(state: GameState, ui: UIState, selectedUnit: Unit | null, selectedCity: City | null): void {
    const bar = $('bottombar')
    bar.innerHTML = ''
    const mk = (label: string, ico: string, cls: string, fn: () => void) => {
      const b = document.createElement('button')
      b.className = `action-btn ${cls}`
      b.innerHTML = `<span class="ico">${ico}</span><span>${label}</span>`
      b.addEventListener('click', (e) => {
        e.stopPropagation()
        fn()
      })
      bar.appendChild(b)
      return b
    }
    if (selectedUnit && selectedUnit.civ === 0) {
      const def = UNIT_TYPES[selectedUnit.type]
      if (def.canFound) mk('Fonder', '🏙️', '', () => this.c.unitSpecial())
      if (def.canBuild) mk('Aménager', '🔨', '', () => this.buildMenu(state, selectedUnit))
      mk(selectedUnit.sleeping ? 'Réveiller' : 'Dormir', selectedUnit.sleeping ? '☀️' : '😴', '', () => this.c.toggleSleep())
      mk('Licencier', '🗑️', 'danger', () => this.c.disbandSelected())
    } else if (selectedCity && selectedCity.civ === 0) {
      mk(selectedCity.name, '🏙️', '', () => this.openCityPanel(state, selectedCity))
    } else {
      const hint = document.createElement('div')
      hint.style.cssText = 'color:var(--text-dim);font-size:13px;padding:0 10px;align-self:center;text-align:center'
      hint.textContent = 'Touchez une unité, une ville, ou une case atteignable pour agir.'
      bar.appendChild(hint)
    }
    mk('Fin du tour', '⏭️', 'end-turn', () => this.c.endTurn())
  }

  buildMenu(state: GameState, u: Unit): void {
    const opts = improvementOptions(state, u)
    const t = tileAt(state, u.q, u.r)
    let html = `<div class="panel-title">Aménager la case<span></span></div>
      <div class="panel-sub">${t.improvement !== 'none' ? 'Déjà aménagée : ' + IMPROVEMENTS[t.improvement].name : 'Choisissez un aménagement :'}</div>`
    if (opts.length === 0) html += '<div class="panel-sub">Aucun aménagement possible ici.</div>'
    for (const imp of opts) {
      const d = IMPROVEMENTS[imp]
      html += `<button class="shop-item" data-imp="${imp}"><span class="ico">${d.icon}</span><span>${d.name}<span class="req">${d.turns} tours • ${yieldText(d.y)}</span></span></button>`
    }
    this.panel(html)
    document.querySelectorAll<HTMLElement>('#panel [data-imp]').forEach((b) => {
      b.addEventListener('click', () => this.c.buildImprovement(b.dataset.imp as Improvement))
    })
  }

  openCityPanel(state: GameState, city: City): void {
    const civ = state.civs[city.civ]
    const y = cityYields(state, city)
    const need = growNeed(city.pop)
    const next = city.queue[0]
    const nextCost = next ? costOf(next) : 0
    let html = `
      <div class="panel-title"><span>${city.capital ? '👑' : '🏙️'} ${city.name}</span><button class="panel-close" id="pclose">✕</button></div>
      <div class="panel-sub">Population ${city.pop} • ${civ.name}</div>
      <div class="stat-row"><span>🍞 Nourriture</span><b>${Math.floor(city.food)}/${need} (+${y.f}/tour)</b></div>
      <div class="bar food"><div style="width:${Math.min(100, (city.food / need) * 100)}%"></div></div>
      <div class="stat-row"><span>🔨 Production</span><b>${Math.floor(city.prod)}${next ? `/${nextCost}` : ''} (+${Math.round(y.p * civ.mod)}/tour)</b></div>
      <div class="bar prod"><div style="width:${next ? Math.min(100, (city.prod / nextCost) * 100) : 0}%"></div></div>
      <div class="stat-row"><span>🪙 Or</span><b>+${Math.round(y.g * civ.mod)}/tour</b></div>
      <div class="stat-row"><span>🔬 Science</span><b>+${Math.round(y.s * civ.mod)}/tour</b></div>
      <div class="shop-section">File de production</div>
      <div>${city.queue.length === 0 ? '<span class="panel-sub">Vide — choisissez ci-dessous.</span>' : ''}`
    for (let i = 0; i < city.queue.length; i++) {
      const it = city.queue[i]
      const label = it.kind === 'unit' ? `${UNIT_TYPES[it.type].icon} ${UNIT_TYPES[it.type].name}` : `${BUILDINGS[it.type].icon} ${BUILDINGS[it.type].name}`
      html += `<button class="queue-chip" data-q="${i}" title="Retirer">${label} ✕</button>`
    }
    html += `</div>
      <div class="shop-section">Unités</div>`
    for (const [type, def] of Object.entries(UNIT_TYPES)) {
      const locked = def.reqTech !== null && !civ.techs.includes(def.reqTech)
      html += `<button class="shop-item ${locked ? 'locked' : ''}" data-unit="${type}">
        <span class="ico">${def.icon}</span>
        <span>${def.name}<span class="req">${locked ? 'Requiert ' + TECHS[def.reqTech!].name : `Force ${def.str} • ${def.mp} mouv.`}</span></span>
        <span class="cost">${def.cost} 🔨</span></button>`
    }
    html += `<div class="shop-section">Bâtiments</div>`
    for (const [type, def] of Object.entries(BUILDINGS)) {
      const built = city.buildings.includes(type as never)
      const locked = (def.reqTech !== null && !civ.techs.includes(def.reqTech)) || built
      html += `<button class="shop-item ${locked ? 'locked' : ''}" data-bld="${type}">
        <span class="ico">${def.icon}</span>
        <span>${def.name}<span class="req">${built ? 'Construit' : def.reqTech ? 'Requiert ' + TECHS[def.reqTech].name : yieldText(def.y)}</span></span>
        <span class="cost">${def.cost} 🔨</span></button>`
    }
    this.panel(html)
    $('pclose').addEventListener('click', () => this.closePanel())
    document.querySelectorAll<HTMLElement>('#panel [data-q]').forEach((b) => {
      b.addEventListener('click', () => this.c.removeFromQueue(city, Number(b.dataset.q)))
    })
    document.querySelectorAll<HTMLElement>('#panel [data-unit]').forEach((b) => {
      b.addEventListener('click', () => this.c.enqueueProduction(city, { kind: 'unit', type: b.dataset.unit as never }))
    })
    document.querySelectorAll<HTMLElement>('#panel [data-bld]').forEach((b) => {
      b.addEventListener('click', () => this.c.enqueueProduction(city, { kind: 'building', type: b.dataset.bld as never }))
    })
  }

  openTechPanel(state: GameState): void {
    const civ = state.civs[0]
    let html = `<div class="panel-title"><span>🌐 Technologies</span><button class="panel-close" id="pclose">✕</button></div>`
    if (civ.currentTech) {
      const t = TECHS[civ.currentTech]
      html += `<div class="panel-sub">Recherche en cours :</div>
        <button class="shop-item current" id="stop-tech"><span class="ico">${t.icon}</span><span>${t.name}</span><span class="cost">${Math.floor(civ.science)}/${t.cost} 🔬</span></button>
        <div class="bar prod"><div style="width:${Math.min(100, (civ.science / t.cost) * 100)}%"></div></div>`
    } else {
      html += `<div class="panel-sub">Aucune recherche en cours. Choisissez une technologie :</div>`
    }
    let lastEra = -1
    for (const t of TECH_LIST) {
      if (t.era !== lastEra) {
        lastEra = t.era
        html += `<div class="shop-section">Ère ${ERAS[t.era].toLowerCase()}</div>`
      }
      const done = civ.techs.includes(t.id)
      const current = civ.currentTech === t.id
      const available = !done && t.req.every((r) => civ.techs.includes(r))
      const cls = done ? 'locked' : current ? 'current' : available ? '' : 'locked'
      const req = t.req.length > 0 && !available ? `Requiert ${t.req.map((r) => TECHS[r].name).join(', ')}` : t.desc
      html += `<button class="shop-item ${cls}" data-tech="${t.id}" ${available || current ? '' : 'disabled'}>
        <span class="ico">${done ? '✅' : t.icon}</span>
        <span>${t.name}<span class="req">${req}</span></span>
        <span class="cost">${done ? '' : `${t.cost} 🔬`}</span></button>`
    }
    this.panel(html)
    $('pclose').addEventListener('click', () => this.closePanel())
    const stop = $('stop-tech')
    if (stop) stop.addEventListener('click', () => this.c.setResearch(null))
    document.querySelectorAll<HTMLElement>('#panel [data-tech]').forEach((b) => {
      b.addEventListener('click', () => this.c.setResearch(b.dataset.tech!))
    })
  }

  openMenu(): void {
    const muted = this.c.soundMuted()
    this.modal(`
      <h2>Menu</h2>
      <button class="shop-item" id="m-save"><span class="ico">💾</span><span>Sauvegarder la partie</span></button>
      <button class="shop-item" id="m-sound"><span class="ico">${muted ? '🔇' : '🔊'}</span><span>${muted ? 'Activer le son' : 'Couper le son'}</span></button>
      <button class="shop-item" id="m-help"><span class="ico">❓</span><span>Comment jouer</span></button>
      <button class="shop-item" id="m-quit"><span class="ico">🏠</span><span>Sauvegarder et quitter au menu</span></button>
    `)
    $('m-save').addEventListener('click', () => { this.c.saveNow(); this.toast('Partie sauvegardée 💾', 'good'); this.closeModal() })
    $('m-sound').addEventListener('click', () => { this.c.toggleSound(); this.refreshSoundBtn(); this.closeModal(); this.openMenu() })
    $('m-help').addEventListener('click', () => { this.closeModal(); this.showHelp() })
    $('m-quit').addEventListener('click', () => { this.c.saveNow(); this.c.quitToTitle() })
  }

  showHelp(): void {
    this.modal(`
      <h2>❓ Comment jouer</h2>
      <p>Vous dirigez un empire sur une carte hexagonale. <b>Éliminez toutes les autres civilisations pour gagner</b> (victoire par domination).</p>
      <h3>Gestes tactiles</h3>
      <ul>
        <li><b>Toucher</b> une de vos unités ou villes pour la sélectionner.</li>
        <li>Les cases <b>bleues</b> sont atteignables : touchez-en une pour déplacer l'unité.</li>
        <li>Les cases <b>rouges</b> sont des cibles d'attaque : touchez pour frapper (les archers tirent à distance 2).</li>
        <li><b>Glisser</b> pour déplacer la carte, <b>pincer</b> pour zoomer.</li>
        <li>Touchez la minicarte pour centrer la caméra dessus.</li>
      </ul>
      <h3>À chaque tour</h3>
      <ul>
        <li>Vos villes produisent de la nourriture (population), de la production (unités/bâtiments), de l'or et de la science.</li>
        <li>Les <b>ouvriers 🔨</b> aménagent les cases (fermes, mines, scieries…).</li>
        <li>Les <b>colons 🚩</b> fondent de nouvelles villes.</li>
        <li>La science débloque des technologies (bouton 🌐 en haut).</li>
        <li>Rasez les campements barbares ⛺ pour des bonus, mais attention à leurs renforts !</li>
        <li>Terminez avec <b>⏭️ Fin du tour</b>.</li>
      </ul>
      <p class="keys">La partie est sauvegardée automatiquement à chaque tour. Installez le jeu sur votre écran d'accueil (menu du navigateur → « Ajouter à l'écran d'accueil ») pour jouer hors-ligne.</p>
    `)
  }

  panel(html: string): void {
    const p = $('panel')
    p.innerHTML = html
    p.classList.remove('hidden')
  }

  closePanel(): void {
    $('panel').classList.add('hidden')
  }

  modal(html: string): void {
    $('modal-body').innerHTML = html
    $('modal').classList.remove('hidden')
  }

  closeModal(): void {
    $('modal').classList.add('hidden')
  }

  toast(msg: string, cls = ''): void {
    const box = $('toasts')
    const t = document.createElement('div')
    t.className = `toast ${cls}`
    t.textContent = msg
    box.appendChild(t)
    while (box.children.length > 4) box.removeChild(box.firstChild!)
    setTimeout(() => t.remove(), 3200)
  }

  banner(text: string, ms = 1700): void {
    const b = $('banner')
    b.textContent = text
    b.classList.remove('hidden')
    clearTimeout(this.bannerTimer)
    this.bannerTimer = window.setTimeout(() => b.classList.add('hidden'), ms)
  }

  showAiOverlay(show: boolean): void {
    $('ai-overlay').classList.toggle('hidden', !show)
  }

  showGameOver(state: GameState): void {
    const win = state.winner === 0
    $('over-title').textContent = win ? '🏆 VICTOIRE !' : '💀 DÉFAITE'
    const winner = state.civs.find((c) => c.id === state.winner)
    $('over-text').textContent = win
      ? `Après ${state.turn} tours, ${state.civs[0].name} règne sur tout le monde connu.`
      : `Votre empire est tombé au tour ${state.turn}${winner ? ` — ${winner.name} règne désormais sur le monde.` : '.'}`
    const civ = state.civs[0]
    $('over-stats').innerHTML = `
      <div>⏳ Tours joués : <b>${state.turn}</b></div>
      <div>🏙️ Villes : <b>${civCities(state, civ.id).length}</b></div>
      <div>🌐 Technologies : <b>${civ.techs.length}/${TECH_LIST.length}</b></div>
      <div>⚔️ Unités : <b>${civUnits(state, civ.id).length}</b></div>
      <div>🎚️ Difficulté : <b>${DIFFICULTY[state.difficulty].label}</b></div>`
    $('screen-over').classList.remove('hidden')
  }
}

function yieldText(y: { f: number; p: number; g: number; s: number }): string {
  const parts: string[] = []
  if (y.f) parts.push(`+${y.f} 🍞`)
  if (y.p) parts.push(`+${y.p} 🔨`)
  if (y.g) parts.push(`+${y.g} 🪙`)
  if (y.s) parts.push(`+${y.s} 🔬`)
  return parts.join(' ') || '—'
}
