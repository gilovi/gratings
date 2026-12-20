import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { connectLive, wsUrl } from '../shared/live'
import { reminderFor, todayInIsrael } from '../shared/reminder'
import { ranked } from '../shared/ranking'
import type { ClassRoom, Command, Student, TeacherState, View } from '../shared/types'
import { Manage } from './Manage'

export type Send = (command: Command) => Promise<boolean>

const VIEW_LABELS: [View, string][] = [['both', '5 ראשונים ואחרונים'], ['all', 'כולם'], ['top', '5 ראשונים'], ['bottom', '5 אחרונים']]
const signed = (n: number) => (n < 0 ? `−${-n}` : `${n}`)

const post = (path: string, body: unknown = {}) =>
  fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export function App() {
  const [auth, setAuth] = useState<'checking' | 'in' | 'out'>('checking')
  const [state, setState] = useState<TeacherState | null>(null)
  const [online, setOnline] = useState(true)
  const [error, setError] = useState('')

  const accept = useCallback((next: TeacherState) => setState(old => (old && old.version > next.version ? old : next)), [])

  const check = useCallback(async () => {
    try {
      const res = await fetch('/api/teacher')
      if (res.ok) { accept(await res.json() as TeacherState); setAuth('in') } else setAuth('out')
    } catch {
      setOnline(false)
      setTimeout(check, 3000)
    }
  }, [accept])
  useEffect(() => { void check() }, [check])

  useEffect(() => {
    if (auth !== 'in') return
    return connectLive<TeacherState>({
      wsUrl: wsUrl('teacher'), poll: () => fetch('/api/teacher'),
      onState: accept, onStatus: setOnline, onDenied: () => { setState(null); setAuth('out') },
    })
  }, [auth, accept])

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(''), 5000)
    return () => clearTimeout(t)
  }, [error])

  const send: Send = async command => {
    try {
      const res = await post('/api/command', command)
      const body = await res.json() as TeacherState & { error?: string }
      if (res.ok) { accept(body); setOnline(true); setError(''); return true }
      if (res.status === 401) { setState(null); setAuth('out') }
      setError(body.error ?? 'הפעולה לא נשמרה')
    } catch {
      setOnline(false)
      setError('אין חיבור. הפעולה לא נשמרה, נסה שוב.')
    }
    return false
  }

  if (auth === 'out') return <Login onIn={s => { setState(s); setAuth('in') }} />
  if (!state) return <p class="center muted">{online ? 'טוען…' : 'אין חיבור לאינטרנט. מנסה שוב…'}</p>
  return <>
    <Board state={state} send={send} online={online} onLogout={async () => { await post('/api/logout').catch(() => null); setState(null); setAuth('out') }} />
    {error && <Toast key={error} text={error} />}
  </>
}

/** A popover, so it also shows above the open management dialog. */
function Toast({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => ref.current?.showPopover(), [])
  return <div ref={ref} popover="manual" class="toast" role="alert">{text}</div>
}

function Login({ onIn }: { onIn: (s: TeacherState) => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const submit = async (e: Event) => {
    e.preventDefault()
    try {
      const res = await post('/api/login', { code })
      const body = await res.json() as TeacherState & { error?: string }
      if (res.ok) onIn(body)
      else setError(body.error ?? 'הכניסה נכשלה')
    } catch { setError('אין חיבור לאינטרנט') }
  }
  return <form class="login" onSubmit={submit}>
    <h1>לוח מובילים</h1>
    <label>קוד מורה
      <input type="password" autocomplete="current-password" autofocus value={code} onInput={e => setCode(e.currentTarget.value)} />
    </label>
    {error && <p class="error" role="alert">{error}</p>}
    <button class="primary" disabled={!code}>כניסה</button>
    <a href="/display">זה מחשב הכיתה? למסך התצוגה</a>
  </form>
}

function AddClass({ send, onAdded }: { send: Send; onAdded?: () => void }) {
  const [name, setName] = useState('')
  return <form class="inline" onSubmit={async e => { e.preventDefault(); if (await send({ type: 'addClass', name })) { setName(''); onAdded?.() } }}>
    <input placeholder="שם הכיתה, למשל ז׳2" aria-label="שם כיתה חדשה" value={name} onInput={e => setName(e.currentTarget.value)} />
    <button class="primary" disabled={!name.trim()}>הוספת כיתה</button>
  </form>
}

function Board({ state, send, online, onLogout }: { state: TeacherState; send: Send; online: boolean; onLogout: () => void }) {
  const [classId, setClassId] = useState(() => localStorage.getItem('classId') ?? '')
  const [adding, setAdding] = useState(false)
  const [managing, setManaging] = useState(false)
  const [today, setToday] = useState(todayInIsrael)
  useEffect(() => {
    const t = setInterval(() => setToday(todayInIsrael()), 60_000)
    return () => clearInterval(t)
  }, [])

  // A new class becomes the open one.
  const count = useRef(state.classes.length)
  useEffect(() => {
    if (adding && state.classes.length > count.current) { setClassId(state.classes.at(-1)!.id); setAdding(false) }
    count.current = state.classes.length
  }, [state.classes, adding])
  useEffect(() => { if (classId) localStorage.setItem('classId', classId) }, [classId])

  const room = state.classes.find(c => c.id === classId) ?? state.classes[0]
  const reminder = reminderFor(today, state.settings.vacations)

  return <>
    <header>
      <nav aria-label="כיתות">
        {state.classes.map(c => <button key={c.id} class="tab" aria-current={c === room ? 'page' : undefined} onClick={() => setClassId(c.id)}>{c.name}</button>)}
        {room && <button class="tab add" aria-label="כיתה חדשה" title="כיתה חדשה" onClick={() => setAdding(!adding)}>+</button>}
      </nav>
      <span class={online ? 'status' : 'status off'} role="status">{online ? 'מחובר' : 'מתחבר מחדש…'}</span>
      {room && <button onClick={() => setManaging(true)}>ניהול</button>}
      <button class="quiet" onClick={onLogout}>יציאה</button>
    </header>
    {reminder && <div class="reminder" role="status">
      <strong>{reminder.kind === 'tomorrow' ? 'ביום הלימודים הבא: תגמול ואיפוס לכבוד ראש חודש' : 'היום יום התגמול של ראש חודש'}</strong>
      <span>{reminder.kind === 'tomorrow'
        ? `${new Date(`${reminder.rewardDate}T12:00:00Z`).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' })}. כדאי להכין תגמול למובילים.`
        : 'אחרי חלוקת התגמולים אפשר לאפס את הנקודות מתוך ״ניהול״.'}</span>
    </div>}
    {(adding || !room) && <section class="empty">
      {!room && <><h1>נתחיל מכיתה ראשונה</h1><p>אחרי שתוסיף כיתה תוכל להדביק את רשימת התלמידים.</p></>}
      <AddClass send={send} />
    </section>}
    {room && <Room key={room.id} room={room} step={state.settings.step} send={send} onManage={() => setManaging(true)} />}
    {room && managing && <Manage room={room} vacations={state.settings.vacations} send={send} onClose={() => setManaging(false)} />}
  </>
}

function Room({ room, step, send, onManage }: { room: ClassRoom; step: number; send: Send; onManage: () => void }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [byRank, setByRank] = useState(false)
  const order = ranked(room.students)
  const students = byRank ? order : [...order].sort((a, b) => a.name.localeCompare(b.name, 'he'))
  const chosen = students.filter(s => picked.has(s.id)).map(s => s.id)
  const last = room.undo.at(-1)

  const score = (studentIds: string[], delta: number) => send({ type: 'addPoints', classId: room.id, studentIds, delta })
  const toggle = (id: string) => setPicked(old => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next })
  const scorePicked = async (delta: number) => { if (await score(chosen, delta)) setPicked(new Set()) }

  if (!room.students.length) return <section class="empty">
    <h1>אין עדיין תלמידים ב{room.name}</h1>
    <button class="primary" onClick={onManage}>הוספת תלמידים</button>
  </section>

  return <main>
    <div class="tools">
      <Step step={step} send={send} />
      <label>על המקרן
        <select value={room.view} onChange={e => send({ type: 'setView', classId: room.id, view: e.currentTarget.value as View })}>
          {VIEW_LABELS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </label>
      <label>סדר אצלי
        <select value={byRank ? 'rank' : 'name'} onChange={e => setByRank(e.currentTarget.value === 'rank')}>
          <option value="name">לפי א״ב</option><option value="rank">לפי ניקוד</option>
        </select>
      </label>
      <button class="undo" disabled={!last} onClick={() => send({ type: 'undo', classId: room.id })}>{last ? `ביטול: ${last.label}` : 'אין מה לבטל'}</button>
    </div>
    <ul class="students">
      {students.map(s => <StudentCard key={s.id} s={s} step={step} picked={picked.has(s.id)} onPick={() => toggle(s.id)} onScore={d => score([s.id], d)} />)}
    </ul>
    <div class={chosen.length ? 'group active' : 'group'}>
      <button onClick={() => setPicked(chosen.length === students.length ? new Set() : new Set(students.map(s => s.id)))}>
        {chosen.length === students.length ? 'ניקוי הסימון' : 'סימון כל הכיתה'}
      </button>
      <span>{chosen.length ? `${chosen.length} מסומנים` : 'לחיצה על שם מסמנת תלמיד לניקוד קבוצתי'}</span>
      {chosen.length > 0 && <>
        <button class="minus" onClick={() => scorePicked(-step)} dir="ltr">−{step}</button>
        <button class="plus" onClick={() => scorePicked(step)} dir="ltr">+{step}</button>
      </>}
    </div>
  </main>
}

function Step({ step, send }: { step: number; send: Send }) {
  const [text, setText] = useState(String(step))
  const editing = useRef(false)
  useEffect(() => { if (!editing.current) setText(String(step)) }, [step])
  // Saved while typing, so a click on a student right after always uses the new amount.
  const type = (value: string) => {
    editing.current = true
    setText(value)
    const n = Number(value)
    if (Number.isInteger(n) && n >= 1 && n <= 1000 && n !== step) void send({ type: 'setStep', step: n })
  }
  return <label>נקודות בלחיצה
    <input class="step" type="number" min="1" max="1000" value={text} onInput={e => type(e.currentTarget.value)}
      onBlur={() => { editing.current = false; setText(String(step)) }} />
  </label>
}

function StudentCard({ s, step, picked, onPick, onScore }: { s: Student; step: number; picked: boolean; onPick: () => void; onScore: (d: number) => void }) {
  return <li class={picked ? 'picked' : ''}>
    <button class="name" aria-pressed={picked} onClick={onPick}><span>{s.name}</span><b dir="ltr" class={s.points < 0 ? 'neg' : ''}>{signed(s.points)}</b></button>
    <button class="minus" aria-label={`הורדת ${step} נקודות: ${s.name}`} onClick={() => onScore(-step)} dir="ltr">−{step}</button>
    <button class="plus" aria-label={`הוספת ${step} נקודות: ${s.name}`} onClick={() => onScore(step)} dir="ltr">+{step}</button>
  </li>
}
