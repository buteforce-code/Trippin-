import { createContext } from 'react'

/** Where sheets open: MobileFrame's frame, so a sheet covers the bottom bar whichever screen renders it. */
export const SheetHost = createContext<HTMLElement | null>(null)
