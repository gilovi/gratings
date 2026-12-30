import { useEffect, useState } from 'preact/hooks'
import { clear, NONE, restore, shortcutOf } from './marks'

/** Near misses inside a student card or the scoring bar are not a click on empty space. */
const OCCUPIED = 'button, a, input, select, textarea, label, dialog, [popover], .students li, .group'

/** The marked students. Escape or a click on empty space cancels the marks, Ctrl+Z brings them back. */
export function useMarks() {
  const [marks, setMarks] = useState(NONE)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const shortcut = shortcutOf(e)
      // An open dialog keeps its own Escape.
      if (!shortcut || document.querySelector('dialog[open]')) return
      const field = document.activeElement?.closest<HTMLElement>('input, textarea')
      if (shortcut === 'clear') {
        field?.blur() // so that Ctrl+Z right after restores the marks, not the field's text
        setMarks(clear)
      } else if (!field) {
        e.preventDefault()
        setMarks(restore)
      }
    }
    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Element && !e.target.closest(OCCUPIED)) setMarks(clear)
    }
    addEventListener('keydown', onKey)
    addEventListener('click', onClick)
    return () => { removeEventListener('keydown', onKey); removeEventListener('click', onClick) }
  }, [])
  return [marks, setMarks] as const
}
