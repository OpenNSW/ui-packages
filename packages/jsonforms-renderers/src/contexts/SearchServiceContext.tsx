import { useMemo, type ReactNode } from 'react'
import { SearchServiceContext, type SearchServiceRegistry } from './searchServices'

export function SearchServiceProvider({
  children,
  services,
}: {
  children: ReactNode
  services: SearchServiceRegistry
}) {
  const value = useMemo(() => services, [services]) // memoized by reference — pass a stable object (module-scope const or useMemo) to avoid re-rendering all controls on every render
  return <SearchServiceContext.Provider value={value}>{children}</SearchServiceContext.Provider>
}
