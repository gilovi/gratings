import { describe, expect, it } from 'vitest'
import { boardOfCode } from './boards'

describe('boardOfCode', () => {
  it('sends the short codes from before there were several teachers to the main board', () => {
    expect(boardOfCode('ABCDEFGH')).toBe('main')
  })
  it('reads the board from the start of a long code, however it was typed', () => {
    expect(boardOfCode('K7ABCDEFGH')).toBe('K7')
    expect(boardOfCode(' k7abcdefgh ')).toBe('K7')
  })
  it('sends anything else to the main board, which refuses it', () => {
    for (const code of ['', 'K7', '..ABCDEFGH', 'K7ABCDEFGHJ']) expect(boardOfCode(code)).toBe('main')
  })
})
