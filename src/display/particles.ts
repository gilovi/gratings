interface Particle {
  x: number; y: number; vx: number; vy: number; gravity: number
  size: number; spin: number; angle: number; color: string; life: number; age: number
}

const GOLD = ['#ffc53d', '#ff9f1c', '#ffe08a', '#2ec4a0', '#3d7bff']
const RED = ['#d7263d', '#ff6b6b', '#7d1128', '#5b6880']

export class Particles {
  private items: Particle[] = []
  private ctx: CanvasRenderingContext2D
  private last = 0
  private running = false

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!
  }

  resize(): void {
    const ratio = Math.min(devicePixelRatio, 1.5)
    this.canvas.width = innerWidth * ratio
    this.canvas.height = innerHeight * ratio
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  /** Confetti from a card's whole width. */
  burst(box: DOMRect, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI * Math.random()
      const speed = 250 + Math.random() * 650
      this.add(box.x + Math.random() * box.width, box.y + box.height / 2, Math.cos(a) * speed, Math.sin(a) * speed, GOLD, 1100, 6 + Math.random() * 9, 1.6)
    }
  }

  spark(box: DOMRect): void {
    for (let i = 0; i < 3; i++) {
      this.add(box.x + Math.random() * box.width, box.bottom, (Math.random() - 0.5) * 80, 80 + Math.random() * 160, GOLD.slice(0, 3), 100, 3 + Math.random() * 5, 0.7)
    }
  }

  debris(box: DOMRect): void {
    for (let i = 0; i < 60; i++) {
      const side = Math.random() < 0.5 ? -1 : 1
      this.add(box.x + Math.random() * box.width, box.bottom, side * Math.random() * 480, -80 - Math.random() * 380, RED, 1300, 4 + Math.random() * 9, 1)
    }
  }

  cannons(): void {
    for (const side of [0, 1]) {
      for (let i = 0; i < 130; i++) {
        const speed = 700 + Math.random() * 900
        const a = Math.PI / 2 + (side ? 1 : -1) * (0.2 + Math.random() * 0.6)
        this.add(side * innerWidth, innerHeight, Math.cos(a) * speed, -Math.sin(a) * speed, GOLD, 900, 7 + Math.random() * 10, 2.8)
      }
    }
  }

  private add(x: number, y: number, vx: number, vy: number, colors: string[], gravity: number, size: number, life: number): void {
    this.items.push({
      x, y, vx, vy, gravity, size, life, age: 0,
      angle: Math.random() * 6, spin: (Math.random() - 0.5) * 14, color: colors[Math.floor(Math.random() * colors.length)]!,
    })
    if (this.running) return
    this.running = true
    this.last = performance.now()
    requestAnimationFrame(this.frame)
  }

  private frame = (now: number): void => {
    const dt = Math.max(0, Math.min((now - this.last) / 1000, 0.05))
    this.last = now
    const { ctx } = this
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    this.items = this.items.filter(p => (p.age += dt) < p.life && p.y < innerHeight + 40)
    for (const p of this.items) {
      p.vy += p.gravity * dt
      p.vx *= 1 - 0.9 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.angle += p.spin * dt
      ctx.save()
      ctx.globalAlpha = Math.min(1, (1 - p.age / p.life) * 2)
      ctx.translate(p.x, p.y)
      ctx.rotate(p.angle)
      ctx.fillStyle = p.color
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    this.running = this.items.length > 0
    if (this.running) requestAnimationFrame(this.frame)
  }
}
