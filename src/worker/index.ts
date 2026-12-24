import { DurableObject } from 'cloudflare:workers'
import { addBaseline, apply, CommandError, emptyState, parseCommand, scoreChanges, toDisplay, type Env as BoardEnv } from '../shared/board'
import type { ClassRoom, ScoreChange, Settings, TeacherState } from '../shared/types'

interface Env { BOARD: DurableObjectNamespace<Board>; TEACHER_CODE?: string }
type Client = { role: 'teacher'; session: string } | { role: 'display'; code: string } | { role: 'pending' }

const SESSION_DAYS = 180
const DAY = 86_400_000
const LOGIN_WINDOW = 10 * 60_000
const LOGIN_ATTEMPTS = 20
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const DENIED = 4001

const boardEnv: BoardEnv = {
  newId: () => crypto.randomUUID(),
  // Rejection sampling keeps every letter equally likely.
  newCode: () => {
    let code = ''
    while (code.length < 8) {
      const byte = crypto.getRandomValues(new Uint8Array(1))[0]!
      if (byte < CODE_ALPHABET.length * 8) code += CODE_ALPHABET[byte % CODE_ALPHABET.length]
    }
    return code
  },
  now: () => new Date().toISOString(),
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
const fail = (error: string, status: number) => json({ error }, status)

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

const sessionCookie = (value: string, maxAge: number) =>
  `session=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`

export class Board extends DurableObject<Env> {
  private state: TeacherState = emptyState()
  private failures = new Map<string, { count: number; until: number }>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    // Kept for good, outside the live state, for statistics.
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS daily (
      day TEXT NOT NULL, class_id TEXT NOT NULL, student_id TEXT NOT NULL, gained INTEGER NOT NULL, lost INTEGER NOT NULL,
      PRIMARY KEY (class_id, student_id, day)) WITHOUT ROWID`)
    void ctx.blockConcurrencyWhile(async () => {
      const meta = await ctx.storage.get<{ version: number; settings: Settings; order: string[] }>('meta')
      if (!meta) return
      const rooms = await ctx.storage.list<ClassRoom>({ prefix: 'class:' })
      this.state = { version: meta.version, settings: meta.settings, classes: meta.order.flatMap(id => {
        const room = rooms.get(`class:${id}`)
        return room ? [addBaseline(room)] : []
      }) }
    })
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const route = `${request.method} ${url.pathname}`
    const origin = request.headers.get('Origin')
    if (origin && origin !== url.origin) return fail('בקשה ממקור לא מוכר', 403)

    if (route === 'POST /api/login') return this.login(request)
    if (route === 'GET /api/display') {
      const room = this.roomByCode(request.headers.get('X-Class-Code') ?? '')
      return room ? json(toDisplay(this.state, room)) : fail('קוד הכיתה לא נכון', 401)
    }

    const session = await this.session(request)
    if (route === 'GET /api/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return fail('נדרש WebSocket', 426)
      const wantsTeacher = url.searchParams.get('role') === 'teacher'
      if (wantsTeacher && !session) return fail('צריך להתחבר', 401)
      const { 0: client, 1: server } = new WebSocketPair()
      this.ctx.acceptWebSocket(server)
      server.serializeAttachment((wantsTeacher ? { role: 'teacher', session } : { role: 'pending' }) as Client)
      if (wantsTeacher) server.send(JSON.stringify(this.state))
      return new Response(null, { status: 101, webSocket: client })
    }

    if (!session) return fail('צריך להתחבר', 401)
    if (route === 'GET /api/teacher') return json(this.state)
    if (route === 'GET /api/history') return json(this.history())
    if (route === 'POST /api/logout') {
      await this.ctx.storage.delete(`session:${session}`)
      for (const ws of this.ctx.getWebSockets()) {
        const who = ws.deserializeAttachment() as Client
        if (who.role === 'teacher' && who.session === session) ws.close(DENIED, 'logout')
      }
      return json({}, 200, { 'Set-Cookie': sessionCookie('', 0) })
    }
    if (route === 'POST /api/command') {
      const body = await request.json().catch(() => null)
      const before = this.state
      try {
        const command = parseCommand(body)
        // One moment for both, so midnight cannot fall between them.
        const now = boardEnv.now()
        const env = { ...boardEnv, now: () => now }
        const next = apply(this.state, command, env)
        this.state = this.save(next, 'classId' in command ? command.classId : '', scoreChanges(this.state, command, env))
      } catch (e) {
        if (e instanceof CommandError) return fail(e.message, 400)
        throw e
      }
      this.broadcast(before)
      return json(this.state)
    }
    return fail('לא נמצא', 404)
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    const client = ws.deserializeAttachment() as Client
    if (client.role !== 'pending' || typeof message !== 'string' || message.length > 100) return
    ws.serializeAttachment({ role: 'display', code: message } satisfies Client)
    this.sendTo(ws)
  }

  webSocketClose(ws: WebSocket): void {
    ws.close()
  }

  private async login(request: Request): Promise<Response> {
    const expected = this.env.TEACHER_CODE
    if (!expected) return fail('לא הוגדר קוד מורה בשרת', 503)
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
    const now = Date.now()
    for (const [key, f] of this.failures) if (f.until < now) this.failures.delete(key)
    const entry = this.failures.get(ip) ?? { count: 0, until: now + LOGIN_WINDOW }
    if (entry.count >= LOGIN_ATTEMPTS) return fail('יותר מדי ניסיונות. נסה שוב בעוד 10 דקות.', 429)

    const body = await request.json<{ code?: unknown }>().catch(() => null)
    const given = typeof body?.code === 'string' ? body.code : ''
    if (await sha256(given) !== await sha256(expected)) {
      entry.count++
      this.failures.set(ip, entry)
      return fail('הקוד לא נכון', 401)
    }
    const token = crypto.randomUUID() + crypto.randomUUID()
    const sessions = await this.ctx.storage.list<number>({ prefix: 'session:' })
    const expired = [...sessions].filter(([, expires]) => expires < now).map(([key]) => key)
    if (expired.length) await this.ctx.storage.delete(expired.slice(0, 128))
    await this.ctx.storage.put(`session:${await sha256(token)}`, now + SESSION_DAYS * DAY)
    return json(this.state, 200, { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86_400) })
  }

  /** The stored (hashed) id of a live session, or null. */
  private async session(request: Request): Promise<string | null> {
    const token = /(?:^|;\s*)session=([\w-]+)/.exec(request.headers.get('Cookie') ?? '')?.[1]
    if (!token) return null
    const id = await sha256(token)
    const expires = await this.ctx.storage.get<number>(`session:${id}`)
    return expires && expires > Date.now() ? id : null
  }

  private save(next: TeacherState, classId: string, changes: ScoreChange[]): TeacherState {
    const entries: Record<string, unknown> = { meta: { version: next.version, settings: next.settings, order: next.classes.map(c => c.id) } }
    for (const room of next.classes) entries[`class:${room.id}`] = room
    const removed = this.state.classes.filter(c => !next.classes.some(n => n.id === c.id)).map(c => `class:${c.id}`)
    this.ctx.storage.transactionSync(() => {
      for (const key of removed) this.ctx.storage.kv.delete(key)
      for (const [key, value] of Object.entries(entries)) this.ctx.storage.kv.put(key, value)
      for (const c of changes) {
        this.ctx.storage.sql.exec(`INSERT INTO daily VALUES (?, ?, ?, ?, ?)
          ON CONFLICT DO UPDATE SET gained = gained + excluded.gained, lost = lost + excluded.lost`, c.day, classId, c.studentId, c.gained, c.lost)
      }
    })
    return next
  }

  /** Every student's points for every day. Deleted students stay in it, without a name. */
  private history() {
    const names = new Map(this.state.classes.flatMap(c => c.students.map(s => [s.id, s.name] as const)))
    return this.ctx.storage.sql.exec<{ day: string; class_id: string; student_id: string; gained: number; lost: number }>(
      'SELECT * FROM daily WHERE gained <> 0 OR lost <> 0 ORDER BY day, class_id, student_id').toArray()
      .map(r => ({ day: r.day, classId: r.class_id, studentId: r.student_id, name: names.get(r.student_id) ?? null, gained: r.gained, lost: r.lost }))
  }

  private roomByCode(code: string): ClassRoom | undefined {
    const wanted = code.trim().toUpperCase()
    return this.state.classes.find(c => c.code === wanted)
  }

  private broadcast(before: TeacherState): void {
    for (const ws of this.ctx.getWebSockets()) this.sendTo(ws, before)
  }

  private sendTo(ws: WebSocket, before?: TeacherState): void {
    const client = ws.deserializeAttachment() as Client
    try {
      if (client.role === 'teacher') ws.send(JSON.stringify(this.state))
      if (client.role === 'display') {
        const room = this.roomByCode(client.code)
        if (room) ws.send(JSON.stringify(toDisplay(this.state, room, before?.classes.find(c => c.id === room.id))))
        else ws.close(DENIED, 'unknown code')
      }
    } catch {
      // The socket is already closing; the client reconnects and gets the current state.
    }
  }
}

export default {
  fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
    return env.BOARD.getByName('main').fetch(request)
  },
} satisfies ExportedHandler<Env>
