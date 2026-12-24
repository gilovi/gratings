import type { Row } from '../shared/types'

/** The ways a card can travel when its student's rank changes. */
export const RISES = ['launch', 'rocket', 'somersault', 'hops', 'lightning'] as const
export const FALLS = ['drop', 'leaf', 'balloon', 'stairs'] as const
export type Rise = (typeof RISES)[number]
export type Fall = (typeof FALLS)[number]

/** Draws at random like cards from a deck: all of them come up before any repeats, and never one twice in a row. */
export function shuffled<T>(items: readonly T[], random = Math.random): () => T {
  let deck: T[] = []
  let last: T | undefined
  return () => {
    if (!deck.length) {
      deck = [...items]
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [deck[i], deck[j]] = [deck[j]!, deck[i]!]
      }
      // The deck is drawn from its end.
      if (deck.length > 1 && deck.at(-1) === last) deck.unshift(deck.pop()!)
    }
    return last = deck.pop()!
  }
}

export interface Overtake { winner: string; loser: string }

/** A student who gained points and now leads alone, and the leader they beat. Only drawing level does not count. */
export function overtake(before: readonly Row[], after: readonly Row[], deltas: Record<string, number>): Overtake | null {
  const first = after.filter(r => r.rank === 1)
  const winner = first.length === 1 ? first[0]! : undefined
  if (!winner || winner.points <= 0 || !((deltas[winner.id] ?? 0) > 0)) return null
  const leaders = before.filter(r => r.rank === 1 && r.points > 0)
  if (leaders.length === 1 && leaders[0]!.id === winner.id) return null
  const loser = leaders.find(r => r.id !== winner.id && after.some(a => a.id === r.id))
  // Someone who fell on their own was not beaten.
  return loser && winner.points > loser.points ? { winner: winner.id, loser: loser.id } : null
}
