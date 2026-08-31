import { useEffect, useState } from 'react';

/** Subscribes to a CSS media query. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const list = window.matchMedia(query);
    const handler = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(list.matches);
    list.addEventListener('change', handler);
    return () => list.removeEventListener('change', handler);
  }, [query]);

  return matches;
}

/**
 * True below Tailwind's `md` breakpoint (768px).
 * Pages use this to swap wide data tables for a stacked card list, so a phone
 * never has to scroll a table sideways to read a record.
 */
export function useIsMobile(): boolean {
  return useMediaQuery('(max-width: 767px)');
}
