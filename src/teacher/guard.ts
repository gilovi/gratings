import type { Command } from '../shared/types'

/** Kept in this browser: a fingerprint belongs to one computer. */
export interface GuardConfig {
  /** Id of the registered fingerprint; empty means the guard is off. */
  credential: string
  idleMinutes: number
  waitSeconds: number
  /** Whether a failed attempt takes points away, and whether it sets off the alarm. */
  fine: boolean
  alarm: boolean
  penalty: number
  alarmSeconds: number
  sound: boolean
}

export const DEFAULTS: GuardConfig = { credential: '', idleMinutes: 1, waitSeconds: 10, fine: true, alarm: true, penalty: 30, alarmSeconds: 20, sound: true }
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
    fine: c.fine !== false, alarm: c.alarm !== false, sound: c.sound !== false,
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

/** The fine for a failed attempt, only when it is clear who the points were for. */
export function penaltyFor(command: Command | null, { fine, penalty }: Pick<GuardConfig, 'fine' | 'penalty'>): Command | null {
  if (!fine || penalty <= 0 || command?.type !== 'addPoints' || command.delta <= 0 || command.studentIds.length !== 1) return null
  return { ...command, delta: -penalty }
}

/** When an attempt runs out, or null when running out would change nothing: then there is no countdown. */
export function deadlineFor(command: Command | null, config: GuardConfig, now: number): number | null {
  return config.alarm || penaltyFor(command, config) ? now + config.waitSeconds * 1000 : null
}
