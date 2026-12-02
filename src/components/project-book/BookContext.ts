import { createContext, useContext } from 'react'

export interface BookApi {
  /** Turn (with animation) to a page index. */
  goTo: (page: number) => void
  next: () => void
  prev: () => void
}

export const BookContext = createContext<BookApi>({ goTo: () => {}, next: () => {}, prev: () => {} })

export const useBook = () => useContext(BookContext)
