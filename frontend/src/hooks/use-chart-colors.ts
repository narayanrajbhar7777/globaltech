import { useCallback, useEffect, useState } from 'react';

/** One colour per dashboard chart, chosen by the user and kept per browser. */
export interface ChartColors {
  salary: string;
  attendance: string;
  advances: string;
}

export type ChartKey = keyof ChartColors;

/** Defaults mirror the tile tones: primary blue, success green, warning amber. */
export const DEFAULT_CHART_COLORS: ChartColors = {
  salary: '#3b82f6',
  attendance: '#22c55e',
  advances: '#f59e0b',
};

export const CHART_COLOR_LABELS: Record<ChartKey, string> = {
  salary: 'Net salary by month',
  attendance: 'Employees present',
  advances: 'Advance amounts',
};

/** A spread of hues that stay legible on both the light and dark surfaces. */
export const CHART_COLOR_PRESETS = [
  '#3b82f6',
  '#22c55e',
  '#f59e0b',
  '#ef4444',
  '#a855f7',
  '#06b6d4',
  '#ec4899',
  '#64748b',
];

const STORAGE_KEY = 'ems-chart-colors';
const HEX = /^#[0-9a-f]{6}$/i;

function read(): ChartColors {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CHART_COLORS;
    const parsed = JSON.parse(raw) as Partial<ChartColors>;
    // Anything unrecognised falls back rather than painting an invalid colour.
    return {
      salary: HEX.test(parsed.salary ?? '') ? parsed.salary! : DEFAULT_CHART_COLORS.salary,
      attendance: HEX.test(parsed.attendance ?? '')
        ? parsed.attendance!
        : DEFAULT_CHART_COLORS.attendance,
      advances: HEX.test(parsed.advances ?? '') ? parsed.advances! : DEFAULT_CHART_COLORS.advances,
    };
  } catch {
    return DEFAULT_CHART_COLORS;
  }
}

/**
 * Chart colours with their own localStorage entry, so a reload keeps whatever
 * the user picked without involving the backend.
 */
export function useChartColors() {
  const [colors, setColors] = useState<ChartColors>(read);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(colors));
    } catch {
      /* storage disabled — the choice just does not survive a reload */
    }
  }, [colors]);

  const setColor = useCallback((key: ChartKey, value: string) => {
    setColors((current) => ({ ...current, [key]: value }));
  }, []);

  const reset = useCallback(() => setColors(DEFAULT_CHART_COLORS), []);

  return { colors, setColor, reset };
}
