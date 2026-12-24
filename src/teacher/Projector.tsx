import { useEffect, useRef, useState } from 'preact/hooks'
import type { ClassRoom } from '../shared/types'
import type { Send } from './App'

/** How to show this class on the classroom computer. */
export function Projector({ room, send, onClose }: { room: ClassRoom; send: Send; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const [copied, setCopied] = useState(false)
  const link = `${location.origin}/display#${room.code}`
  return <dialog ref={dialog} class="projector" onClose={onClose} aria-label={`חיבור המקרן: ${room.name}`}>
    <div class="dialog-head">
      <h2>חיבור המקרן: {room.name}</h2>
      <button onClick={() => dialog.current?.close()}>סגירה</button>
    </div>
    <ol>
      <li>במחשב הכיתה פותחים את <b dir="ltr">{location.host}/display</b></li>
      <li>מקלידים את קוד הכיתה. הוא נשמר במחשב הכיתה, וצריך להקליד אותו פעם אחת.</li>
    </ol>
    <p class="code" dir="ltr">{room.code}</p>
    <p class="share">
      <button onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? 'הקישור הועתק' : 'העתקת קישור ישיר'}</button>
      <span class="muted">(ניתן גם לשלוח לתלמידים)</span>
    </p>
    <div class="inline">
      <a class="button" href={link} target="_blank" rel="noreferrer">פתיחת התצוגה כאן</a>
      <button class="danger" onClick={() => confirm('להחליף קוד? מסך הכיתה יתנתק עד שיוקלד בו הקוד החדש.') && send({ type: 'newCode', classId: room.id })}>החלפת קוד</button>
    </div>
    <p class="muted">הקוד מאפשר לצפות בלבד. אי אפשר לשנות איתו נקודות.</p>
  </dialog>
}
