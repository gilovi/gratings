import { useEffect, useRef, useState } from 'preact/hooks'
import type { ClassRoom, DateRange, Student } from '../shared/types'
import type { Send } from './App'
import { fullNameOf, type FullNameStore } from './fullNames'
import { GuardSettings } from './GuardSettings'
import { Import } from './Import'
import type { Guard } from './useGuard'

type Tab = 'students' | 'projector' | 'reset' | 'vacations' | 'guard'
const TABS: [Tab, string][] = [['students', 'תלמידים'], ['projector', 'חיבור המקרן'], ['reset', 'איפוס וארכיון'], ['vacations', 'חופשות'], ['guard', 'הגנה']]
const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('he-IL')

export function Manage({ room, vacations, send, fullNames, guard, onClose }: { room: ClassRoom; vacations: DateRange[]; send: Send; fullNames: FullNameStore; guard: Guard; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState<Tab>('students')
  useEffect(() => { dialog.current?.showModal() }, [])

  return <dialog ref={dialog} onClose={onClose} aria-label={`ניהול ${room.name}`}>
    <div class="dialog-head">
      <h2>{room.name}</h2>
      <button onClick={() => dialog.current?.close()}>סגירה</button>
    </div>
    <nav>{TABS.map(([id, label]) => <button key={id} class="tab" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label}</button>)}</nav>
    {tab === 'students' && <Students room={room} send={send} fullNames={fullNames} onDeleted={() => dialog.current?.close()} />}
    {tab === 'projector' && <Projector room={room} send={send} />}
    {tab === 'reset' && <Reset room={room} send={send} />}
    {tab === 'guard' && <GuardSettings guard={guard} />}
    {tab === 'vacations' && <Vacations vacations={vacations} send={send} />}
  </dialog>
}

/** A name that saves when the field is left. */
function NameField({ value, label, onSave }: { value: string; label: string; onSave: (name: string) => Promise<unknown> }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return <input aria-label={label} value={text} onInput={e => setText(e.currentTarget.value)}
    onBlur={async () => { if (text.trim() !== value && !(text.trim() && await onSave(text))) setText(value) }}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

function Students({ room, send, fullNames, onDeleted }: { room: ClassRoom; send: Send; fullNames: FullNameStore; onDeleted: () => void }) {
  const sorted = [...room.students].sort((a, b) => a.name.localeCompare(b.name, 'he'))
  const rename = async (s: Student, name: string) => {
    const original = fullNameOf(fullNames.names, s)
    const next = await send({ type: 'renameStudent', classId: room.id, studentId: s.id, name })
    if (next) fullNames.save({ [s.id]: original })
    return next
  }
  return <section>
    <Import room={room} send={send} fullNames={fullNames} />
    {sorted.length > 0 && <p class="cols muted"><span>שם תצוגה</span><span>שם מלא, לחיפוש</span></p>}
    <ul class="edit-list">
      {sorted.map(s => <li key={s.id}>
        <NameField value={s.name} label={`שם תצוגה: ${fullNameOf(fullNames.names, s)}`} onSave={name => rename(s, name)} />
        <NameField value={fullNameOf(fullNames.names, s)} label="שם מלא" onSave={async name => { fullNames.save({ [s.id]: name }); return true }} />
        <button class="danger" onClick={async () => {
          if (!confirm(`להסיר את ${fullNameOf(fullNames.names, s)} מהכיתה? הנקודות יימחקו.`)) return
          const next = await send({ type: 'deleteStudent', classId: room.id, studentId: s.id })
          if (next) fullNames.prune(next)
        }}>הסרה</button>
      </li>)}
    </ul>
    <h3>הכיתה</h3>
    <div class="inline">
      <NameField value={room.name} label="שם הכיתה" onSave={name => send({ type: 'renameClass', classId: room.id, name })} />
      <button class="danger" onClick={async () => {
        if (confirm(`למחוק את ${room.name} עם כל התלמידים, הנקודות והארכיון? אי אפשר לבטל.`)) {
          onDeleted()
          const next = await send({ type: 'deleteClass', classId: room.id })
          if (next) fullNames.prune(next)
        }
      }}>מחיקת הכיתה</button>
    </div>
  </section>
}

function Projector({ room, send }: { room: ClassRoom; send: Send }) {
  const [copied, setCopied] = useState(false)
  const link = `${location.origin}/display#${room.code}`
  return <section>
    <ol>
      <li>במחשב הכיתה פותחים את <b dir="ltr">{location.host}/display</b></li>
      <li>מקלידים את קוד הכיתה. הוא נשמר במחשב הכיתה, וצריך להקליד אותו פעם אחת.</li>
    </ol>
    <p class="code" dir="ltr">{room.code}</p>
    <div class="inline">
      <button onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? 'הקישור הועתק' : 'העתקת קישור ישיר'}</button>
      <a class="button" href={link} target="_blank" rel="noreferrer">פתיחת התצוגה כאן</a>
      <button class="danger" onClick={() => confirm('להחליף קוד? מסך הכיתה יתנתק עד שיוקלד בו הקוד החדש.') && send({ type: 'newCode', classId: room.id })}>החלפת קוד</button>
    </div>
    <p class="muted">הקוד מאפשר לצפות בלבד. אי אפשר לשנות איתו נקודות.</p>
  </section>
}

function Reset({ room, send }: { room: ClassRoom; send: Send }) {
  return <section>
    <p>האיפוס מחזיר את כל תלמידי {room.name} ל-0. הטבלה הנוכחית נשמרת בארכיון.</p>
    <button class="danger" disabled={!room.students.length} onClick={() => confirm(`לאפס את הנקודות של כל תלמידי ${room.name}?`) && send({ type: 'reset', classId: room.id })}>שמירה בארכיון ואיפוס</button>
    <h3>ארכיון</h3>
    {!room.archives.length && <p class="muted">עוד לא היה איפוס.</p>}
    {room.archives.map(a => <details key={a.id}>
      <summary>{day(a.at)}{a.rows[0] && ` · מקום ראשון: ${a.rows[0].name}`}</summary>
      <ol>{a.rows.map((r, i) => <li key={i}>{r.name} <b dir="ltr">{r.points}</b></li>)}</ol>
    </details>)}
  </section>
}

function Vacations({ vacations, send }: { vacations: DateRange[]; send: Send }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const add = async (e: Event) => {
    e.preventDefault()
    if (await send({ type: 'setVacations', vacations: [...vacations, { from, to: to || from }] })) { setFrom(''); setTo('') }
  }
  return <section>
    <p>תזכורת ראש חודש מדלגת על שישי, שבת וימי החג של תשרי, פסח ושבועות. חופשות אחרות, כמו חנוכה, ערב פסח והקיץ, מוסיפים כאן. הן חלות על כל הכיתות.</p>
    <form class="inline" onSubmit={add}>
      <label>מתאריך<input type="date" required value={from} onInput={e => setFrom(e.currentTarget.value)} /></label>
      <label>עד<input type="date" min={from} value={to} onInput={e => setTo(e.currentTarget.value)} /></label>
      <button class="primary" disabled={!from}>הוספה</button>
    </form>
    <ul class="edit-list">
      {vacations.map((v, i) => <li key={`${v.from}${v.to}`}>
        <span>{v.from === v.to ? day(v.from) : `${day(v.from)} עד ${day(v.to)}`}</span>
        <button class="danger" onClick={() => send({ type: 'setVacations', vacations: vacations.filter((_, j) => j !== i) })}>הסרה</button>
      </li>)}
    </ul>
  </section>
}
