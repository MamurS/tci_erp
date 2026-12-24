/** The version of the approved TCI template — printed in every page's legal
 * line and stored with an offer's parameters. Its own module, so screens that
 * only stamp it (params.ts) do not pull the template's words into their
 * bundle. Bump it when the words or the design change (tci.test.ts pins
 * both). 12/26: the document redesigned, the words
 * unchanged. 12/26-2: a liability multiple names the minimum premium. */
export const TCI_BROCHURE_VERSION = 'TCI 12/26-2'
