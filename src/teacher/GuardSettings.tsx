import { useEffect, useState } from 'preact/hooks'
import { available, register } from './fingerprint'
import { LIMITS, type GuardConfig } from './guard'
import { idleDetector, type Guard } from './useGuard'

const FIELDS: [keyof typeof LIMITS, string][] = [
  ['idleMinutes', 'דקות בלי שימוש עד לנעילה'], ['waitSeconds', 'שניות להזדהות'], ['penalty', 'נקודות שיורדות בניסיון שנכשל'], ['alarmSeconds', 'משך האזעקה בשניות'],
]

const SWITCHES: ['alarm' | 'sound' | 'fine', string][] = [
  ['alarm', 'אזעקה והבהוב אדום בניסיון שנכשל'], ['sound', 'צליל באזעקה'], ['fine', 'הורדת נקודות לתלמיד שניסה להוסיף לעצמו'],
]

export function GuardSettings({ guard }: { guard: Guard }) {
  const { config } = guard
  const on = !!config.credential
  const [draft, setDraft] = useState(config)
  const [supported, setSupported] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => setDraft(config), [config])
  useEffect(() => { available().then(setSupported, () => setSupported(false)) }, [])

  const act = async (work: () => Promise<string>) => {
    setBusy(true)
    setMessage('')
    try { setMessage(await work()) } catch { setMessage('הזיהוי לא הושלם. נסה שוב.') }
    setBusy(false)
  }
  const save = (change: Partial<GuardConfig>, done: string) => act(async () => (await guard.configure(change) ? done : 'לא נשמר, כי הזיהוי לא הושלם.'))
  const changed = JSON.stringify(draft) !== JSON.stringify(config)

  return <section>
    <p>אחרי זמן בלי שימוש, כל שינוי דורש זיהוי: נקודות, שמות, תצוגה והגדרות. בלי זיהוי בזמן השינוי לא מתבצע.</p>
    <p class="muted">הזיהוי הוא זה של המכשיר: טביעת אצבע, פנים, או קוד ה-PIN או הנעילה שלו. מי שיודע את הקוד יכול לעבור, אז כדאי לא להקליד אותו מול תלמידים.</p>
    <p><b>{on ? 'ההגנה פעילה במכשיר הזה.' : 'ההגנה כבויה במכשיר הזה.'}</b></p>
    {supported === false && <p class="error">הדפדפן לא מוצא אמצעי זיהוי במכשיר הזה, ולכן אי אפשר להפעיל את ההגנה. ב-Windows מגדירים טביעת אצבע, פנים או PIN: הגדרות, חשבונות, אפשרויות כניסה. בטלפון מגדירים נעילת מסך.</p>}
    <form onSubmit={e => { e.preventDefault(); void save(draft, 'ההגדרות נשמרו.') }}>
      {SWITCHES.map(([key, label]) => <label key={key} class="check"><input type="checkbox" checked={draft[key]} disabled={key === 'sound' && !draft.alarm}
        onChange={e => { const value = e.currentTarget.checked; setDraft(d => ({ ...d, [key]: value })) }} />{label}</label>)}
      {FIELDS.filter(([key]) => (key !== 'penalty' || draft.fine) && (key !== 'alarmSeconds' || draft.alarm)).map(([key, label]) => <label key={key}>{label}
        <input type="number" class="step" required min={LIMITS[key][0]} max={LIMITS[key][1]} value={draft[key]} onInput={e => { const value = e.currentTarget.valueAsNumber; setDraft(d => ({ ...d, [key]: value })) }} />
      </label>)}
      <div class="inline">
        {on
          ? <><button class="primary" disabled={busy || !changed}>שמירה אחרי זיהוי</button>
            <button type="button" class="danger" disabled={busy} onClick={() => save({ credential: '' }, 'ההגנה כובתה.')}>כיבוי ההגנה</button></>
          : <button type="button" class="primary" disabled={busy || !supported} onClick={e => {
            if (e.currentTarget.form?.reportValidity()) void act(async () => { await guard.configure({ ...draft, credential: await register() }); return 'ההגנה הופעלה.' })
          }}>הפעלה וזיהוי ראשון</button>}
      </div>
    </form>
    {message && <p role="status">{message}</p>}
    {on && <>
      <h3>מה נחשב שימוש במחשב</h3>
      {guard.wholeComputer ? <p>כל שימוש במחשב, גם בתוכנות אחרות.</p> : <>
        <p>כרגע רק שימוש בדף הזה. אם תעבוד במצגת, הדף יינעל.</p>
        {idleDetector() && <button onClick={() => void guard.trackComputer()}>להחשיב גם תוכנות אחרות</button>}
      </>}
    </>}
  </section>
}
