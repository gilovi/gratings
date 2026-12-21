import type { Command, TeacherState } from '../shared/types'

/** Kept in this browser: a fingerprint belongs to one computer. */
export interface GuardConfig {
  /** Id of the registered fingerprint; empty means the guard is off. */
  credential: string
  idleMinutes: number
  waitSeconds: number
  penalty: number
  alarmSeconds: number
  sound: boolean
}

export const DEFAULTS: GuardConfig = { credential: '', idleMinutes: 2, waitSeconds: 15, penalty: 30, alarmSeconds: 20, sound: true }
export const LIMITS = { idleMinutes: [1, 60], waitSeconds: [5, 120], penalty: [0, 500], alarmSeconds: [3, 120] } as const

export function cleanConfig(input: unknown): GuardConfig {
  const c = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
  const number = (key: keyof typeof LIMITS) => {
    const v = c[key], [min, max] = LIMITS[key]
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : DEFAULTS[key]
  }
  return {
    credential: typeof c.credential === 'string' ? c.credential : '',
    idleMinutes: number('idleMinutes'), waitSeconds: number('waitSeconds'), penalty: number('penalty'), alarmSeconds: number('alarmSeconds'),
    sound: c.sound !== false,
  }
}

/**
 * Locks after a stretch without use and stays locked until a fingerprint opens it, so touching
 * the mouse first does not help. Lives in storage, so neither does reloading the page.
 */
export class IdleLock {
  /** Set while the browser reports use of the whole computer; quiet in this page then means nothing. */
  wholeComputer = false

  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'>, private limit: () => number, private now: () => number = Date.now) {}

  private idle(): boolean {
    return this.now() - Number(this.storage.getItem('guardSeen') ?? 0) > this.limit()
  }

  activity(): void {
    if (!this.wholeComputer && this.idle()) this.lock()
    this.storage.setItem('guardSeen', String(this.now()))
  }

  locked(): boolean {
    return this.storage.getItem('guardLocked') !== 'no' || (!this.wholeComputer && this.idle())
  }

  lock(): void { this.storage.setItem('guardLocked', 'yes') }

  unlock(): void {
    this.storage.setItem('guardSeen', String(this.now()))
    this.storage.setItem('guardLocked', 'no')
  }
}

/** True for anything that would leave some student with more points than now. */
export function raisesPoints(command: Command, state: TeacherState): boolean {
  if (command.type === 'addPoints') return command.delta > 0
  if (command.type !== 'undo' && command.type !== 'reset') return false
  const room = state.classes.find(c => c.id === command.classId)
  if (command.type === 'reset') return !!room?.students.some(s => s.points < 0)
  return Object.values(room?.undo.at(-1)?.deltas ?? {}).some(d => d < 0)
}

/** The fine for a failed attempt, only when it is clear who the points were for. */
export function penaltyFor(command: Command, penalty: number): Command | null {
  return command.type === 'addPoints' && command.delta > 0 && command.studentIds.length === 1 && penalty > 0 ? { ...command, delta: -penalty } : null
}
