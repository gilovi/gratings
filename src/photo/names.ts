export interface Person { first: string; last: string }

/**
 * What each student is called on the board: the first name, plus surname letters only while
 * someone else in the list or already in the class would be called the same.
 */
export function shortNames(people: readonly Person[], existing: readonly string[]): string[] {
  const tidy = people.map(p => {
    const first = p.first.trim(), last = p.last.trim()
    return first ? { first, last } : { first: last, last: '' }
  })
  const used = new Set(existing)

  return tidy.map((me, i) => {
    if (!me.first) return ''
    const rivals = [
      ...tidy.filter((other, j) => j !== i && other.first === me.first).map(o => o.last),
      ...existing.filter(name => name === me.first || name.startsWith(`${me.first} `)).map(name => name.slice(me.first.length + 1)),
    ]
    let n = 0
    while (n < me.last.length && (me.last[n - 1] === ' ' || rivals.some(last => last.startsWith(me.last.slice(0, n))))) n++
    const name = `${me.first} ${me.last.slice(0, n)}`.trim()
    let unique = name
    for (let k = 2; used.has(unique); k++) unique = `${name} ${k}`
    used.add(unique)
    return unique
  })
}
