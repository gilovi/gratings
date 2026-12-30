/** Students marked for group scoring, and the ones whose marks were last cancelled. */
export interface Marks { picked: ReadonlySet<string>; cancelled: ReadonlySet<string> }

export const NONE: Marks = { picked: new Set(), cancelled: new Set() }

export function toggle(marks: Marks, id: string): Marks {
  const picked = new Set(marks.picked)
  if (!picked.delete(id)) picked.add(id)
  return { ...marks, picked }
}

export const clear = (marks: Marks): Marks => (marks.picked.size ? { picked: new Set(), cancelled: marks.picked } : marks)

/** Adds to the current marks, so students marked since the cancel stay marked. */
export const restore = (marks: Marks): Marks =>
  (marks.cancelled.size ? { picked: new Set([...marks.picked, ...marks.cancelled]), cancelled: new Set() } : marks)

type Press = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>

/** Z is found by its place on the keyboard: in a Hebrew layout its `key` is ז. */
export function shortcutOf(e: Press): 'clear' | 'restore' | null {
  if (e.key === 'Escape') return 'clear'
  return e.code === 'KeyZ' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey ? 'restore' : null
}
