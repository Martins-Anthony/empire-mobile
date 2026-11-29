export class Sound {
  ctx: AudioContext | null = null
  master: GainNode | null = null
  muted = false

  constructor() {
    try {
      this.muted = localStorage.getItem('empire-muted') === '1'
    } catch {
      this.muted = false
    }
  }

  ensure(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      this.ctx = new AC()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.muted ? 0 : 0.5
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  setMuted(m: boolean): void {
    this.muted = m
    try {
      localStorage.setItem('empire-muted', m ? '1' : '0')
    } catch {
      /* ignore */
    }
    if (this.master) this.master.gain.value = m ? 0 : 0.5
  }

  blip(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.2, slide = 0): void {
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    if (slide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur)
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + dur)
    osc.connect(g)
    g.connect(this.master)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }

  click(): void { this.ensure(); this.blip(660, 0.06, 'triangle', 0.12) }
  select(): void { this.ensure(); this.blip(520, 0.08, 'triangle', 0.14); this.blip(780, 0.1, 'sine', 0.1) }
  move(): void { this.ensure(); this.blip(340, 0.09, 'sine', 0.14, 120) }
  attack(): void { this.ensure(); this.blip(180, 0.12, 'sawtooth', 0.16, -60); this.blip(90, 0.16, 'square', 0.1, -30) }
  hit(): void { this.ensure(); this.blip(140, 0.1, 'sawtooth', 0.14, -40) }
  city(): void { this.ensure(); this.blip(392, 0.12, 'triangle', 0.16); setTimeout(() => this.blip(523, 0.12, 'triangle', 0.16), 90); setTimeout(() => this.blip(659, 0.2, 'triangle', 0.18), 180) }
  tech(): void { this.ensure(); this.blip(523, 0.1, 'sine', 0.14); setTimeout(() => this.blip(659, 0.1, 'sine', 0.14), 80); setTimeout(() => this.blip(880, 0.22, 'sine', 0.16), 160) }
  turn(): void { this.ensure(); this.blip(440, 0.07, 'triangle', 0.1) }
  build(): void { this.ensure(); this.blip(300, 0.08, 'square', 0.1, 60) }
  bad(): void { this.ensure(); this.blip(220, 0.15, 'sawtooth', 0.12, -80) }
  victory(): void { this.ensure(); [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.blip(f, 0.3, 'triangle', 0.18), i * 150)) }
  defeat(): void { this.ensure(); [392, 330, 262, 196].forEach((f, i) => setTimeout(() => this.blip(f, 0.32, 'sine', 0.16), i * 180)) }
}
