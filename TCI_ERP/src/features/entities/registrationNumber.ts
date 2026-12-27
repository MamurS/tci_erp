/** How long a tax number is in the countries whose payments and registers we
 * read by it. A hint beside the field, never a refusal: a foreign branch or a
 * sole trader may hold another kind of number. */

const DIGITS: Record<string, readonly number[]> = {
  /** STIR of a company; 14 digits is a person's PINFL. */
  UZ: [9, 14],
  /** BIN. */
  KZ: [12],
}

/** The i18n key of the hint, or null when the number looks right. */
export function registrationNumberHint(country: string | null, number: string): string | null {
  const wanted = country ? DIGITS[country] : undefined
  const text = number.trim()
  if (!wanted || !text) return null
  return /^\d+$/.test(text) && wanted.includes(text.length) ? null : `entities.numberHint.${country}`
}
