import { useEffect, useState } from 'preact/hooks'
import { shortNames } from '../photo/names'
import type { RosterRow } from '../photo/roster'
import type { ClassRoom } from '../shared/types'
import type { Send } from './App'
import { matchExisting, type FullNameStore } from './fullNames'

export function PhotoImport({ room, send, fullNames }: { room: ClassRoom; send: Send; fullNames: FullNameStore }) {
  const [photo, setPhoto] = useState('')
  const [rows, setRows] = useState<RosterRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo) }, [photo])

  const close = () => { setRows(null); setPhoto(''); setProblem('') }
  const read = async (file: File) => {
    close()
    setBusy(true)
    try {
      const { readRoster } = await import('../photo/recognize')
      const found = await readRoster(file)
      if (found.length) { setRows(found); setPhoto(URL.createObjectURL(file)) }
      else setProblem('לא זוהו שמות. נסה צילום ישר וחד של הרשימה, באור טוב.')
    } catch (e) {
      console.error(e)
      setProblem('לא הצלחתי לקרוא את הקובץ. נסה תמונת JPG או PNG.')
    } finally {
      setBusy(false)
    }
  }
  const edit = (i: number, change: Partial<RosterRow>) => setRows(rows!.map((r, j) => (j === i ? { ...r, unsure: false, ...change } : r)))

  const names = rows ? shortNames(rows, room.students.map(s => s.name)) : []
  const ready = names.filter(Boolean)
  const known = rows ? matchExisting(rows, room.students) : {}
  const knownCount = Object.keys(known).length
  const add = async () => {
    const before = new Set(room.students.map(s => s.id))
    const next = await send({ type: 'addStudents', classId: room.id, names: ready })
    if (!next) return
    const added = next.classes.find(c => c.id === room.id)?.students.filter(s => !before.has(s.id)) ?? []
    // shortNames never repeats a name, so the display name identifies the row.
    fullNames.save(Object.fromEntries(added.flatMap(s => {
      const row = rows![names.indexOf(s.name)]
      return row ? [[s.id, `${row.first.trim()} ${row.last.trim()}`]] : []
    })))
    close()
  }
  const unsure = rows?.filter(r => r.unsure).length ?? 0

  return <div class="photo">
    <label class="button file">{busy ? 'קורא את הצילום…' : 'טעינה מצילום של רשימה'}
      <input type="file" accept="image/*" disabled={busy} onChange={e => {
        const file = e.currentTarget.files?.[0]
        e.currentTarget.value = ''
        if (file) void read(file)
      }} />
    </label>
    <span class="muted">הצילום נקרא בדפדפן שלך ולא נשלח לשום מקום. שמות מלאים נשמרים רק כאן, לחיפוש.</span>
    {problem && <p class="error" role="alert">{problem}</p>}
    {rows && <div class="review">
      <h3>זוהו {rows.length} תלמידים. כדאי להשוות לצילום לפני ההוספה.</h3>
      {unsure > 0 && <p class="error">{unsure === 1 ? 'שורה אחת מסומנת באדום, כי הזיהוי בה לא ודאי.' : `${unsure} שורות מסומנות באדום, כי הזיהוי בהן לא ודאי.`}</p>}
      {room.students.length > 0 && <p>בכיתה כבר יש {room.students.length} תלמידים. הרשימה תתווסף אליהם, אז הסר שורות של מי שכבר רשום.</p>}
      {knownCount > 0 && <p><button onClick={() => { fullNames.save(known); close() }}>רק לשמור שמות מלאים ל-{knownCount} תלמידים שכבר בכיתה</button></p>}
      <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt="הצילום שהועלה" /></a>
      <button onClick={() => setRows(rows.map(r => ({ ...r, first: r.last, last: r.first })))}>החלפה בין שם פרטי למשפחה</button>
      <table>
        <thead><tr><th>שם פרטי</th><th>משפחה</th><th>על הלוח</th><th /></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} class={r.unsure ? 'unsure' : ''}>
          <td><input aria-label={`שם פרטי, שורה ${i + 1}`} value={r.first} onInput={e => edit(i, { first: e.currentTarget.value })} /></td>
          <td><input aria-label={`שם משפחה, שורה ${i + 1}`} value={r.last} onInput={e => edit(i, { last: e.currentTarget.value })} /></td>
          <td><b>{names[i]}</b></td>
          <td><button class="danger" aria-label={`הסרת שורה ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>הסרה</button></td>
        </tr>)}</tbody>
      </table>
      <div class="inline">
        <button onClick={() => setRows([...rows, { first: '', last: '', unsure: false }])}>הוספת שורה</button>
        <button onClick={close}>ביטול</button>
        <button class="primary" disabled={!ready.length} onClick={add}>הוספת {ready.length} תלמידים</button>
      </div>
    </div>}
  </div>
}
