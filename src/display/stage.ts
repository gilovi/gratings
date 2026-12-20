import type { DisplayState, Row } from '../shared/types'
import { layout, type Layout } from './layout'
import { Particles } from './particles'

interface Point { x: number; y: number }
interface Card extends Point { el: HTMLElement; body: HTMLElement; row: Row }

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
const number = (n: number) => (n < 0 ? `−${-n}` : `${n}`)
const at = (p: Point) => `translate(${p.x}px, ${p.y}px)`
/** With more movers than this, a full show for each one would be noise. */
const MAX_STARS = 3

function add(className: string, parent: HTMLElement, text = ''): HTMLElement {
  const node = document.createElement('div')
  node.className = className
  node.textContent = text
  parent.append(node)
  return node
}

/** Draws the board and animates from each state to the next, one change at a time. */
export class Stage {
  private cards = new Map<string, Card>()
  private shown: DisplayState | undefined
  private waiting: DisplayState | undefined
  private playing = false
  private cardHeight = 0
  private heads: HTMLElement[] = []
  private particles: Particles
  private calm = matchMedia('(prefers-reduced-motion: reduce)')

  constructor(private root: HTMLElement, canvas: HTMLCanvasElement, private banner: HTMLElement) {
    this.particles = new Particles(canvas)
    this.particles.resize()
    addEventListener('resize', () => {
      this.particles.resize()
      if (!this.playing && this.shown) this.draw(this.shown)
    })
  }

  update(next: DisplayState): void {
    // Changes that arrive during an animation are merged into one.
    const deltas = { ...this.waiting?.deltas }
    for (const [id, d] of Object.entries(next.deltas)) deltas[id] = (deltas[id] ?? 0) + d
    this.waiting = { ...next, deltas }
    if (!this.playing) void this.run()
  }

  private async run(): Promise<void> {
    this.playing = true
    while (this.waiting) {
      const next = this.waiting
      const old = this.shown
      const size = `${this.root.clientWidth}x${this.root.clientHeight}`
      this.waiting = undefined
      this.shown = next
      try {
        if (!old || document.hidden) this.draw(next)
        else if (next.resets > old.resets) await this.reset(next)
        else if (old.view !== next.view || old.className !== next.className) await this.swap(next)
        else await this.play(next)
      } catch (e) {
        console.error(e)
        this.draw(next)
      }
      if (size !== `${this.root.clientWidth}x${this.root.clientHeight}`) this.draw(next)
    }
    this.playing = false
  }

  /** Places everything with no animation. */
  private draw(state: DisplayState): void {
    const plan = this.measure(state)
    for (const c of this.cards.values()) c.el.remove()
    this.cards.clear()
    for (const row of state.rows) this.create(row, plan.slots.get(row.id)!)
  }

  private measure(state: DisplayState): Layout {
    const plan = layout(state.rows, this.root.clientWidth, this.root.clientHeight)
    this.cardHeight = plan.height
    this.root.style.setProperty('--w', `${plan.width}px`)
    this.root.style.setProperty('--h', `${plan.height}px`)
    for (const h of this.heads) h.remove()
    this.heads = plan.heads.map(h => {
      const node = add('head', this.root, h.text)
      node.style.transform = at(h)
      return node
    })
    return plan
  }

  private create(row: Row, { x, y }: Point): Card {
    const el = add('card', this.root)
    const body = add('body', el)
    add('rank', body)
    add('name', body)
    add('points', body).dir = 'ltr'
    const card: Card = { el, body, row, x, y }
    el.style.transform = at(card)
    this.cards.set(row.id, card)
    this.fill(card, row)
    return card
  }

  private fill(card: Card, row: Row): void {
    card.row = row
    const [rank, name, points] = [...card.body.children] as [HTMLElement, HTMLElement, HTMLElement]
    // Before anyone has points the whole class is tied for first, which says nothing.
    rank.textContent = row.rank === 1 && row.points === 0 ? '' : String(row.rank)
    card.body.dataset.medal = row.points > 0 && row.rank <= 3 ? String(row.rank) : ''
    points.textContent = number(row.points)
    points.classList.toggle('neg', row.points < 0)
    name.textContent = row.name
    name.style.fontSize = ''
    const ratio = name.clientWidth / name.scrollWidth
    if (ratio < 1) name.style.fontSize = `${Math.max(0.5, ratio * 0.98) * parseFloat(getComputedStyle(name).fontSize)}px`
  }

  private async swap(next: DisplayState): Promise<void> {
    const out = this.root.animate({ opacity: [1, 0] }, { duration: 250, fill: 'forwards' })
    await out.finished
    this.draw(next)
    out.cancel()
    await this.root.animate({ opacity: [0, 1] }, 350).finished
  }

  private async reset(next: DisplayState): Promise<void> {
    const flip = (from: string, to: string, options: KeyframeAnimationOptions) =>
      Promise.all([...this.cards.values()].map((c, i) =>
        c.body.animate({ transform: [from, to] }, { delay: this.calm.matches ? 0 : i * 35, ...options, duration: this.calm.matches ? 1 : 400 }).finished))
    const announcement = this.announce('מתחילים מחדש!')
    await flip('rotateX(0deg)', 'rotateX(90deg)', { fill: 'both', easing: 'ease-in' })
    this.draw(next)
    await flip('rotateX(-90deg)', 'rotateX(0deg)', { fill: 'backwards', easing: 'ease-out' })
    await announcement
  }

  private async play(next: DisplayState): Promise<void> {
    const old = new Map([...this.cards].map(([id, c]) => [id, c.row]))
    const above = -this.cardHeight - 80
    const below = this.root.clientHeight + 40
    const plan = this.measure(next)
    const rows = new Map(next.rows.map(r => [r.id, r]))

    // Joining the first five comes from below; joining the last five comes from above.
    for (const row of next.rows) {
      if (this.cards.has(row.id)) continue
      const card = this.create(row, { x: plan.slots.get(row.id)!.x, y: row.group === 'bottom' ? above : below })
      // Start the count from where the student was, not from the new total.
      card.row = { ...row, points: row.points - (next.deltas[row.id] ?? 0) }
    }

    const delta = (id: string): number => {
      const [a, b] = [old.get(id), rows.get(id)]
      return next.deltas[id] ?? (a && b ? b.points - a.points : 0)
    }
    const stars = [...this.cards.keys()].filter(id => delta(id) !== 0)
    const full = stars.length > 0 && stars.length <= MAX_STARS && !this.calm.matches

    await Promise.all([...this.cards].map(async ([id, card]) => {
      const row = rows.get(id)
      // Cards join and leave past the edge of the list, so they must not show over the header.
      const delay = full ? 650 : 0
      if (!old.has(id)) card.el.animate({ opacity: [0, 1] }, { delay, duration: 400, fill: 'backwards' })
      if (!row) card.el.animate({ opacity: [1, 0] }, { delay: delay + 200, duration: 400, fill: 'forwards' })
      const target = plan.slots.get(id) ?? { x: card.x, y: card.row.group === 'bottom' ? above : below }
      const d = delta(id)
      if (d > 0 && full) await this.rise(card, row, target, d)
      else if (d < 0 && full) await this.fall(card, row, target, d)
      else await this.glide(card, row, target, d, delay)
      if (!row) {
        card.el.remove()
        this.cards.delete(id)
      }
    }))

    const leader = next.rows.find(r => r.rank === 1 && r.points > 0 && delta(r.id) > 0)
    const led = leader && old.get(leader.id)
    if (leader && full && !(led?.rank === 1 && led.points > 0)) {
      this.particles.cannons()
      // Skip the banner when the teacher has already moved on.
      if (!this.waiting) await this.announce(`${leader.name} במקום הראשון!`)
    }
  }

  private moves = (card: Card, to: Point) => Math.abs(card.x - to.x) > 1 || Math.abs(card.y - to.y) > 1

  private async move(card: Card, to: Point, options: KeyframeAnimationOptions): Promise<void> {
    const from = at(card)
    card.x = to.x
    card.y = to.y
    card.el.style.transform = at(to)
    await card.el.animate({ transform: [from, at(to)] }, { fill: 'backwards', ...options }).finished
  }

  private async glide(card: Card, row: Row | undefined, to: Point, d: number, delay: number): Promise<void> {
    let counted: Promise<void> | undefined
    if (d) {
      this.badge(card, d)
      counted = this.count(card, d)
      card.body.animate({ backgroundColor: [d > 0 ? '#ffe08a' : '#ffc4ca', '#ffffff'] }, 1200)
    }
    if (this.moves(card, to)) await this.move(card, to, { duration: 800, delay, easing: 'cubic-bezier(.3, 0, .15, 1)' })
    await counted
    if (row) this.fill(card, row)
  }

  private async rise(card: Card, row: Row | undefined, to: Point, d: number): Promise<void> {
    const { el, body } = card
    const moved = this.moves(card, to)
    el.classList.add('star', 'rising')
    this.badge(card, d)
    const counted = this.count(card, d)
    // Crouch, then lift off the board.
    const lift = body.animate([
      { transform: 'scale(1)' },
      { transform: 'scale(.95, .86)', offset: 0.4 },
      { transform: 'scale(1.06)' },
    ], { duration: 600, fill: 'forwards', easing: 'ease-in-out' })
    await lift.finished
    if (moved) {
      const trail = setInterval(() => this.particles.spark(body.getBoundingClientRect()), 24)
      const distance = Math.hypot(to.x - card.x, to.y - card.y)
      const lean = Math.sign(Math.round(to.x - card.x)) * 4
      const duration = Math.min(1500, 700 + distance * 0.8)
      body.animate({ transform: ['scale(1.06)', `scale(1.1) rotate(${lean}deg)`, 'scale(1.06)'] }, duration)
      await this.move(card, to, { duration, easing: 'cubic-bezier(.5, -.15, .2, 1.12)' })
      clearInterval(trail)
    }
    await counted
    if (row) this.fill(card, row)
    this.particles.burst(body.getBoundingClientRect(), moved ? 90 : 25)
    if (moved) this.ring(card)
    lift.cancel()
    el.classList.remove('rising')
    await body.animate({ transform: ['scale(1.06)', 'scale(.97, .92)', 'scale(1.02)', 'scale(1)'] }, { duration: 480, easing: 'ease-out' }).finished
    el.classList.remove('star')
  }

  private async fall(card: Card, row: Row | undefined, to: Point, d: number): Promise<void> {
    const { el, body } = card
    const moved = this.moves(card, to)
    el.classList.add('star', 'falling')
    this.badge(card, d)
    const counted = this.count(card, d)
    // The card shakes loose and hangs at an angle before it drops.
    const shake = [0, -10, 10, -12, 12, -8, 8, 0].map(x => ({ transform: `translateX(${x}px) rotate(${x / 10}deg)` }))
    const loose = body.animate(moved ? [...shake, { transform: 'translateX(0) rotate(-4deg)' }] : shake, { duration: 650, fill: 'forwards' })
    await loose.finished
    if (moved) {
      const distance = Math.hypot(to.x - card.x, to.y - card.y)
      await this.move(card, to, { duration: Math.min(950, 380 + distance * 0.6), easing: 'cubic-bezier(.6, 0, .95, .6)' })
    }
    await counted
    if (row) this.fill(card, row)
    loose.cancel()
    if (moved) {
      this.particles.debris(body.getBoundingClientRect())
      this.root.animate({ transform: ['none', 'translateY(12px)', 'translateY(-7px)', 'translateY(3px)', 'none'] }, 360)
      await body.animate([
        { transform: 'rotate(-4deg) scale(1.02, .84)' },
        { transform: 'translateY(-16px) rotate(2deg)' },
        { transform: 'scale(1.01, .94)' },
        { transform: 'translateY(-4px)' },
        { transform: 'none' },
      ], { duration: 600, easing: 'ease-out' }).finished
    }
    await wait(250)
    el.classList.remove('falling', 'star')
  }

  private badge(card: Card, d: number): void {
    const badge = add(d > 0 ? 'badge up' : 'badge down', card.el, d > 0 ? `+${d}` : number(d))
    badge.dir = 'ltr'
    void badge.animate([
      { opacity: 0, transform: 'scale(.3)' },
      { opacity: 1, transform: 'scale(1.25)', offset: 0.15 },
      { opacity: 1, transform: 'scale(1)', offset: 0.25 },
      { opacity: 1, transform: 'scale(1)', offset: 0.85 },
      { opacity: 0, transform: 'scale(.8)' },
    ], { duration: 2400, fill: 'both' }).finished.then(() => badge.remove())
  }

  private ring(card: Card): void {
    const ring = add('ring', card.el)
    void ring.animate({ opacity: [0.9, 0], transform: ['scale(1)', 'scale(1.08, 1.7)'] }, { duration: 600, easing: 'ease-out', fill: 'forwards' })
      .finished.then(() => ring.remove())
  }

  private async count(card: Card, d: number): Promise<void> {
    const points = card.body.lastElementChild as HTMLElement
    const from = card.row.points
    const steps = Math.min(Math.abs(d), 20)
    for (let i = 0; i <= steps; i++) {
      points.textContent = number(Math.round(from + (d * i) / steps))
      await wait(500 / steps)
    }
  }

  private async announce(text: string): Promise<void> {
    this.banner.textContent = text
    await this.banner.animate([
      { opacity: 0, transform: 'scale(.6)' },
      { opacity: 1, transform: 'scale(1.06)', offset: 0.12 },
      { opacity: 1, transform: 'scale(1)', offset: 0.18 },
      { opacity: 1, transform: 'scale(1)', offset: 0.85 },
      { opacity: 0, transform: 'scale(1.04)' },
    ], { duration: 2000 }).finished
    this.banner.textContent = ''
  }
}
