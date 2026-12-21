import type { ComponentChildren, VNode } from 'preact'
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Command, TeacherState } from '../shared/types'
import type { Send } from './App'
import { verify } from './fingerprint'
import { cleanConfig, IdleLock, penaltyFor, raisesPoints, type GuardConfig } from './guard'
import { prepareSiren, startSiren } from './siren'

interface Attempt { command: Command; until: number }
interface IdleDetectorLike extends EventTarget {
  userState: 'active' | 'idle' | null
  screenState: 'locked' | 'unlocked' | null
  start(options: { threshold: number; signal: AbortSignal }): Promise<void>
}
interface IdleDetectorClass { new(): IdleDetectorLike; requestPermission(): Promise<PermissionState> }
export const idleDetector = () => (window as { IdleDetector?: IdleDetectorClass }).IdleDetector

const CONFIG = 'guardConfig'
const ATTEMPT = 'guardAttempt'
const load = (key: string): unknown => {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}

export interface Guard {
  config: GuardConfig
  /** Saves settings. Anything already protected needs a fingerprint first; false when it was refused. */
  configure(change: Partial<GuardConfig>): Promise<boolean>
  wholeComputer: boolean
  trackComputer(): Promise<void>
}

/** Wraps `send` so that adding points after an idle stretch needs the teacher's fingerprint. */
export function useGuard(state: TeacherState, send: Send): { guard: Guard; send: Send; screen: VNode | null } {
  const [config, setConfig] = useState(() => cleanConfig(load(CONFIG)))
  const [attempt, setAttempt] = useState(() => load(ATTEMPT) as Attempt | null)
  const [alarm, setAlarm] = useState(false)
  const [asking, setAsking] = useState(false)
  const [wholeComputer, setWholeComputer] = useState(false)
  const latest = useRef({ config, state, send })
  latest.current = { config, state, send }
  const lock = useMemo(() => new IdleLock(localStorage, () => latest.current.config.idleMinutes * 60_000), [])
  const answer = useRef<((result: TeacherState | false) => void) | undefined>(undefined)
  const prompt = useRef<AbortController | undefined>(undefined)
  const on = !!config.credential

  useEffect(() => {
    if (!on) return
    const seen = () => lock.activity()
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const
    for (const e of events) addEventListener(e, seen, { capture: true, passive: true })
    return () => { for (const e of events) removeEventListener(e, seen, { capture: true }) }
  }, [on, lock])

  // With the browser's permission, work in other programs counts as use too.
  const track = useCallback(async (signal: AbortSignal) => {
    const Detector = idleDetector()
    if (!Detector) return
    const permission = await navigator.permissions.query({ name: 'idle-detection' as PermissionName }).catch(() => null)
    if (permission?.state !== 'granted' || signal.aborted) return
    const detector = new Detector()
    detector.addEventListener('change', () => { if (detector.userState === 'idle' || detector.screenState === 'locked') lock.lock() })
    await detector.start({ threshold: latest.current.config.idleMinutes * 60_000, signal })
    if (lock.locked()) lock.lock() // settle any gap from before tracking began
    lock.wholeComputer = true
    setWholeComputer(true)
    const beat = setInterval(() => { if (detector.userState === 'active') lock.activity() }, 5000)
    signal.addEventListener('abort', () => { clearInterval(beat); lock.wholeComputer = false; setWholeComputer(false) })
  }, [lock])
  const [trackRound, setTrackRound] = useState(0)
  useEffect(() => {
    if (!on) return
    const stop = new AbortController()
    track(stop.signal).catch(() => undefined)
    return () => stop.abort()
  }, [on, config.idleMinutes, trackRound, track])

  const identify = useCallback(async (): Promise<boolean> => {
    prompt.current?.abort()
    const mine = prompt.current = new AbortController()
    setAsking(true)
    const ok = await verify(latest.current.config.credential, mine.signal)
    if (prompt.current !== mine) return false
    setAsking(false)
    return ok && !mine.signal.aborted
  }, [])

  /** Takes the open attempt, once, even if another tab or a reload is handling it too. */
  const take = () => {
    const open = load(ATTEMPT) as Attempt | null
    localStorage.removeItem(ATTEMPT)
    setAttempt(null)
    return open
  }
  const reply = (result: TeacherState | false) => { answer.current?.(result); answer.current = undefined }

  const approve = async () => {
    if (!await identify()) return
    const open = take()
    if (!open) return
    lock.unlock()
    reply(await latest.current.send(open.command))
  }

  const until = attempt?.until
  useEffect(() => {
    if (until === undefined) return
    const timer = setTimeout(async () => {
      prompt.current?.abort()
      const open = take()
      reply(false)
      if (!open) return
      lock.lock()
      setAlarm(true)
      const fine = penaltyFor(open.command, latest.current.config.penalty)
      // Offline: keep the attempt until the fine is saved, also across a reload.
      while (fine && !await latest.current.send(fine)) {
        localStorage.setItem(ATTEMPT, JSON.stringify(open))
        await new Promise(resolve => setTimeout(resolve, 5000))
      }
      localStorage.removeItem(ATTEMPT)
    }, Math.max(0, until - Date.now()))
    return () => clearTimeout(timer)
  }, [until, lock])

  const guarded: Send = command => {
    const { config: c, state: s, send: go } = latest.current
    if (!c.credential || !raisesPoints(command, s) || !lock.locked()) return go(command)
    // One attempt at a time: a second one must not replace the first and its deadline.
    if (localStorage.getItem(ATTEMPT)) return Promise.resolve(false)
    if (c.sound) prepareSiren()
    const open: Attempt = { command, until: Date.now() + c.waitSeconds * 1000 }
    localStorage.setItem(ATTEMPT, JSON.stringify(open))
    setAttempt(open)
    void approve()
    return new Promise(resolve => { answer.current = resolve })
  }

  const guard: Guard = {
    config, wholeComputer,
    configure: async change => {
      if (config.credential && !await identify()) return false
      const next = cleanConfig({ ...latest.current.config, ...change })
      localStorage.setItem(CONFIG, JSON.stringify(next))
      setConfig(next)
      lock.unlock()
      return true
    },
    trackComputer: async () => {
      if (await idleDetector()?.requestPermission() === 'granted') setTrackRound(n => n + 1)
    },
  }

  const stopAlarm = async () => { if (await identify()) { lock.unlock(); setAlarm(false) } }
  const name = attempt?.command.type === 'addPoints' && attempt.command.studentIds.length === 1
    ? state.classes.flatMap(c => c.students).find(s => s.id === (attempt.command as { studentIds: string[] }).studentIds[0])?.name
    : undefined
  const screen = attempt
    ? <Ask until={attempt.until} name={name} penalty={penaltyFor(attempt.command, config.penalty) ? config.penalty : 0} asking={asking} onRetry={approve} />
    : alarm ? <Alarm config={config} asking={asking} onStop={stopAlarm} onEnd={() => { prompt.current?.abort(); setAlarm(false) }} /> : null
  return { guard, send: guarded, screen }
}

/** A dialog that Escape cannot dismiss. */
function Blocking({ class: name, label, children }: { class: string; label: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.setAttribute('closedby', 'none'); ref.current?.showModal() }, [])
  return <dialog ref={ref} class={name} aria-label={label} onCancel={e => e.preventDefault()} onClose={() => { if (ref.current?.isConnected) ref.current.showModal() }}>{children}</dialog>
}

function Ask({ until, name, penalty, asking, onRetry }: { until: number; name: string | undefined; penalty: number; asking: boolean; onRetry: () => void }) {
  const [left, setLeft] = useState(() => until - Date.now())
  useEffect(() => {
    const t = setInterval(() => setLeft(until - Date.now()), 200)
    return () => clearInterval(t)
  }, [until])
  return <Blocking class="guard" label="נדרשת טביעת אצבע">
    <h2>נדרשת טביעת אצבע</h2>
    <p>המחשב לא היה בשימוש. כדי להוסיף נקודות{name && ` ל${name}`} המורה צריך להזדהות.</p>
    <p class="count" role="timer">{Math.max(0, Math.ceil(left / 1000))}</p>
    {penalty > 0 && <p>בלי זיהוי תופעל אזעקה ויירדו {penalty} נקודות.</p>}
    <button class="primary" disabled={asking} onClick={onRetry}>{asking ? 'ממתין לטביעת אצבע…' : 'ניסיון נוסף'}</button>
  </Blocking>
}

function Alarm({ config, asking, onStop, onEnd }: { config: GuardConfig; asking: boolean; onStop: () => void; onEnd: () => void }) {
  const end = useRef(onEnd)
  end.current = onEnd
  useEffect(() => {
    const stop = config.sound ? startSiren() : () => undefined
    const t = setTimeout(() => end.current(), config.alarmSeconds * 1000)
    return () => { clearTimeout(t); stop() }
  }, [config])
  return <Blocking class="alarm" label="אזעקה">
    <h1>ניסיון להוסיף נקודות בלי אישור!</h1>
    <button disabled={asking} onClick={onStop}>{asking ? 'ממתין לטביעת אצבע…' : 'עצירה בטביעת אצבע'}</button>
  </Blocking>
}
