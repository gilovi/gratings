import { MAIN } from '../shared/boards'
import { useState } from 'preact/hooks'
import type { Person } from '../photo/names'
import type { TeacherState } from '../shared/types'

/** Student id to full name. Kept in this browser only: full names are never sent to the server. */
export type FullNames = Readonly<Record<string, string>>
const KEY = 'fullNames'

/** The student's real name. Without a stored one, the display name is the name that was typed. */
export const fullNameOf = (names: FullNames, student: { id: string; name: string }) => names[student.id] ?? student.name

const words = (text: string) => text.replace(/['"׳״]/g, '').split(/[\s\-־]+/).filter(Boolean)

/** Every word of the search must begin a word of the display name or of the full name. */
export function matches(query: string, name: string, fullName: string | undefined): boolean {
  const known = words(`${name} ${fullName ?? ''}`)
  return words(query).every(q => known.some(k => k.startsWith(q)))
}

/** Full names for students already in the class, wherever a photographed name fits exactly one of them. */
export function matchExisting(people: readonly Person[], students: readonly { id: string; name: string }[]): Record<string, string> {
  const fits = (p: Person, name: string) => {
    const first = p.first.trim()
    return !!first && !!p.last.trim() && (name === first || (name.startsWith(`${first} `) && p.last.trim().startsWith(name.slice(first.length + 1))))
  }
  const found: Record<string, string> = {}
  for (const p of people) {
    const options = students.filter(s => fits(p, s.name))
    const only = options.length === 1 ? options[0]! : undefined
    if (only && people.filter(other => fits(other, only.name)).length === 1) found[only.id] = `${p.first.trim()} ${p.last.trim()}`
  }
  return found
}

/** Teachers who share a computer keep separate lists. The main teacher's keeps its name from before there were others. */
export const storageKey = (board: string) => (board === MAIN ? KEY : `${KEY}:${board}`)

function read(key: string): FullNames {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') as FullNames
  } catch {
    return {}
  }
}

export interface FullNameStore {
  names: FullNames
  /** False when the change was refused. */
  save(changes: Record<string, string>): Promise<boolean>
  /** Forgets students who are no longer in any class. */
  prune(state: TeacherState): void
}

export function useFullNames(authorize: () => Promise<boolean>, board: string): FullNameStore {
  const key = storageKey(board)
  const [names, setNames] = useState(() => read(key))
  const write = (next: FullNames) => { localStorage.setItem(key, JSON.stringify(next)); setNames(next) }
  return {
    names,
    // Read again before writing, so another open tab is not overwritten.
    save: async changes => {
      if (!await authorize()) return false
      write(Object.fromEntries(Object.entries({ ...read(key), ...changes }).map(([id, n]) => [id, n.trim()] as const).filter(([, n]) => n)))
      return true
    },
    prune: state => {
      const ids = new Set(state.classes.flatMap(c => c.students.map(s => s.id)))
      write(Object.fromEntries(Object.entries(read(key)).filter(([id]) => ids.has(id))))
    },
  }
}
