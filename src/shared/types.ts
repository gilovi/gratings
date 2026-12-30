export type View = 'both' | 'all' | 'top' | 'bottom'
export const VIEWS: readonly View[] = ['both', 'all', 'top', 'bottom']

export interface Student { id: string; name: string; points: number }
export interface Archive { id: string; at: string; rows: { name: string; points: number }[] }

/** Enough to reverse one action: what each student gained, and the archive a reset created. */
export interface UndoEntry { /** Missing in actions saved before single changes could be taken back. */ id?: string; label: string; deltas: Record<string, number>; base?: number; archiveId?: string; /** The day points were given. */ day?: string }

export interface DayScore { gained: number; lost: number }
/** An amount to add to one student's record of one day; negative when an action is taken back. */
export interface ScoreChange extends DayScore { day: string; studentId: string }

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
  /** Points given on the last day of scoring, by student. For the teacher's screen only. */
  today?: { date: string; scores: Record<string, DayScore> }
}

export interface DateRange { from: string; to: string; name?: string }
/** What divides a campaign into parts, each ending with rewards. Weeks are counted from its first day. */
export type Periods = { kind: 'hebrewMonth' | 'month' | 'none' } | { kind: 'weeks'; weeks: number }
/** Null dates: from always, or without an end. */
export interface Campaign { from: string | null; to: string | null; periods: Periods }
export interface Settings {
  step: number
  vacations: DateRange[]
  campaign: Campaign
  /** The Hebrew school year whose official vacations were already added. */
  calendarYear: number
}

export interface TeacherState { version: number; settings: Settings; classes: ClassRoom[] }
/** What a teacher's screen gets: also which board it is. */
export interface TeacherView extends TeacherState { board: string }

export interface Teacher { id: string; name: string }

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
  /** Takes back one student's part in actions from today; the other students keep theirs. */
  | { type: 'takeBack'; classId: string; studentId: string; actionIds: string[] }
  | { type: 'setStep'; step: number }
  | { type: 'setVacations'; vacations: DateRange[] }
  | { type: 'setCampaign'; campaign: Campaign }
