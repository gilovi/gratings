import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { changesToday, todayOf } from '../shared/board'
import { MAIN } from '../shared/boards'
import { connectLive, wsUrl } from '../shared/live'
import { reminderFor, todayInIsrael } from '../shared/reminder'
import { ranked } from '../shared/ranking'
import type { ClassRoom, Command, DayScore, Student, TeacherView, View } from '../shared/types'
import { EditStudent } from './EditStudent'
import { fullNameOf, matches, useFullNames, type FullNameStore } from './fullNames'
import { Manage } from './Manage'
import { clear, NONE, toggle } from './marks'
import { post } from './post'
import { Projector } from './Projector'
import { Teachers } from './Teachers'
import { useGuard } from './useGuard'
import { useMarks } from './useMarks'

/** Resolves to the new state, or false when the command was not saved. */
export type Send = (command: Command) => Promise<TeacherView | false>

const VIEW_LABELS: [View, string][] = [['both', '5 ראשונים ואחרונים'], ['all', 'כולם'], ['top', '5 ראשונים'], ['bottom', '5 אחרונים']]
const signed = (n: number) => (n < 0 ? `−${-n}` : `${n}`)

export function App() {
  const [auth, setAuth] = useState<'checking' | 'in' | 'out'>('checking')
  const [state, setState] = useState<TeacherView | null>(null)
  const [online, setOnline] = useState(true)
  const [error, setError] = useState('')

  const board = useRef<string | undefined>(undefined)
  board.current = state?.board
  const accept = useCallback((next: TeacherView) => {
    // Another teacher signed in from another tab: start over on their board.
    if (board.current && board.current !== next.board) return location.reload()
    setState(old => (old && old.version > next.version ? old : next))
  }, [])

  const check = useCallback(async () => {
    try {
      const res = await fetch('/api/teacher')
      if (res.ok) { accept(await res.json() as TeacherView); setAuth('in') } else setAuth('out')
    } catch {
      setOnline(false)
      setTimeout(check, 3000)
    }
  }, [accept])
  useEffect(() => { void check() }, [check])

  useEffect(() => {
    if (auth !== 'in') return
    return connectLive<TeacherView>({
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
      const body = await res.json() as TeacherView & { error?: string }
      if (res.ok) { accept(body); setOnline(true); setError(''); return body }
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

function Login({ onIn }: { onIn: (s: TeacherView) => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const submit = async (e: Event) => {
    e.preventDefault()
    try {
      const res = await post('/api/login', { code })
      const body = await res.json() as TeacherView & { error?: string }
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

function Board({ state, send: sendNow, online, onLogout }: { state: TeacherView; send: Send; online: boolean; onLogout: () => void }) {
  const [classId, setClassId] = useState(() => localStorage.getItem('classId') ?? '')
  const [adding, setAdding] = useState(false)
  const [managing, setManaging] = useState(false)
  const [teachers, setTeachers] = useState(false)
  const [projector, setProjector] = useState(false)
  const { guard, send, authorize, screen } = useGuard(state, sendNow)
  const fullNames = useFullNames(authorize, state.board)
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
  const reminder = reminderFor(today, state.settings.vacations, state.settings.campaign)
  const occasion = reminder?.final ? 'סיום המבצע' : state.settings.campaign.periods.kind === 'hebrewMonth' ? 'ראש חודש' : 'סוף התקופה'

  return <>
    <header>
      <nav aria-label="כיתות">
        {state.classes.map(c => <button key={c.id} class="tab" aria-current={c === room ? 'page' : undefined} onClick={() => setClassId(c.id)}>{c.name}</button>)}
        {room && <button class="tab add" aria-label="כיתה חדשה" title="כיתה חדשה" onClick={() => setAdding(!adding)}>+</button>}
      </nav>
      <span class={online ? 'status' : 'status off'} role="status">{online ? 'מחובר' : 'מתחבר מחדש…'}</span>
      {room && <button onClick={() => setProjector(true)}>חיבור המקרן</button>}
      {room && <button onClick={() => setManaging(true)}>ניהול</button>}
      {state.board === MAIN && <button onClick={() => setTeachers(true)}>מורים</button>}
      <button class="quiet" onClick={onLogout}>יציאה</button>
    </header>
    {reminder && <div class="reminder" role="status">
      <strong>{reminder.kind === 'tomorrow' ? `ביום הלימודים הבא: תגמול ואיפוס לכבוד ${occasion}` : `היום יום התגמול של ${occasion}`}</strong>
      <span>{reminder.kind === 'tomorrow'
        ? `${new Date(`${reminder.rewardDate}T12:00:00Z`).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' })}. כדאי להכין תגמול למובילים.`
        : 'אחרי חלוקת התגמולים אפשר לאפס את הנקודות מתוך ״ניהול״.'}</span>
    </div>}
    {(adding || !room) && <section class="empty">
      {!room && <><h1>נתחיל מכיתה ראשונה</h1><p>אחרי שתוסיף כיתה תוכל להדביק את רשימת התלמידים.</p></>}
      <AddClass send={send} />
    </section>}
    {room && <Room today={today} key={room.id} room={room} step={state.settings.step} send={send} fullNames={fullNames} onManage={() => setManaging(true)} />}
    {room && managing && <Manage room={room} settings={state.settings} today={today} send={send} fullNames={fullNames} guard={guard} onClose={() => setManaging(false)} />}
    {room && projector && <Projector room={room} send={send} onClose={() => setProjector(false)} />}
    {teachers && <Teachers authorize={authorize} onClose={() => setTeachers(false)} />}
    {screen}
  </>
}

function Room({ room, today, step, send, fullNames, onManage }: { room: ClassRoom; today: string; step: number; send: Send; fullNames: FullNameStore; onManage: () => void }) {
  const [marks, setMarks] = useMarks()
  const { picked } = marks
  const [byRank, setByRank] = useState(false)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const order = ranked(room.students)
  const full = (s: Student) => fullNameOf(fullNames.names, s)
  const students = byRank ? order : [...order].sort((a, b) => a.name.localeCompare(b.name, 'he'))
  const chosen = students.filter(s => picked.has(s.id)).map(s => s.id)
  const found = students.filter(s => matches(query, s.name, fullNames.names[s.id]))
  const edited = room.students.find(s => s.id === editing)
  const last = room.undo.at(-1)
  const single = chosen.length === 1 ? room.students.find(s => s.id === chosen[0]) : undefined

  const score = (studentIds: string[], delta: number) => send({ type: 'addPoints', classId: room.id, studentIds, delta })
  const scorePicked = async (delta: number) => { if (await score(chosen, delta)) setMarks(NONE) }

  if (!room.students.length) return <section class="empty">
    <h1>אין עדיין תלמידים ב{room.name}</h1>
    <button class="primary" onClick={onManage}>הוספת תלמידים</button>
  </section>

  return <main>
    <div class="tools">
      <input type="search" class="search" placeholder="חיפוש תלמיד" aria-label="חיפוש תלמיד לפי שם תצוגה או שם מלא" value={query}
        onInput={e => setQuery(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery('') } }} />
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
      {found.map(s => <StudentCard key={s.id} s={s} day={todayOf(room, s.id, today)} fullName={query.trim() ? full(s) : s.name} onEdit={() => setEditing(s.id)} step={step} picked={picked.has(s.id)} onPick={() => setMarks(old => toggle(old, s.id))} onScore={d => score([s.id], d)} />)}
    </ul>
    {!found.length && <p class="muted">לא נמצא תלמיד בשם ״{query.trim()}״ ב{room.name}. אפשר לתקן שם מלא בכפתור העריכה של התלמיד.</p>}
    {edited && <EditStudent key={edited.id} student={edited} fullName={full(edited)} onClose={() => setEditing(null)}
      onSave={async (name, fullName) => {
        if (name === edited.name && fullName === full(edited)) return true
        if (name !== edited.name && !await send({ type: 'renameStudent', classId: room.id, studentId: edited.id, name })) return false
        return fullNames.save({ [edited.id]: fullName })
      }} />}
    <div class={chosen.length ? 'group active' : 'group'}>
      {single && <TodayChanges key={single.id} student={single} changes={changesToday(room, single.id, today)}
        onTakeBack={actionIds => send({ type: 'takeBack', classId: room.id, studentId: single.id, actionIds })} />}
      <button onClick={() => setMarks(old => (chosen.length === students.length ? clear(old) : { ...old, picked: new Set(students.map(s => s.id)) }))}>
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

/** What the one marked student got and lost today; a click takes a change back. */
function TodayChanges({ student, changes, onTakeBack }: { student: Student; changes: { id: string; delta: number }[]; onTakeBack: (actionIds: string[]) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  if (!changes.length) return null
  const takeBack = async (ids: string[]) => { setBusy(true); await onTakeBack(ids); setBusy(false) }
  return <div class="changes" role="group" aria-label={`ביטול שינויים מהיום: ${student.name}`}>
    <span>ביטול שינוי מהיום:</span>
    {changes.map(({ id, delta }) => {
      const amount = delta > 0 ? `+${delta}` : signed(delta)
      return <button key={id} class={delta > 0 ? 'plus' : 'minus'} disabled={busy} title="ביטול השינוי" aria-label={`ביטול ${amount} מהיום: ${student.name}`} onClick={() => takeBack([id])}>
        <span dir="ltr">{amount}</span> ✕
      </button>
    })}
    {changes.length > 1 && <button disabled={busy} onClick={() => takeBack(changes.map(c => c.id))}>ביטול כולם</button>}
  </div>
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

function StudentCard({ s, day, fullName, step, picked, onEdit, onPick, onScore }: { s: Student; day: DayScore; fullName: string; step: number; picked: boolean; onEdit: () => void; onPick: () => void; onScore: (d: number) => void }) {
  return <li class={picked ? 'picked' : ''}>
    <button class="edit" aria-label={`עריכת השם: ${s.name}`} title="עריכת השם" onClick={onEdit}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19z" /></svg>
    </button>
    <button class="name" aria-pressed={picked} onClick={onPick}><span>{s.name}{fullName !== s.name && <small>{fullName}</small>}
      {(day.gained > 0 || day.lost > 0) && <small class="day">היום{day.gained > 0 && <b dir="ltr" class="up">+{day.gained}</b>}{day.lost > 0 && <b dir="ltr" class="neg">{signed(-day.lost)}</b>}</small>}</span>
      <b dir="ltr" class={s.points < 0 ? 'neg' : ''}>{signed(s.points)}</b></button>
    <button class="minus" aria-label={`הורדת ${step} נקודות: ${s.name}`} onClick={() => onScore(-step)} dir="ltr">−{step}</button>
    <button class="plus" aria-label={`הוספת ${step} נקודות: ${s.name}`} onClick={() => onScore(step)} dir="ltr">+{step}</button>
  </li>
}
