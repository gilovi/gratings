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
export function displayRows(students: readonly Student[], view: View, base: number): Row[] {
  const all = ranked(students).filter(s => s.points !== base)
  const top = all.filter(s => s.points > base).slice(0, EDGE)
  const bottom = all.slice(top.length).slice(-EDGE)
  const as = (group: Row['group']) => (s: Ranked): Row => ({ id: s.id, name: s.name, points: s.points, rank: s.rank, group })
  switch (view) {
    case 'all': return all.map(as('all'))
    case 'top': return top.map(as('top'))
    case 'bottom': return bottom.map(as('bottom'))
    case 'both': return [...top.map(as('top')), ...bottom.map(as('bottom'))]
  }
}
