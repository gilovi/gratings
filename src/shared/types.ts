export type View = 'both' | 'all' | 'top' | 'bottom'
export const VIEWS: readonly View[] = ['both', 'all', 'top', 'bottom']

export interface Student { id: string; name: string; points: number }
export interface Archive { id: string; at: string; rows: { name: string; points: number }[] }

/** Enough to reverse one action: what each student gained, and the archive a reset created. */
export interface UndoEntry { label: string; deltas: Record<string, number>; base?: number; archiveId?: string }

export interface ClassRoom {
  id: string
  name: string
  code: string
  view: View
  /** What every student got from whole-class points. Students at exactly this score stay off the projector. */
  base: number
  students: Student[]
  undo: UndoEntry[]
  archives: Archive[]
}

export interface DateRange { from: string; to: string }
export interface Settings { step: number; vacations: DateRange[] }

export interface TeacherState { version: number; settings: Settings; classes: ClassRoom[] }

export interface Row { id: string; name: string; points: number; rank: number; group: 'top' | 'bottom' | 'all' }
export interface DisplayState { version: number; className: string; view: View; rows: Row[]; resets: number; deltas: Record<string, number> }

export type Command =
  | { type: 'addClass'; name: string }
  | { type: 'renameClass'; classId: string; name: string }
  | { type: 'deleteClass'; classId: string }
  | { type: 'newCode'; classId: string }
  | { type: 'setView'; classId: string; view: View }
  | { type: 'addStudents'; classId: string; names: string[] }
  | { type: 'renameStudent'; classId: string; studentId: string; name: string }
  | { type: 'deleteStudent'; classId: string; studentId: string }
  | { type: 'addPoints'; classId: string; studentIds: string[]; delta: number }
  | { type: 'reset'; classId: string }
  | { type: 'undo'; classId: string }
  | { type: 'setStep'; step: number }
  | { type: 'setVacations'; vacations: DateRange[] }
