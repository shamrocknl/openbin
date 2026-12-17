import { Check, ChevronDown, LayoutGrid, RectangleHorizontal, RectangleVertical } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { OptionGroup } from '@/components/ui/option-group';
import { cn } from '@/lib/utils';
import { DYMO_FORMATS } from './dymoFormats';
import type { LabelFormat } from './labelFormats';

export interface DymoFormatState {
  formatKey: string;
  baseFormat: LabelFormat;
  effectiveOrientation: 'landscape' | 'portrait';
  handleFormatChange: (key: string) => void;
  toggleOrientation: () => void;
}

interface DymoFormatCardProps {
  format: DymoFormatState;
  expanded: boolean;
  onExpandedChange: (v: boolean) => void;
}

function sizeMm(fmt: LabelFormat): string {
  const long = Math.round(parseFloat(fmt.cellWidth) * 25.4);
  const short = Math.round(parseFloat(fmt.cellHeight) * 25.4);
  return `${long} × ${short} mm`;
}

export function DymoFormatCard({ format: f, expanded, onExpandedChange }: DymoFormatCardProps) {
  return (
    <Card>
      <CardContent>
        <button type="button" className="row-spread w-full" aria-expanded={expanded} onClick={() => onExpandedChange(!expanded)}>
          <div className="row">
            <LayoutGrid className="h-4 w-4 text-[var(--text-tertiary)]" />
            <Label className="text-[15px] font-semibold text-[var(--text-primary)] pointer-events-none">Label Format</Label>
            {!expanded && <span className="text-[13px] text-[var(--text-tertiary)]">({f.baseFormat.name})</span>}
          </div>
          <ChevronDown className={cn('h-5 w-5 text-[var(--text-tertiary)] transition-transform duration-200', expanded && 'rotate-180')} />
        </button>

        {expanded && (
          <>
            <div className="space-y-1 mt-3">
              {DYMO_FORMATS.map((fmt) => (
                <button
                  type="button"
                  key={fmt.key}
                  className="flex items-center gap-3 rounded-[var(--radius-sm)] px-3 py-2.5 w-full text-left hover:bg-[var(--bg-hover)] active:bg-[var(--bg-active)] transition-colors"
                  onClick={() => f.handleFormatChange(fmt.key)}
                >
                  <div
                    className={cn(
                      'h-5 w-5 shrink-0 rounded-full border-2 transition-all duration-200 flex items-center justify-center',
                      f.formatKey === fmt.key ? 'bg-[var(--accent)] border-[var(--accent)]' : 'border-[var(--text-tertiary)]',
                    )}
                  >
                    {f.formatKey === fmt.key && <Check className="h-3 w-3 text-[var(--text-on-accent)] animate-check-pop" strokeWidth={3} />}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[15px] text-[var(--text-primary)]">{fmt.name}</span>
                    <span className="text-[13px] text-[var(--text-tertiary)] ml-2">{sizeMm(fmt)}</span>
                  </div>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 mt-3 pt-3 border-t border-[var(--border-subtle)] px-1">
              <span className="text-[12px] text-[var(--text-secondary)] font-medium mr-2">Orientation</span>
              <OptionGroup
                options={[
                  { key: 'landscape' as const, label: 'Landscape', icon: RectangleHorizontal },
                  { key: 'portrait' as const, label: 'Portrait', icon: RectangleVertical },
                ]}
                value={f.effectiveOrientation}
                onChange={(v) => v !== f.effectiveOrientation && f.toggleOrientation()}
                renderContent={(opt) => {
                  const Icon = opt.icon;
                  return (
                    <span className="flex items-center justify-center gap-1.5">
                      {Icon && <Icon className={opt.key === 'landscape' ? 'h-4.5 w-4.5' : 'h-3.5 w-3.5'} />}
                      {opt.label}
                    </span>
                  );
                }}
              />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
