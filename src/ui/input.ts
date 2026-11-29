export interface InputHandlers {
  onTap: (sx: number, sy: number) => void
  onDrag: (dx: number, dy: number) => void
  onZoom: (factor: number, sx: number, sy: number) => void
}

export class Input {
  el: HTMLElement
  handlers: InputHandlers
  pointers = new Map<number, { x: number; y: number }>()
  pinchDist = 0
  downX = 0
  downY = 0
  downTime = 0
  moved = false

  constructor(el: HTMLElement, handlers: InputHandlers) {
    this.el = el
    this.handlers = handlers
    el.addEventListener('pointerdown', (e) => this.onDown(e))
    el.addEventListener('pointermove', (e) => this.onMove(e))
    el.addEventListener('pointerup', (e) => this.onUp(e))
    el.addEventListener('pointercancel', (e) => this.pointers.delete(e.pointerId))
    el.addEventListener('wheel', (e) => {
      e.preventDefault()
      const f = Math.exp(-e.deltaY * 0.0012)
      this.handlers.onZoom(f, e.clientX, e.clientY)
    }, { passive: false })
    el.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  onDown(e: PointerEvent): void {
    this.el.setPointerCapture?.(e.pointerId)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()]
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y)
      this.moved = true
    } else {
      this.downX = e.clientX
      this.downY = e.clientY
      this.downTime = performance.now()
      this.moved = false
    }
  }

  onMove(e: PointerEvent): void {
    const prev = this.pointers.get(e.pointerId)
    if (!prev) return
    const dx = e.clientX - prev.x
    const dy = e.clientY - prev.y
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (this.pinchDist > 0 && d > 0) {
        this.handlers.onZoom(d / this.pinchDist, (a.x + b.x) / 2, (a.y + b.y) / 2)
      }
      this.pinchDist = d
      this.moved = true
      return
    }
    if (Math.abs(e.clientX - this.downX) + Math.abs(e.clientY - this.downY) > 12) this.moved = true
    if (this.moved) this.handlers.onDrag(dx, dy)
  }

  onUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId)
    if (this.pointers.size < 2) this.pinchDist = 0
    if (!this.moved && performance.now() - this.downTime < 500) {
      this.handlers.onTap(e.clientX, e.clientY)
    }
    this.moved = false
  }
}
