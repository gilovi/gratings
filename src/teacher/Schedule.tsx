import { useEffect, useState } from 'preact/hooks'
import { nextReward } from '../shared/reminder'
import { MAX_WEEKS } from '../shared/schedule'
import type { DateRange, Periods, Settings } from '../shared/types'
import type { Send } from './App'

export const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('he-IL')

const PERIODS: [Periods['kind'], string][] = [
  ['hebrewMonth', 'כל ראש חודש עברי'], ['month', 'כל תחילת חודש לועזי'], ['weeks', 'כל כמה שבועות'], ['none', 'בלי תקופות ביניים'],
]

export function CampaignSettings({ settings: { campaign, vacations }, today, send }: { settings: Settings; today: string; send: Send }) {
  const [draft, setDraft] = useState(campaign)
  const saved = JSON.stringify(campaign)
  useEffect(() => setDraft(JSON.parse(saved) as typeof campaign), [saved])
  const { from, to, periods } = draft
  const choose = (kind: Periods['kind']) => setDraft(d => (kind === 'weeks'
    ? { ...d, from: d.from ?? today, periods: { kind, weeks: 4 } }
    : { ...d, periods: { kind } }))
  const next = nextReward(today, vacations, campaign)

  return <section>
    <p>בסוף כל תקופה, ובסוף המבצע, תופיע אצלך תזכורת לתגמול ולאיפוס. הנקודות לא מתאפסות לבד. ההגדרה חלה על כל הכיתות.</p>
    <form onSubmit={e => { e.preventDefault(); void send({ type: 'setCampaign', campaign: draft }) }}>
      <div class="inline">
        <label>תחילת המבצע<input type="date" required={periods.kind === 'weeks'} value={from ?? ''} onInput={e => { const v = e.currentTarget.value || null; setDraft(d => ({ ...d, from: v })) }} /></label>
        <label>סוף המבצע<input type="date" min={from ?? undefined} value={to ?? ''} onInput={e => { const v = e.currentTarget.value || null; setDraft(d => ({ ...d, to: v })) }} /></label>
      </div>
      <p class="muted">{to ? `המבצע מסתיים ב-${day(to)}.` : 'בלי תאריך סיום המבצע נמשך בלי הגבלה.'}</p>
      <label>תקופות ביניים
        <select value={periods.kind} onChange={e => choose(e.currentTarget.value as Periods['kind'])}>
          {PERIODS.map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select>
      </label>
      {periods.kind === 'weeks' && <label>שבועות בכל תקופה, מתחילת המבצע
        <input type="number" class="step" required min="1" max={MAX_WEEKS} value={periods.weeks}
          onInput={e => { const weeks = e.currentTarget.valueAsNumber; setDraft(d => ({ ...d, periods: { kind: 'weeks', weeks } })) }} />
      </label>}
      <button class="primary" disabled={JSON.stringify(draft) === saved}>שמירה</button>
    </form>
    <p role="status">{next ? <>יום התגמול הבא: <b>{day(next.date)}</b>{next.final && ', סיום המבצע'}.</> : 'לפי ההגדרות השמורות אין יום תגמול בשנה הקרובה.'}</p>
  </section>
}

export function Vacations({ vacations, send }: { vacations: DateRange[]; send: Send }) {
  const [name, setName] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const save = (next: DateRange[]) => send({ type: 'setVacations', vacations: next })
  const add = async (e: Event) => {
    e.preventDefault()
    if (await save([...vacations, { name, from, to: to || from }])) { setName(''); setFrom(''); setTo('') }
  }
  return <section>
    <p>תזכורות התגמול מדלגות על שישי, שבת, ימי החג של תשרי, פסח ושבועות, והחופשות שכאן. הן חלות על כל הכיתות.</p>
    <p class="muted">לוח משרד החינוך לתשפ״ז כבר הוזן, לפי חטיבת הביניים. ביסודי הלימודים נמשכים עד 30.6, אז כדאי לשנות את תחילת הקיץ. בחטיבה העליונה כדאי לבדוק את התאריכים.</p>
    <form class="inline" onSubmit={add}>
      <label>שם<input value={name} maxLength={40} placeholder="לא חובה" onInput={e => setName(e.currentTarget.value)} /></label>
      <label>מתאריך<input type="date" required value={from} onInput={e => setFrom(e.currentTarget.value)} /></label>
      <label>עד<input type="date" min={from} value={to} onInput={e => setTo(e.currentTarget.value)} /></label>
      <button class="primary" disabled={!from}>הוספה</button>
    </form>
    <ul class="edit-list vacations">
      {vacations.map((v, i) => <Vacation key={`${v.from} ${v.to} ${v.name}`} value={v}
        onSave={changed => save(vacations.map((old, j) => (j === i ? changed : old)))}
        onRemove={() => save(vacations.filter((_, j) => j !== i))} />)}
    </ul>
  </section>
}

/** Saved with a button, because a half-typed date is already a valid one. */
function Vacation({ value, onSave, onRemove }: { value: DateRange; onSave: (v: DateRange) => Promise<unknown>; onRemove: () => void }) {
  const [draft, setDraft] = useState(value)
  const label = value.name ?? day(value.from)
  const set = (change: Partial<DateRange>) => setDraft(d => ({ ...d, ...change }))
  const changed = draft.from !== value.from || draft.to !== value.to || (draft.name ?? '') !== (value.name ?? '')
  return <li>
    <form class="inline" onSubmit={e => { e.preventDefault(); void onSave(draft) }}>
      <input aria-label={`שם החופשה: ${label}`} maxLength={40} value={draft.name ?? ''} onInput={e => set({ name: e.currentTarget.value })} />
      <input type="date" required aria-label={`${label}, מתאריך`} value={draft.from} onInput={e => set({ from: e.currentTarget.value })} />
      <input type="date" required min={draft.from} aria-label={`${label}, עד תאריך`} value={draft.to} onInput={e => set({ to: e.currentTarget.value })} />
      {changed ? <button class="primary">שמירה</button> : <button type="button" class="danger" onClick={onRemove}>הסרה</button>}
    </form>
  </li>
}
