import { useCallback, useState } from 'react';

/** Shared month/year selection state, defaulting to the current month. */
export function useMonthState() {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());

  const setMonthYear = useCallback((nextMonth: number, nextYear: number) => {
    setMonth(nextMonth);
    setYear(nextYear);
  }, []);

  return { month, year, setMonthYear };
}
