import { DurableObject } from 'cloudflare:workers'
import { addBaseline, apply, cleanName, CommandError, emptyState, parseCommand, scoreChanges, toDisplay, type Env as BoardEnv } from '../shared/board'
import { BOARD_ID, boardOfCode, cleanCode, CODE_LENGTH, MAIN } from '../shared/boards'
import { withSchedule } from '../shared/schedule'
import type { ClassRoom, ScoreChange, Settings, Teacher, TeacherState, TeacherView } from '../shared/types'

interface Env { BOARD: DurableObjectNamespace<Board>; TEACHER_CODE?: string }
/** An empty hash lets nobody in: a teacher in the middle of being deleted. */
interface TeacherRecord extends Teacher { codeHash: string }
type Client = { role: 'teacher'; session: string } | { role: 'display'; code: string } | { role: 'pending' }

const SESSION_DAYS = 180
const DAY = 86_400_000
const LOGIN_WINDOW = 10 * 60_000
const LOGIN_ATTEMPTS = 20
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const DENIED = 4001
const MAX_TEACHERS = 100
const TEACHER_CODE_LENGTH = 10

function randomCode(length: number): string {
  let code = ''
  // Rejection sampling keeps every letter equally likely.
  while (code.length < length) {
    const byte = crypto.getRandomValues(new Uint8Array(1))[0]!
    if (byte < CODE_ALPHABET.length * 8) code += CODE_ALPHABET[byte % CODE_ALPHABET.length]
  }
  return code
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
const fail = (error: string, status: number) => json({ error }, status)

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/** The cookie of an added teacher starts with the board id; the main board's has only the token. */
function readCookie(request: Request): { board: string; token: string } | null {
  const [, board, token] = /(?:^|;\s*)session=(?:([^.;\s]+)\.)?([\w-]+)(?:;|$)/.exec(request.headers.get('Cookie') ?? '') ?? []
  if (!token || (board && !BOARD_ID.test(board))) return null
  return { board: board ?? MAIN, token }
}

const sessionCookie = (value: string, maxAge: number) =>
  `session=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`

export class Board extends DurableObject<Env> {
  private state: TeacherState = emptyState()
  private failures = new Map<string, { count: number; until: number }>()
  private readonly board: string
  private readonly boardEnv: BoardEnv

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    if (!ctx.id.name) throw new Error('A board must be opened by name')
    const board = this.board = ctx.id.name
    this.boardEnv = {
      newId: () => crypto.randomUUID(),
      newCode: () => (board === MAIN ? '' : board) + randomCode(CODE_LENGTH),
      now: () => new Date().toISOString(),
    }
    // Nothing is written here, so a request with a made-up board id leaves no storage behind.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    void ctx.blockConcurrencyWhile(async () => {
      const meta = await ctx.storage.get<{ version: number; settings: Settings; order: string[] }>('meta')
      if (!meta) return
      const rooms = await ctx.storage.list<ClassRoom>({ prefix: 'class:' })
      this.state = { version: meta.version, settings: withSchedule(meta.settings), classes: meta.order.flatMap(id => {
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
      if (wantsTeacher) server.send(JSON.stringify(this.view()))
      return new Response(null, { status: 101, webSocket: client })
    }

    if (!session) return fail('צריך להתחבר', 401)
    if (route === 'GET /api/teacher') return json(this.view())
    if (route === 'GET /api/history') return json(this.history())
    if (url.pathname.startsWith('/api/teachers')) return this.manageTeachers(route, request)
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
        const now = this.boardEnv.now()
        const env = { ...this.boardEnv, now: () => now }
        const next = apply(this.state, command, env)
        this.state = this.save(next, 'classId' in command ? command.classId : '', scoreChanges(this.state, command, env))
      } catch (e) {
        if (e instanceof CommandError) return fail(e.message, 400)
        throw e
      }
      this.broadcast(before)
      return json(this.view())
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
    const [exact, typed, main] = await Promise.all([sha256(given), sha256(cleanCode(given)), sha256(expected)])
    const board = exact === main ? MAIN : this.teachers().find(t => t.codeHash === typed)?.id
    if (!board) {
      entry.count++
      this.failures.set(ip, entry)
      return fail('הקוד לא נכון', 401)
    }
    const { token, view } = board === MAIN ? await this.openSession() : await this.env.BOARD.getByName(board).openSession()
    return json(view, 200, { 'Set-Cookie': sessionCookie(board === MAIN ? token : `${board}.${token}`, SESSION_DAYS * 86_400) })
  }

  /** Called by the main board once it has checked the teacher's code. */
  async openSession(): Promise<{ token: string; view: TeacherView }> {
    const now = Date.now()
    const token = crypto.randomUUID() + crypto.randomUUID()
    const sessions = await this.ctx.storage.list<number>({ prefix: 'session:' })
    const expired = [...sessions].filter(([, expires]) => expires < now).map(([key]) => key)
    if (expired.length) await this.ctx.storage.delete(expired.slice(0, 128))
    await this.ctx.storage.put(`session:${await sha256(token)}`, now + SESSION_DAYS * DAY)
    return { token, view: this.view() }
  }

  /** Called by the main board: signs the teacher out everywhere. */
  async closeSessions(): Promise<void> {
    const keys = [...(await this.ctx.storage.list({ prefix: 'session:' })).keys()]
    for (let i = 0; i < keys.length; i += 128) await this.ctx.storage.delete(keys.slice(i, i + 128))
    for (const ws of this.ctx.getWebSockets()) {
      if ((ws.deserializeAttachment() as Client).role === 'teacher') ws.close(DENIED, 'signed out')
    }
  }

  /** Called by the main board: deletes the teacher's classes, history and sessions for good. */
  async erase(): Promise<void> {
    if (this.board === MAIN) throw new Error('The main board cannot be erased')
    await this.ctx.storage.deleteAll()
    this.state = emptyState()
    for (const ws of this.ctx.getWebSockets()) ws.close(DENIED, 'deleted')
  }

  private teachers(): TeacherRecord[] {
    return this.ctx.storage.kv.get<TeacherRecord[]>('teachers') ?? []
  }

  private async manageTeachers(route: string, request: Request): Promise<Response> {
    if (this.board !== MAIN) return fail('רק המורה הראשי מנהל מורים', 403)
    const reply = (extra: { code?: string } = {}) => json({ teachers: this.teachers().map(({ id, name }) => ({ id, name })), ...extra })
    if (route === 'GET /api/teachers') return reply()

    const body = await request.json<{ id?: unknown; name?: unknown } | null>().catch(() => null)
    const code = randomCode(TEACHER_CODE_LENGTH)
    const codeHash = await sha256(code)
    // From here on the list is read and written with no await between, so two requests cannot overwrite each other.
    const list = this.teachers()
    if (route === 'POST /api/teachers') {
      if (list.length >= MAX_TEACHERS) return fail(`אפשר עד ${MAX_TEACHERS} מורים`, 400)
      try {
        const name = cleanName(body?.name)
        let id = randomCode(2)
        while (list.some(t => t.id === id)) id = randomCode(2)
        this.ctx.storage.kv.put('teachers', [...list, { id, name, codeHash }])
      } catch (e) {
        if (e instanceof CommandError) return fail(e.message, 400)
        throw e
      }
      return reply({ code })
    }

    const teacher = list.find(t => t.id === body?.id)
    if (!teacher) return fail('המורה לא נמצא', 400)
    const setHash = (hash: string) => this.ctx.storage.kv.put('teachers', list.map(t => (t === teacher ? { ...t, codeHash: hash } : t)))
    const board = this.env.BOARD.getByName(teacher.id)
    if (route === 'POST /api/teachers/code') {
      setHash(codeHash)
      await board.closeSessions()
      return reply({ code })
    }
    if (route === 'POST /api/teachers/delete') {
      // Stays on the list until the board is empty, so a failure in the middle can be retried.
      setHash('')
      await board.erase()
      this.ctx.storage.kv.put('teachers', this.teachers().filter(t => t.id !== teacher.id))
      return reply()
    }
    return fail('לא נמצא', 404)
  }

  private view(): TeacherView {
    return { ...this.state, board: this.board }
  }

  /** The stored (hashed) id of a live session, or null. */
  private async session(request: Request): Promise<string | null> {
    const cookie = readCookie(request)
    if (cookie?.board !== this.board) return null
    const id = await sha256(cookie.token)
    const expires = await this.ctx.storage.get<number>(`session:${id}`)
    return expires && expires > Date.now() ? id : null
  }

  private save(next: TeacherState, classId: string, changes: ScoreChange[]): TeacherState {
    const entries: Record<string, unknown> = { meta: { version: next.version, settings: next.settings, order: next.classes.map(c => c.id) } }
    for (const room of next.classes) entries[`class:${room.id}`] = room
    const removed = this.state.classes.filter(c => !next.classes.some(n => n.id === c.id)).map(c => `class:${c.id}`)
    if (changes.length) this.prepareDaily()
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

  /** Kept for good, outside the live state, for statistics. */
  private prepareDaily(): void {
    this.ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS daily (
      day TEXT NOT NULL, class_id TEXT NOT NULL, student_id TEXT NOT NULL, gained INTEGER NOT NULL, lost INTEGER NOT NULL,
      PRIMARY KEY (class_id, student_id, day)) WITHOUT ROWID`)
  }

  /** Every student's points for every day. Deleted students stay in it, without a name. */
  private history() {
    this.prepareDaily()
    const names = new Map(this.state.classes.flatMap(c => c.students.map(s => [s.id, s.name] as const)))
    return this.ctx.storage.sql.exec<{ day: string; class_id: string; student_id: string; gained: number; lost: number }>(
      'SELECT * FROM daily WHERE gained <> 0 OR lost <> 0 ORDER BY day, class_id, student_id').toArray()
      .map(r => ({ day: r.day, classId: r.class_id, studentId: r.student_id, name: names.get(r.student_id) ?? null, gained: r.gained, lost: r.lost }))
  }

  private roomByCode(code: string): ClassRoom | undefined {
    const wanted = cleanCode(code)
    return this.state.classes.find(c => c.code === wanted)
  }

  private broadcast(before: TeacherState): void {
    for (const ws of this.ctx.getWebSockets()) this.sendTo(ws, before)
  }

  private sendTo(ws: WebSocket, before?: TeacherState): void {
    const client = ws.deserializeAttachment() as Client
    try {
      if (client.role === 'teacher') ws.send(JSON.stringify(this.view()))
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

/** Only picks the board; the board itself checks the code or the session. */
function boardFor(request: Request, url: URL): string {
  if (url.pathname === '/api/login') return MAIN
  if (url.pathname === '/api/display') return boardOfCode(request.headers.get('X-Class-Code') ?? '')
  if (url.pathname === '/api/ws' && url.searchParams.get('role') !== 'teacher') {
    const board = url.searchParams.get('board') ?? ''
    return BOARD_ID.test(board) ? board : MAIN
  }
  return readCookie(request)?.board ?? MAIN
}

export default {
  fetch(request, env) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
    return env.BOARD.getByName(boardFor(request, url)).fetch(request)
  },
} satisfies ExportedHandler<Env>
