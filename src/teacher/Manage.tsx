import { useEffect, useRef, useState } from 'preact/hooks'
import type { ClassRoom, Settings, Student } from '../shared/types'
import type { Send } from './App'
import { fullNameOf, type FullNameStore } from './fullNames'
import { GuardSettings } from './GuardSettings'
import { Import } from './Import'
import { CampaignSettings, day, Vacations } from './Schedule'
import type { Guard } from './useGuard'

type Tab = 'students' | 'reset' | 'campaign' | 'vacations' | 'guard'
const TABS: [Tab, string][] = [['students', 'תלמידים'], ['reset', 'איפוס וארכיון'], ['campaign', 'מבצע'], ['vacations', 'חופשות'], ['guard', 'הגנה']]

export function Manage({ room, settings, today, send, fullNames, guard, onClose }: { room: ClassRoom; settings: Settings; today: string; send: Send; fullNames: FullNameStore; guard: Guard; onClose: () => void }) {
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
    {tab === 'reset' && <Reset room={room} send={send} />}
    {tab === 'guard' && <GuardSettings guard={guard} />}
    {tab === 'campaign' && <CampaignSettings settings={settings} today={today} send={send} />}
    {tab === 'vacations' && <Vacations vacations={settings.vacations} send={send} />}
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
    if (next) await fullNames.save({ [s.id]: original })
    return next
  }
  return <section>
    <Import room={room} send={send} fullNames={fullNames} />
    {sorted.length > 0 && <p class="cols muted"><span>שם תצוגה</span><span>שם מלא, לחיפוש</span></p>}
    <ul class="edit-list">
      {sorted.map(s => <li key={s.id}>
        <NameField value={s.name} label={`שם תצוגה: ${fullNameOf(fullNames.names, s)}`} onSave={name => rename(s, name)} />
        <NameField value={fullNameOf(fullNames.names, s)} label="שם מלא" onSave={name => fullNames.save({ [s.id]: name })} />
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
