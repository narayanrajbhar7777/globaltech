import { Check, Palette, RotateCcw, Settings } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  CHART_COLOR_LABELS,
  CHART_COLOR_PRESETS,
  type ChartColors,
  type ChartKey,
} from '@/hooks/use-chart-colors';
import { cn } from '@/lib/utils';

interface ChartSettingsDialogProps {
  colors: ChartColors;
  onChange: (key: ChartKey, value: string) => void;
  onReset: () => void;
}

const KEYS = Object.keys(CHART_COLOR_LABELS) as ChartKey[];

/** Gear button opening the per-chart colour picker. Changes apply live. */
export function ChartSettingsDialog({ colors, onChange, onReset }: ChartSettingsDialogProps) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon-sm" aria-label="Chart settings">
          <Settings className="h-4 w-4" />
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Palette className="h-4 w-4" />
            Chart colours
          </DialogTitle>
          <DialogDescription>
            Pick a colour per chart. Choices are kept in this browser.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-1">
          {KEYS.map((key) => (
            <div key={key} className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor={`chart-color-${key}`} className="text-sm">
                  {CHART_COLOR_LABELS[key]}
                </Label>
                {/* The native swatch covers anything the presets do not. */}
                <input
                  id={`chart-color-${key}`}
                  type="color"
                  value={colors[key]}
                  onChange={(event) => onChange(key, event.target.value)}
                  className="h-8 w-12 cursor-pointer rounded border border-input bg-background p-1"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CHART_COLOR_PRESETS.map((preset) => {
                  const selected = preset.toLowerCase() === colors[key].toLowerCase();
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-label={`${CHART_COLOR_LABELS[key]} — ${preset}`}
                      aria-pressed={selected}
                      onClick={() => onChange(key, preset)}
                      style={{ backgroundColor: preset }}
                      className={cn(
                        'flex h-7 w-7 items-center justify-center rounded-md transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                        selected && 'ring-2 ring-ring ring-offset-2 ring-offset-background',
                      )}
                    >
                      {selected && <Check className="h-3.5 w-3.5 text-white drop-shadow" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <DialogFooter className="sm:justify-between">
          <Button variant="outline" size="sm" onClick={onReset}>
            <RotateCcw className="h-4 w-4" />
            Reset
          </Button>
          <Button size="sm" onClick={() => setOpen(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
