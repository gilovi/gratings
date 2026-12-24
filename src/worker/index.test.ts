import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestHarness } from 'wrangler'
import type { Command, DisplayState, Teacher, TeacherView } from '../shared/types'

const MAIN_CODE = 'main-teacher-code'
const server = createTestHarness({
  // Away from the project's .dev.vars, which would override the code above.
  root: import.meta.dirname,
  workers: [{ config: {
    name: 'test', main: 'index.ts', compatibility_date: '2026-12-01', vars: { TEACHER_CODE: MAIN_CODE },
    durable_objects: { bindings: [{ name: 'BOARD', class_name: 'Board' }] },
    migrations: [{ tag: 'v1', new_sqlite_classes: ['Board'] }],
  } }],
})
let origin: URL
beforeAll(async () => { origin = (await server.listen()).url }, 60_000)
afterAll(() => server.close())

interface Reply<T> { status: number; body: T; cookie: string }
async function call<T = { error?: string }>(path: string, options: { cookie?: string; body?: unknown; code?: string } = {}): Promise<Reply<T>> {
  const res = await server.fetch(path, {
    method: options.body === undefined ? 'GET' : 'POST',
    headers: { ...(options.cookie && { Cookie: options.cookie }), ...(options.code && { 'X-Class-Code': options.code }) },
    ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
  })
  return { status: res.status, body: await res.json() as T, cookie: (res.headers.get('Set-Cookie') ?? '').split(';')[0]! }
}
const login = (code: string) => call<TeacherView>('/api/login', { body: { code } })
const command = (cookie: string, body: Command) => call<TeacherView>('/api/command', { cookie, body })
const show = (code: string) => call<DisplayState>('/api/display', { code })

const add = async (cookie: string, name: string) => (await call<{ code: string; teachers: Teacher[] }>('/api/teachers', { cookie, body: { name } })).body

// Much faster than restarting the server for every test.
beforeEach(async () => {
  const { cookie, body } = await login(MAIN_CODE)
  for (const c of body.classes) await command(cookie, { type: 'deleteClass', classId: c.id })
  const { teachers } = (await call<{ teachers: Teacher[] }>('/api/teachers', { cookie })).body
  for (const t of teachers) await call('/api/teachers/delete', { cookie, body: { id: t.id } })
})

/** The main teacher and one more, each with a class. */
async function two() {
  const main = (await login(MAIN_CODE)).cookie
  const { code, teachers } = await add(main, 'רות')
  const ruth = (await login(code)).cookie
  const mainClass = (await command(main, { type: 'addClass', name: 'ז1' })).body.classes[0]!
  const ruthClass = (await command(ruth, { type: 'addClass', name: 'ח2' })).body.classes[0]!
  return { main, ruth, code, id: teachers[0]!.id, mainClass, ruthClass }
}

describe('separate teachers', () => {
  it('keeps the classes and settings of each teacher apart', async () => {
    const t = await two()
    await command(t.ruth, { type: 'setStep', step: 7 })
    const main = (await call<TeacherView>('/api/teacher', { cookie: t.main })).body
    const ruth = (await call<TeacherView>('/api/teacher', { cookie: t.ruth })).body
    expect(main.classes.map(c => c.name)).toEqual(['ז1'])
    expect(main.settings.step).toBe(5)
    expect(ruth.classes.map(c => c.name)).toEqual(['ח2'])
    expect(ruth.settings.step).toBe(7)
    expect(main.board).toBe('main')
    expect(ruth.board).toBe(t.id)
  })

  it('refuses a change to a class of another teacher', async () => {
    const t = await two()
    expect((await command(t.ruth, { type: 'deleteClass', classId: t.mainClass.id })).status).toBe(400)
    expect((await command(t.main, { type: 'deleteClass', classId: t.ruthClass.id })).status).toBe(400)
  })

  it('does not accept a session on another board', async () => {
    const t = await two()
    const moved = t.main.replace('session=', `session=${t.id}.`)
    expect((await call('/api/teacher', { cookie: moved })).status).toBe(401)
    expect((await call('/api/teacher', { cookie: t.ruth.replace(`${t.id}.`, '') })).status).toBe(401)
  })

  it('keeps the daily history apart', async () => {
    const t = await two()
    const room = (await command(t.ruth, { type: 'addStudents', classId: t.ruthClass.id, names: ['דנה'] })).body.classes[0]!
    await command(t.ruth, { type: 'addPoints', classId: room.id, studentIds: [room.students[0]!.id], delta: 5 })
    expect((await call('/api/history', { cookie: t.ruth })).body).toMatchObject([{ name: 'דנה', gained: 5 }])
    expect((await call('/api/history', { cookie: t.main })).body).toEqual([])
  })
})

describe('projector', () => {
  it('shows the class of the teacher the code belongs to', async () => {
    const t = await two()
    expect(t.mainClass.code).toMatch(/^[A-Z2-9]{8}$/)
    expect(t.ruthClass.code).toMatch(/^[A-Z2-9]{10}$/)
    expect((await show(t.mainClass.code)).body.className).toBe('ז1')
    expect((await show(` ${t.ruthClass.code.toLowerCase()} `)).body.className).toBe('ח2')
    const wrong = `${t.ruthClass.code.slice(0, 2)}${t.mainClass.code}`
    expect((await show(wrong)).status).toBe(401)
    expect((await show('nonsense')).status).toBe(401)
  })

  it('keeps showing the class after its code is replaced', async () => {
    const t = await two()
    const next = (await command(t.ruth, { type: 'newCode', classId: t.ruthClass.id })).body.classes[0]!.code
    expect((await show(next)).body.className).toBe('ח2')
    expect((await show(t.ruthClass.code)).status).toBe(401)
  })

  it('connects a live screen to the right board', async () => {
    const t = await two()
    const first = (query: string, code: string) => new Promise<unknown>((resolve, reject) => {
      const ws = new WebSocket(`${origin.href.replace('http', 'ws')}api/ws?role=display${query}`)
      ws.onopen = () => ws.send(code)
      ws.onmessage = e => { resolve((JSON.parse(String(e.data)) as DisplayState).className); ws.close() }
      ws.onclose = e => resolve(e.code)
      ws.onerror = () => reject(new Error('socket failed'))
    })
    expect(await first(`&board=${t.id}`, t.ruthClass.code)).toBe('ח2')
    // Screens opened before there were several teachers do not name a board.
    expect(await first('', t.mainClass.code)).toBe('ז1')
    expect(await first('', t.ruthClass.code)).toBe(4001)
  })
})

describe('managing teachers', () => {
  it('is only for the main teacher', async () => {
    const t = await two()
    for (const [path, body] of [['/api/teachers', undefined], ['/api/teachers', { name: 'x' }], ['/api/teachers/code', { id: t.id }], ['/api/teachers/delete', { id: t.id }]] as const) {
      expect((await call(path, { cookie: t.ruth, body })).status).toBe(403)
      expect((await call(path, { body })).status).toBe(401)
    }
  })

  it('lists names without codes', async () => {
    const t = await two()
    expect((await call('/api/teachers', { cookie: t.main })).body).toEqual({ teachers: [{ id: t.id, name: 'רות' }] })
  })

  it('refuses an empty name and an unknown teacher', async () => {
    const main = (await login(MAIN_CODE)).cookie
    expect((await call('/api/teachers', { cookie: main, body: { name: ' ' } })).status).toBe(400)
    expect((await call('/api/teachers/code', { cookie: main, body: { id: 'ZZ' } })).status).toBe(400)
    expect((await call('/api/teachers/delete', { cookie: main, body: { id: 'main' } })).status).toBe(400)
  })

  it('replaces a code: the old one and open sessions stop, the classes and screens stay', async () => {
    const t = await two()
    const { code } = (await call<{ code: string }>('/api/teachers/code', { cookie: t.main, body: { id: t.id } })).body
    expect((await login(t.code)).status).toBe(401)
    expect((await call('/api/teacher', { cookie: t.ruth })).status).toBe(401)
    expect((await show(t.ruthClass.code)).status).toBe(200)
    expect((await login(code.toLowerCase())).body.classes.map(c => c.name)).toEqual(['ח2'])
    expect((await call('/api/teacher', { cookie: t.main })).status).toBe(200)
  })

  it('deletes a teacher with everything on the board, and nobody else', async () => {
    const t = await two()
    expect((await call('/api/teachers/delete', { cookie: t.main, body: { id: t.id } })).body).toEqual({ teachers: [] })
    expect((await login(t.code)).status).toBe(401)
    expect((await call('/api/teacher', { cookie: t.ruth })).status).toBe(401)
    expect((await show(t.ruthClass.code)).status).toBe(401)
    expect((await show(t.mainClass.code)).status).toBe(200)
  })
})

describe('storage', () => {
  // The emulator adds a table of its own.
  const tables = async (name: string) => {
    const storage = await server.getWorker().getDurableObjectStorage('Board', { name })
    return (await storage.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '%miniflare%'")).length
  }
  it('writes nothing for a made-up board', async () => {
    await call('/api/teacher', { cookie: 'session=QQ.abc' })
    await show('QQABCDEFGH')
    expect(await tables('QQ')).toBe(0)
    expect(await tables('main')).toBeGreaterThan(0)
  })
})
