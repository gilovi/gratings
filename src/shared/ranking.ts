import type { Row, Student, View } from './types'

const EDGE = 5
type Ranked = Student & { rank: number }

/** Highest first. Equal points share a rank and are ordered by name, so the order is stable. */
export function ranked(students: readonly Student[]): Ranked[] {
  const sorted = [...students].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'he'))
  let rank = 0
  return sorted.map((s, i) => {
    if (i === 0 || sorted[i - 1]!.points !== s.points) rank = i + 1
    return { ...s, rank }
  })
}

/** Only the rows the projector should show; nothing else is sent to the classroom computer. */
export function displayRows(students: readonly Student[], view: View): Row[] {
  const all = ranked(students)
  const as = (group: Row['group']) => (s: Ranked): Row => ({ id: s.id, name: s.name, points: s.points, rank: s.rank, group })
  switch (view) {
    case 'all': return all.map(as('all'))
    case 'top': return all.slice(0, EDGE).map(as('top'))
    case 'bottom': return all.slice(-EDGE).map(as('bottom'))
    case 'both': return [...all.slice(0, EDGE).map(as('top')), ...all.slice(EDGE).slice(-EDGE).map(as('bottom'))]
  }
}
