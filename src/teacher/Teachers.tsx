import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import type { Teacher } from '../shared/types'
import { post } from './post'

interface Reply { teachers: Teacher[]; code?: string; error?: string }

/** For the main teacher only: who else has a board, and their codes. */
export function Teachers({ authorize, onClose }: { authorize: () => Promise<boolean>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [teachers, setTeachers] = useState<Teacher[] | null>(null)
  const [issued, setIssued] = useState<{ name: string; code: string } | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const run = useCallback(async (request: () => Promise<Response>): Promise<Reply | null> => {
    setBusy(true)
    setError('')
    try {
      const res = await request()
      const body = await res.json() as Reply
      if (res.ok) { setTeachers(body.teachers); return body }
      setError(body.error ?? 'הפעולה לא נשמרה')
    } catch {
      setError('אין חיבור. נסה שוב.')
    } finally {
      setBusy(false)
    }
    return null
  }, [])
  useEffect(() => { dialog.current?.showModal(); void run(() => fetch('/api/teachers')) }, [run])

  const change = async (path: string, body: object) => (await authorize() ? run(() => post(path, body)) : null)
  const issue = async (path: string, body: object, who: string) => {
    const reply = await change(path, body)
    if (reply?.code) setIssued({ name: who, code: reply.code })
    return !!reply
  }

  return <dialog ref={dialog} onClose={onClose} aria-label="מורים">
    <div class="dialog-head">
      <h2>מורים</h2>
      <button onClick={() => dialog.current?.close()}>סגירה</button>
    </div>
    <p>לכל מורה קוד אישי ולוח נפרד. אף מורה לא רואה כיתות של מורה אחר, וגם את הכיתות שלהם לא רואים מכאן.</p>
    <form class="inline" onSubmit={async e => { e.preventDefault(); if (await issue('/api/teachers', { name }, name.trim())) setName('') }}>
      <input placeholder="שם המורה" aria-label="שם מורה חדש" value={name} onInput={e => setName(e.currentTarget.value)} />
      <button class="primary" disabled={busy || !name.trim()}>הוספת מורה</button>
    </form>
    {error && <p class="error" role="alert">{error}</p>}
    {issued && <div class="review" role="status">
      <p>הקוד של {issued.name}. הוא מוצג רק עכשיו, אז כדאי להעביר אותו מיד. נכנסים איתו ב-<b dir="ltr">{location.host}</b></p>
      <p class="code" dir="ltr">{issued.code}</p>
    </div>}
    {teachers?.length === 0 && <p class="muted">עוד לא נוספו מורים.</p>}
    <ul class="edit-list">
      {teachers?.map(t => <li key={t.id}>
        <span>{t.name}</span>
        <button disabled={busy} onClick={() => confirm(`ליצור קוד חדש ל${t.name}? הקוד הישן יפסיק לעבוד, והמורה ינותק מכל המחשבים. הכיתות והמקרנים לא ישתנו.`)
          && issue('/api/teachers/code', { id: t.id }, t.name)}>קוד חדש</button>
        <button class="danger" disabled={busy} onClick={async () => {
          if (!confirm(`למחוק את ${t.name} עם כל הכיתות, הנקודות, הארכיון וההיסטוריה? אי אפשר לבטל.`)) return
          if (await change('/api/teachers/delete', { id: t.id })) setIssued(null)
        }}>מחיקה</button>
      </li>)}
    </ul>
  </dialog>
}
