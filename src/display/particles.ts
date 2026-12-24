interface Particle {
  x: number; y: number; vx: number; vy: number; gravity: number
  size: number; spin: number; angle: number; color: string; life: number; age: number
}

const GOLD = ['#ffc53d', '#ff9f1c', '#ffe08a', '#2ec4a0', '#3d7bff']
const FIRE = ['#fff3b0', '#ffc53d', '#ff8a1c', '#f2541b']
const SMOKE = ['#ffffff', '#c3cedd', '#9fb0c8']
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

  /** Rocket exhaust from the middle of the card. */
  flames(box: DOMRect): void {
    for (let i = 0; i < 9; i++) {
      this.add(box.x + box.width * (0.4 + Math.random() * 0.2), box.bottom - 6, (Math.random() - 0.5) * 170, 260 + Math.random() * 420, FIRE, 0, 9 + Math.random() * 16, 0.5)
    }
  }

  /** Sparks in every direction from a collision. */
  clash(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const speed = 200 + Math.random() * 900
      this.add(x, y, Math.cos(a) * speed, Math.sin(a) * speed, FIRE, 500, 5 + Math.random() * 11, 0.9)
    }
  }

  /** Air leaving a balloon. */
  puff(box: DOMRect): void {
    for (let i = 0; i < 2; i++) {
      this.add(box.x + box.width / 2, box.y + box.height / 2, (Math.random() - 0.5) * 420, (Math.random() - 0.5) * 420, SMOKE, -60, 10 + Math.random() * 12, 0.7)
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
