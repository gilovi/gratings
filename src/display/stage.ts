import type { DisplayState, Row } from '../shared/types'
import { layout, type Layout } from './layout'
import { Particles } from './particles'
import { FALLS, overtake, RISES, shuffled, type Fall, type Rise } from './shows'

interface Point { x: number; y: number }
interface Card extends Point { el: HTMLElement; body: HTMLElement; row: Row }
interface Fighter { card: Card; row: Row; to: Point; d: number }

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

  constructor(
    private root: HTMLElement, canvas: HTMLCanvasElement, private banner: HTMLElement,
    private nextRise: () => Rise = shuffled(RISES), private nextFall: () => Fall = shuffled(FALLS),
  ) {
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
    rank.textContent = String(row.rank)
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

    const contest = full ? overtake([...old.values()], next.rows, Object.fromEntries(stars.map(id => [id, delta(id)]))) : null
    const fighters = contest && [contest.winner, contest.loser].map(id => (
      { card: this.cards.get(id)!, row: rows.get(id)!, to: plan.slots.get(id)!, d: delta(id) })) as [Fighter, Fighter]

    await Promise.all([fighters && this.fight(...fighters), ...[...this.cards].map(async ([id, card]) => {
      if (id === contest?.winner || id === contest?.loser) return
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
    })])

    const leader = next.rows.find(r => r.rank === 1 && r.points > 0 && delta(r.id) > 0)
    const led = leader && old.get(leader.id)
    if (leader && full && (contest || !(led?.rank === 1 && led.points > 0))) {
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
    if (moved) await this.rises[this.nextRise()](card, to)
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
    const show = moved ? this.nextFall() : undefined
    if (show) await this.falls[show](card, to)
    await counted
    if (row) this.fill(card, row)
    loose.cancel()
    if (show === 'leaf' || show === 'balloon') {
      await body.animate({ transform: ['scale(1.05, .92)', 'scale(.98, 1.04)', 'none'] }, { duration: 400, easing: 'ease-out' }).finished
    } else if (show) {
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

  /** The new leader and the one before meet in the middle and ram each other until the new one wins. */
  private async fight(winner: Fighter, loser: Fighter): Promise<void> {
    const veil = add('veil', this.root)
    const title = add('title', veil, 'קרב על המקום הראשון!')
    const both = [winner, loser] as const
    const [w, h] = [this.root.clientWidth, this.root.clientHeight]
    const width = winner.card.el.clientWidth
    const gap = w * 0.08
    const size = Math.min(1.6, (w * 0.96 - gap) / 2 / width)
    // The winner fights from the right, the loser from the left.
    const side = (f: Fighter) => (f === winner ? 1 : -1)
    /** x is measured outwards from the middle of the arena, and the last pose is held. */
    const pose = (f: Fighter, steps: { x?: number; turn?: number; size?: number }[], options: KeyframeAnimationOptions) => {
      const held = f.card.body.animate(steps.map(p => ({
        transform: `translateX(${side(f) * (p.x ?? 0)}px) rotate(${side(f) * (p.turn ?? 0)}deg) scale(${size * (p.size ?? 1)})`,
      })), { fill: 'forwards', ...options })
      return held.finished
    }
    const together = (steps: (f: Fighter) => Parameters<typeof pose>[1], options: KeyframeAnimationOptions) => Promise.all(both.map(f => pose(f, steps(f), options)))
    const impact = (power: number) => {
      const box = this.root.getBoundingClientRect()
      this.particles.clash(box.x + w / 2, box.y + h / 2, 40 * power)
      const shake = 7 * power
      this.root.animate({ transform: ['none', `translate(${shake}px, ${-shake / 2}px)`, `translate(${-shake}px, ${shake / 2}px)`, `translate(${shake / 2}px, 0)`, 'none'] }, 300)
    }

    try {
      winner.card.el.classList.add('star', 'rising')
      loser.card.el.classList.add('star', 'rival')
      void veil.animate({ opacity: [0, 1] }, { duration: 400, fill: 'backwards' })
      void title.animate({ transform: ['scale(.4)', 'scale(1.1)', 'scale(1)'] }, { duration: 600, easing: 'ease-out' })
      const counted = Promise.all(both.map(async f => {
        if (!f.d) return
        this.badge(f.card, f.d)
        await this.count(f.card, f.d)
      }))
      await Promise.all(both.map(f => {
        const middle = w / 2 + side(f) * (width * size + gap) / 2
        void pose(f, [{ size: 1 / size }, { size: 1.08 }, {}], { duration: 800, easing: 'ease-in-out' })
        return this.move(f.card, { x: middle - width / 2, y: h / 2 - this.cardHeight / 2 }, { duration: 800, easing: 'cubic-bezier(.4, 0, .2, 1)' })
      }))
      await counted

      const touch = -gap / 2
      const ram = async (back: number, power: number) => {
        await together(() => [{}, { x: back, turn: 5 }], { duration: 320, easing: 'ease-out' })
        await together(() => [{ x: back, turn: 5 }, { x: touch, turn: -3 }], { duration: 190, easing: 'ease-in' })
        impact(power)
      }
      await ram(gap * 0.4, 1)
      await together(() => [{ x: touch, turn: -3 }, { x: gap * 0.25, turn: 4 }, {}], { duration: 330, easing: 'ease-out' })
      // The old leader looks stronger for a moment.
      await ram(gap * 0.6, 1.5)
      const push = gap * 0.45
      await together(f => [{ x: touch, turn: -3 }, { x: touch + side(f) * push, turn: f === winner ? 6 : -5 }], { duration: 450, easing: 'ease-out' })
      await together(f => [-1, 1, -1, 1, 0].map(i => ({ x: touch + side(f) * (push + i * 5), turn: f === winner ? 6 : -5 })), { duration: 400 })
      // Then the new one gathers strength and strikes.
      await Promise.all([
        pose(winner, [{ x: touch + push, turn: 6 }, { x: gap * 0.9, turn: 8, size: 1.12 }], { duration: 480, easing: 'ease-out' }),
        pose(loser, [{ x: touch - push, turn: -5 }, {}], { duration: 480, easing: 'ease-out' }),
      ])
      await pose(winner, [{ x: gap * 0.9, turn: 8, size: 1.12 }, { x: -gap, turn: -4, size: 1.12 }], { duration: 170, easing: 'ease-in' })
      impact(2.5)

      const center = -(width * size + gap) / 2
      const triumph = pose(winner, [{ x: -gap, turn: -4, size: 1.12 }, { x: center, size: 1.3 }, { x: center, size: 1.2 }], { duration: 650, easing: 'ease-out' })
      void loser.card.body.animate({ transform: [`scale(${size})`, 'scale(.8) rotate(-360deg)', 'scale(1) rotate(-720deg)'] }, { duration: 1000, easing: 'ease-out', fill: 'forwards' })
      const knocked = this.move(loser.card, loser.to, { duration: 1000, easing: 'cubic-bezier(.2, .6, .4, 1)' }).then(() => {
        this.particles.debris(loser.card.body.getBoundingClientRect())
      })
      await triumph
      void veil.animate({ opacity: [1, 0] }, { duration: 500, fill: 'forwards' })
      void pose(winner, [{ x: center, size: 1.2 }, { size: 1.06 / size }], { duration: 800, easing: 'ease-in-out' })
      await Promise.all([knocked, this.trailing(() => this.particles.spark(winner.card.body.getBoundingClientRect()),
        this.move(winner.card, winner.to, { duration: 800, easing: 'cubic-bezier(.5, -.15, .2, 1.12)' }))])
      for (const f of both) this.fill(f.card, f.row)
      this.particles.burst(winner.card.body.getBoundingClientRect(), 90)
      this.ring(winner.card)
    } finally {
      veil.remove()
      for (const f of both) {
        for (const a of f.card.body.getAnimations()) a.cancel()
        f.card.el.classList.remove('star', 'rising', 'rival')
      }
    }
  }

  /** From the lift off the board to the landing. */
  private rises: Record<Rise, (card: Card, to: Point) => Promise<void>> = {
    launch: async (card, to) => {
      const duration = Math.min(1500, 700 + this.distance(card, to) * 0.8)
      const lean = Math.sign(Math.round(to.x - card.x)) * 4
      card.body.animate({ transform: ['scale(1.06)', `scale(1.1) rotate(${lean}deg)`, 'scale(1.06)'] }, duration)
      await this.trailing(() => this.particles.spark(card.body.getBoundingClientRect()),
        this.move(card, to, { duration, easing: 'cubic-bezier(.5, -.15, .2, 1.12)' }))
    },
    rocket: async (card, to) => {
      const rocket = add('rocket', card.el, '🚀')
      const rumble = Array.from({ length: 13 }, (_, i) => ({ transform: `scale(1.06) translate(${i % 2 ? 5 : -5}px, ${i % 3 - 1}px)` }))
      await this.trailing(() => this.particles.flames(card.body.getBoundingClientRect()), (async () => {
        await card.body.animate(rumble, 600).finished
        await this.move(card, to, { duration: 850, easing: 'cubic-bezier(.75, 0, .25, 1)' })
      })())
      void rocket.animate({ opacity: [1, 0], translate: ['0 0', '0 -60vh'] }, { duration: 700, easing: 'ease-in', fill: 'forwards' }).finished.then(() => rocket.remove())
    },
    somersault: async (card, to) => {
      const duration = 1400
      const flips = ['0deg', '360deg', '720deg'].map((turn, i) => ({ transform: `perspective(1200px) scale(${i === 1 ? 1.3 : 1.06}) rotateX(${turn})` }))
      card.body.animate(flips, { duration, easing: 'ease-in-out' })
      await this.trailing(() => this.particles.spark(card.body.getBoundingClientRect()), this.move(card, to, { duration, easing: 'ease-in-out' }))
    },
    hops: async (card, to) => {
      await this.steps(card, to, async (next, duration) => {
        card.body.animate([
          { transform: 'scale(1.1, .85)' }, { transform: 'scale(1.02, 1.12)', offset: 0.35 }, { transform: 'scale(1.06)', offset: 0.8 }, { transform: 'scale(1.1, .88)' },
        ], duration)
        await this.move(card, next, { duration, easing: 'cubic-bezier(.3, 0, .3, 1.5)' })
        this.particles.burst(card.body.getBoundingClientRect(), 14)
      })
    },
    lightning: async (card, to) => {
      const flicker = [1, 1.6, 1, 1.8, 1].map(b => ({ filter: `brightness(${b})` }))
      await card.body.animate(flicker, 450).finished
      this.bolt(card, to)
      const gone = card.body.animate({ opacity: [1, 0], transform: ['scale(1.06)', 'scale(1.3, .05)'] }, { duration: 180, fill: 'forwards' })
      await gone.finished
      await this.move(card, to, { duration: 1 })
      this.particles.burst(card.body.getBoundingClientRect(), 50)
      const back = card.body.animate({ opacity: [0, 1, 1], transform: ['scale(1.5, .05)', 'scale(1.35)', 'scale(1.06)'] }, { duration: 420, easing: 'ease-out' })
      gone.cancel()
      await back.finished
    },
  }

  /** From hanging loose to the landing. */
  private falls: Record<Fall, (card: Card, to: Point) => Promise<void>> = {
    drop: (card, to) => this.move(card, to, { duration: Math.min(950, 380 + this.distance(card, to) * 0.6), easing: 'cubic-bezier(.6, 0, .95, .6)' }),
    leaf: async (card, to) => {
      const duration = 1900
      const sway = card.body.clientWidth * 0.07
      card.body.animate([-4, 7, -7, 6, -4, 0].map((turn, i) => ({
        transform: `translateX(${i === 0 || i === 5 ? 0 : i % 2 ? sway : -sway}px) rotate(${turn}deg)`, easing: 'ease-in-out',
      })), duration)
      await this.move(card, to, { duration, easing: 'cubic-bezier(.35, .1, .65, .9)' })
    },
    balloon: async (card, to) => {
      const duration = 1500
      const [w, h] = [card.body.clientWidth * 0.12, this.cardHeight * 1.2]
      const loops = Array.from({ length: 7 }, (_, i) => {
        const wild = i === 0 || i === 6 ? 0 : 1
        const [x, y] = [(Math.random() * 2 - 1) * w * wild, (Math.random() * 2 - 1) * h * wild]
        return { transform: `translate(${x}px, ${y}px) scale(${1 - i * 0.08}) rotate(${wild * (i % 2 ? 14 : -14)}deg)`, easing: 'ease-in-out' }
      })
      card.body.animate(loops, duration)
      await this.trailing(() => this.particles.puff(card.body.getBoundingClientRect()), this.move(card, to, { duration, easing: 'ease-in-out' }))
    },
    stairs: async (card, to) => {
      await this.steps(card, to, async (next, duration) => {
        card.body.animate({ transform: ['rotate(-4deg)', 'rotate(5deg)', 'scale(1.03, .86)'] }, duration)
        await this.move(card, next, { duration, easing: 'cubic-bezier(.4, -.5, .9, .7)' })
      })
    },
  }

  private distance = (card: Card, to: Point) => Math.hypot(to.x - card.x, to.y - card.y)

  private async trailing(emit: () => void, travel: Promise<void>): Promise<void> {
    const trail = setInterval(emit, 24)
    try { await travel } finally { clearInterval(trail) }
  }

  /** Goes one row at a time, in five steps at most. */
  private async steps(card: Card, to: Point, step: (next: Point, duration: number) => Promise<void>): Promise<void> {
    const from = { x: card.x, y: card.y }
    const n = Math.min(5, Math.max(2, Math.round(Math.abs(to.y - from.y) / (this.cardHeight * 1.13))))
    for (let i = 1; i <= n; i++) {
      await step({ x: from.x + (to.x - from.x) * i / n, y: from.y + (to.y - from.y) * i / n }, Math.min(420, 1700 / n))
    }
  }

  /** A jagged line from the card to where it will appear. */
  private bolt(from: Point, to: Point): void {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.classList.add('bolt')
    const middle = { x: (this.root.querySelector('.card')?.clientWidth ?? 0) / 2, y: this.cardHeight / 2 }
    const points = Array.from({ length: 9 }, (_, i) => {
      const off = i === 0 || i === 8 ? 0 : (i % 2 ? 1 : -1) * (25 + Math.random() * 45)
      return `${middle.x + from.x + (to.x - from.x) * i / 8 + off},${middle.y + from.y + (to.y - from.y) * i / 8}`
    }).join(' ')
    for (const name of ['glow', 'core']) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline')
      line.classList.add(name)
      line.setAttribute('points', points)
      svg.append(line)
    }
    this.root.append(svg)
    void svg.animate({ opacity: [1, 1, 0] }, { duration: 650, fill: 'forwards' }).finished.then(() => svg.remove())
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
