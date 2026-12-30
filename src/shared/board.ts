import { displayRows, ranked } from './ranking'
import { todayInIsrael } from './reminder'
import { byDate, MAX_WEEKS, withSchedule } from './schedule'
import { VIEWS, type Campaign, type ClassRoom, type Command, type DateRange, type DayScore, type DisplayState, type ScoreChange, type TeacherState, type UndoEntry, type View } from './types'

/** A command the teacher can fix; the message is shown as is. */
export class CommandError extends Error {}

export interface Env { newId(): string; newCode(): string; now(): string }

/** Enough for a busy day, so that any change made today can be taken back. */
const MAX_UNDO = 200
const MAX_NAME = 40
const MAX_STUDENTS = 60
const MAX_POINTS = 1000

export const emptyState = (): TeacherState => ({ version: 0, settings: withSchedule({ step: 5, vacations: [] }), classes: [] })

/** `before` is the class as it was before the last command, so the projector knows who to animate. */
export function toDisplay(state: TeacherState, room: ClassRoom, before?: ClassRoom): DisplayState {
  const rows = displayRows(room.students, room.view, room.base)
  const deltas: Record<string, number> = {}
  if (before) {
    const visible = new Set([...displayRows(before.students, before.view, before.base), ...rows].map(r => r.id))
    for (const s of room.students) {
      const old = before.students.find(o => o.id === s.id)
      if (old && visible.has(s.id) && old.points !== s.points) deltas[s.id] = s.points - old.points
    }
  }
  return { version: state.version, className: room.name, view: room.view, rows, resets: room.archives.length, deltas }
}

/** Classes saved before baselines existed: work the baseline out from the action history. */
export function addBaseline(room: ClassRoom): ClassRoom {
  if (typeof (room as Partial<ClassRoom>).base === 'number') return room
  let total = 0
  const undo = room.undo.map(entry => {
    const given = Object.values(entry.deltas)
    const everyone = room.students.length > 1 && room.students.every(s => s.id in entry.deltas) && given.every(d => d === given[0])
    const base = entry.archiveId ? -total : everyone ? given[0]! : 0
    total += base
    return { ...entry, base }
  })
  return { ...room, undo, base: total }
}

/** What a student gained and lost on the given day. */
export function todayOf(room: ClassRoom, studentId: string, day: string): DayScore {
  return (room.today?.date === day && room.today.scores[studentId]) || { gained: 0, lost: 0 }
}

/** The student's changes from the given day that can still be taken back, newest first. A reset closes everything before it. */
export function changesToday(room: ClassRoom, studentId: string, day: string): { id: string; delta: number }[] {
  const sinceReset = room.undo.slice(room.undo.findLastIndex(entry => entry.archiveId) + 1)
  return sinceReset.flatMap(({ id, day: given, deltas }) => {
    const delta = deltas[studentId]
    return id && given === day && delta ? [{ id, delta }] : []
  }).reverse()
}

function pointsLabel(delta: number, names: string[]): string {
  const amount = delta > 0 ? `+${delta}` : `−${-delta}`
  return `\u2066${amount}\u2069 ל-${names.length === 1 ? names[0] : `${names.length} תלמידים`}`
}

const takenBack = (day: string, studentId: string, delta: number): ScoreChange =>
  ({ day, studentId, gained: Math.min(0, -delta), lost: Math.min(0, delta) })

/** What a command, about to be applied, does to the daily records. */
export function scoreChanges(state: TeacherState, command: Command, env: Env): ScoreChange[] {
  if (command.type === 'addPoints') {
    const day = todayInIsrael(new Date(env.now()))
    return [...new Set(command.studentIds)].map(studentId =>
      ({ day, studentId, gained: Math.max(0, command.delta), lost: Math.max(0, -command.delta) }))
  }
  if (command.type === 'takeBack') {
    const room = state.classes.find(c => c.id === command.classId)
    const day = todayInIsrael(new Date(env.now()))
    return room ? changesToday(room, command.studentId, day).filter(c => command.actionIds.includes(c.id))
      .map(c => takenBack(day, command.studentId, c.delta)) : []
  }
  const last = command.type === 'undo' ? state.classes.find(c => c.id === command.classId)?.undo.at(-1) : undefined
  const day = last?.day
  if (!last || !day) return []
  return Object.entries(last.deltas).filter(([, delta]) => delta).map(([studentId, delta]) => takenBack(day, studentId, delta))
}

/** Returns the next state; the given one is left untouched. */
export function apply(state: TeacherState, command: Command, env: Env): TeacherState {
  const next = structuredClone(state)
  next.version++
  if (command.type === 'setStep') { next.settings.step = command.step; return next }
  if (command.type === 'setVacations') { next.settings.vacations = command.vacations; return next }
  if (command.type === 'setCampaign') { next.settings.campaign = command.campaign; return next }
  if (command.type === 'addClass') {
    next.classes.push({ id: env.newId(), name: command.name, code: env.newCode(), view: 'both', base: 0, students: [], undo: [], archives: [] })
    return next
  }

  const room = next.classes.find(c => c.id === command.classId)
  if (!room) throw new CommandError('הכיתה לא נמצאה')
  const student = (id: string) => {
    const found = room.students.find(s => s.id === id)
    if (!found) throw new CommandError('התלמיד לא נמצא')
    return found
  }
  const remember = (entry: UndoEntry) => { room.undo = [...room.undo, entry].slice(-MAX_UNDO) }

  const countToday = () => {
    for (const change of scoreChanges(state, command, env)) {
      if (change.day !== room.today?.date) continue
      const score = room.today.scores[change.studentId] ??= { gained: 0, lost: 0 }
      score.gained += change.gained
      score.lost += change.lost
    }
  }

  switch (command.type) {
    case 'renameClass': room.name = command.name; break
    case 'deleteClass': next.classes = next.classes.filter(c => c !== room); break
    case 'newCode': room.code = env.newCode(); break
    case 'setView': room.view = command.view; break
    case 'addStudents':
      if (room.students.length + command.names.length > MAX_STUDENTS) throw new CommandError(`אפשר עד ${MAX_STUDENTS} תלמידים בכיתה`)
      for (const name of command.names) room.students.push({ id: env.newId(), name, points: room.base })
      break
    case 'renameStudent': student(command.studentId).name = command.name; break
    case 'deleteStudent': {
      const gone = student(command.studentId)
      room.students = room.students.filter(s => s !== gone)
      break
    }
    case 'addPoints': {
      const chosen = [...new Set(command.studentIds)].map(student)
      for (const s of chosen) s.points += command.delta
      const base = chosen.length > 1 && chosen.length === room.students.length ? command.delta : 0
      room.base += base
      const day = todayInIsrael(new Date(env.now()))
      if (room.today?.date !== day) room.today = { date: day, scores: {} }
      countToday()
      remember({ id: env.newId(), label: pointsLabel(command.delta, chosen.map(s => s.name)), deltas: Object.fromEntries(chosen.map(s => [s.id, command.delta])), base, day })
      break
    }
    case 'takeBack': {
      const from = student(command.studentId)
      const open = changesToday(room, from.id, todayInIsrael(new Date(env.now())))
      for (const id of new Set(command.actionIds)) {
        const change = open.find(c => c.id === id)
        if (!change) throw new CommandError('השינוי כבר בוטל, או שאינו מהיום')
        const entry = room.undo.find(e => e.id === id)!
        from.points -= change.delta
        // Zero and not deleted: a student missing from the action would follow the baseline when it is undone.
        entry.deltas[from.id] = 0
        const left = Object.keys(entry.deltas).filter(s => entry.deltas[s])
        if (left.length) entry.label = pointsLabel(change.delta, left.map(s => room.students.find(o => o.id === s)?.name ?? 'תלמיד שנמחק'))
        else if (!entry.base) room.undo = room.undo.filter(e => e !== entry)
      }
      countToday()
      break
    }
    case 'reset': {
      const archiveId = env.newId()
      room.archives.unshift({ id: archiveId, at: env.now(), rows: ranked(room.students).map(({ name, points }) => ({ name, points })) })
      remember({ label: 'איפוס הכיתה', archiveId, deltas: Object.fromEntries(room.students.map(s => [s.id, -s.points])), base: -room.base })
      room.base = 0
      for (const s of room.students) s.points = 0
      break
    }
    case 'undo': {
      const last = room.undo.pop()
      if (!last) throw new CommandError('אין פעולה לביטול')
      const base = last.base ?? 0
      // Students who joined since then started from the baseline, so they follow it back.
      for (const s of room.students) s.points -= last.deltas[s.id] ?? base
      room.base -= base
      countToday()
      if (last.archiveId) room.archives = room.archives.filter(a => a.id !== last.archiveId)
      break
    }
  }
  return next
}

const bad = (): never => { throw new CommandError('בקשה לא תקינה') }
const text = (v: unknown): string => (typeof v === 'string' && v.length <= 100 ? v : bad())

export function cleanName(v: unknown): string {
  const name = text(v).trim()
  if (!name) throw new CommandError('צריך לכתוב שם')
  if (name.length > MAX_NAME) throw new CommandError(`השם ארוך מדי (עד ${MAX_NAME} תווים)`)
  return name
}

function integer(v: unknown, min: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > MAX_POINTS) throw new CommandError('מספר הנקודות לא תקין')
  return v
}

function list(v: unknown, max: number): unknown[] {
  return Array.isArray(v) && v.length <= max ? v : bad()
}

const isDate = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d))

function range(v: unknown): DateRange {
  const { from, to, name } = (v ?? {}) as Record<string, unknown>
  if (!isDate(from) || !isDate(to) || from > to) throw new CommandError('תאריכי החופשה לא תקינים')
  return { from, to, ...(name !== undefined && text(name).trim() && { name: cleanName(name) }) }
}

function campaign(v: unknown): Campaign {
  const { from, to, periods } = (v ?? {}) as Record<string, unknown>
  if ((from !== null && !isDate(from)) || (to !== null && !isDate(to)) || (from && to && from > to)) throw new CommandError('תאריכי המבצע לא תקינים')
  const { kind, weeks } = (periods ?? {}) as Record<string, unknown>
  if (kind === 'hebrewMonth' || kind === 'month' || kind === 'none') return { from, to, periods: { kind } }
  if (kind !== 'weeks') return bad()
  if (typeof weeks !== 'number' || !Number.isInteger(weeks) || weeks < 1 || weeks > MAX_WEEKS) throw new CommandError(`אורך תקופה: 1 עד ${MAX_WEEKS} שבועות`)
  if (!from) throw new CommandError('כדי לספור שבועות צריך תאריך התחלה')
  return { from, to, periods: { kind, weeks } }
}

/** Validates untrusted JSON. */
export function parseCommand(input: unknown): Command {
  if (typeof input !== 'object' || input === null) return bad()
  const c = input as Record<string, unknown>
  switch (c.type) {
    case 'addClass': return { type: c.type, name: cleanName(c.name) }
    case 'renameClass': return { type: c.type, classId: text(c.classId), name: cleanName(c.name) }
    case 'deleteClass': case 'newCode': case 'reset': case 'undo': return { type: c.type, classId: text(c.classId) }
    case 'setView': return VIEWS.includes(c.view as View) ? { type: c.type, classId: text(c.classId), view: c.view as View } : bad()
    case 'addStudents': {
      const names = list(c.names, 200).filter(n => typeof n !== 'string' || n.trim()).map(cleanName)
      if (!names.length) throw new CommandError('צריך לכתוב לפחות שם אחד')
      return { type: c.type, classId: text(c.classId), names }
    }
    case 'renameStudent': return { type: c.type, classId: text(c.classId), studentId: text(c.studentId), name: cleanName(c.name) }
    case 'deleteStudent': return { type: c.type, classId: text(c.classId), studentId: text(c.studentId) }
    case 'addPoints': {
      const studentIds = list(c.studentIds, MAX_STUDENTS).map(text)
      const delta = integer(c.delta, -MAX_POINTS)
      return studentIds.length && delta !== 0 ? { type: c.type, classId: text(c.classId), studentIds, delta } : bad()
    }
    case 'takeBack': {
      const actionIds = list(c.actionIds, MAX_UNDO).map(text)
      return actionIds.length ? { type: c.type, classId: text(c.classId), studentId: text(c.studentId), actionIds } : bad()
    }
    case 'setStep': return { type: c.type, step: integer(c.step, 1) }
    case 'setVacations': return { type: c.type, vacations: list(c.vacations, 50).map(range).sort(byDate) }
    case 'setCampaign': return { type: c.type, campaign: campaign(c.campaign) }
    default: return bad()
  }
}
