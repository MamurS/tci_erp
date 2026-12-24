import { createContext } from 'react'

/** How inverse KpiCards draw themselves on a HeroBand: `tiles` (the dashboard,
 * an object's page) or `line` — one row of figures (`detail`: with their small line) beside the title, on a
 * working screen where the list must start high (SectionPage). */
export const BandFiguresContext = createContext<'tiles' | 'line' | 'detail' | 'detail'>('tiles')
