/**
 * Every teacher has a separate board. The first one is called "main"; the others have a two-letter id,
 * which also starts their class codes, so a code alone tells which board to ask. The id is not a secret.
 */
export const MAIN = 'main'
export const CODE_LENGTH = 8
export const BOARD_ID = /^[A-HJKMNP-Z2-9]{2}$/

export const cleanCode = (code: string) => code.trim().toUpperCase()

/** The board a class code belongs to. */
export function boardOfCode(code: string): string {
  const clean = cleanCode(code)
  const id = clean.slice(0, 2)
  return clean.length === CODE_LENGTH + 2 && BOARD_ID.test(id) ? id : MAIN
}
