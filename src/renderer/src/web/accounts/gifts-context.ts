import { createContext, useContext } from 'react'

// Whether giving a setup to a person is switched on (the server says so in its status). Off to start with: then the page is exactly the original's.
export const GiftsOnContext = createContext(false)
export const useGiftsOn = () => useContext(GiftsOnContext)

/** Where another person can open this page: the one the owner opened it on if it is a name the server lists, else the first listed name. None: only this computer's own address is known. */
export type GiftAddress = { opened: string | null; known: string[] }
export const GiftAddressContext = createContext<GiftAddress | null>(null)

export function giftAddressOf(address: GiftAddress | null): string | null {
  return address?.opened ?? address?.known[0] ?? null
}
export const useGiftAddress = () => giftAddressOf(useContext(GiftAddressContext))
