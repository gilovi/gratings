import type { Row } from '../shared/types'

export interface Layout {
  width: number
  height: number
  slots: Map<string, { x: number; y: number }>
  heads: { text: string; x: number; y: number }[]
}

const HEAD = 64
const MIN_ROW = 58
const MAX_ROW = 150
const TITLES = { top: '5 ראשונים', bottom: '5 אחרונים', all: '' }

/** Pixel position of every card. Columns run right to left. */
export function layout(rows: readonly Row[], w: number, h: number): Layout {
  const gapX = w * 0.025
  const groups = (['top', 'bottom', 'all'] as const).map(g => ({ g, rows: rows.filter(r => r.group === g) })).filter(x => x.rows.length)
  const edge = groups.some(x => x.g !== 'all')
  const top = edge ? HEAD : 0
  const columns: { title: string; rows: Row[] }[] = []

  if (edge) for (const { g, rows } of groups) columns.push({ title: TITLES[g], rows })
  else {
    const count = Math.max(1, Math.ceil(rows.length / Math.max(1, Math.floor(h / MIN_ROW))))
    const per = Math.ceil(rows.length / count)
    for (let i = 0; i < count; i++) columns.push({ title: '', rows: rows.slice(i * per, (i + 1) * per) })
  }

  const n = columns.length || 1
  const width = Math.min((w - gapX * (n - 1)) / n, 1100)
  const left = (w - (width * n + gapX * (n - 1))) / 2
  const longest = Math.max(edge ? 5 : 1, ...columns.map(c => c.rows.length))
  const pitch = Math.min((h - top) / longest, MAX_ROW)
  const gapY = pitch * 0.12

  const slots: Layout['slots'] = new Map()
  const heads: Layout['heads'] = []
  columns.forEach((c, i) => {
    const x = left + (n - 1 - i) * (width + gapX)
    if (c.title) heads.push({ text: c.title, x, y: 0 })
    c.rows.forEach((r, j) => slots.set(r.id, { x, y: top + j * pitch }))
  })
  return { width, height: pitch - gapY, slots, heads }
}
