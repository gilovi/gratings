import { useEffect, useRef, useState } from 'preact/hooks'
import type { Student } from '../shared/types'

export function EditStudent({ student, fullName, onSave, onClose }: {
  student: Student; fullName: string; onSave: (name: string, fullName: string) => Promise<boolean>; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(student.name)
  const [full, setFull] = useState(fullName)
  useEffect(() => { dialog.current?.showModal() }, [])

  return <dialog ref={dialog} class="small" onClose={onClose} aria-label={`עריכת ${fullName}`}>
    <form onSubmit={async e => { e.preventDefault(); if (await onSave(name.trim(), full.trim())) dialog.current?.close() }}>
      <label>שם מלא<input maxLength={80} value={full} onInput={e => setFull(e.currentTarget.value)} /></label>
      <p class="muted">השם אצלך ובחיפוש. נשמר רק בדפדפן הזה.</p>
      <label>שם תצוגה<input autofocus maxLength={40} value={name} onInput={e => setName(e.currentTarget.value)} /></label>
      <p class="muted">רק מה שרואים על המקרן. לא משנה את השם המלא.</p>
      <div class="inline">
        <button class="primary" disabled={!name.trim() || !full.trim()}>שמירה</button>
        <button type="button" onClick={() => dialog.current?.close()}>ביטול</button>
      </div>
    </form>
  </dialog>
}
