import type { LucideIcon } from 'lucide-react';
import { ArrowRightLeft, ChevronLeft, ChevronRight, Copy, Loader2, Lock, MoreHorizontal, Package, PackageX, Palette, Pin, Printer, Share2, Sparkles, Trash2, UserRound, Wand2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { useCreditCostLabel, visionWeight } from '@/lib/aiCreditCost';
import { useTerminology } from '@/lib/terminology';
import { useClickOutside } from '@/lib/useClickOutside';
import { useMenuKeyboard } from '@/lib/useMenuKeyboard';
import { usePopover } from '@/lib/usePopover';
import { cn, focusRing } from '@/lib/utils';
import type { Bin, Location } from '@/types';
import { BinTitle } from './BinTitle';

interface BinDetailToolbarProps {
  bin: Bin;
  canEdit: boolean;
  canPin: boolean;
  canDelete: boolean;
  binIcon: LucideIcon;
  showAiButton: boolean;
  isAnalyzing: boolean;
  isReanalysis: boolean;
  /** Used to surface the (variable) AI credit cost in the Analyze tooltip. */
  analyzePhotoCount: number;
  otherLocations: Location[];
  onClose: () => void;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  hasBinListContext: boolean;
  onAnalyze: () => void;
  onTogglePin: () => void;
  onCustomize: () => void;
  onPrint: () => void;
  onDuplicate: () => void;
  onMove: () => void;
  /** Check out to a person, or take the bin back when it is lent out */
  onLend?: () => void;
  onDelete: () => void;
  onShare?: () => void;
  showShareButton: boolean;
  onSaveName: (name: string) => void;
  nameSaved: boolean;
  /** Fill the display name from the bin's contents (AI or first items). */
  onGenerateName?: () => void;
  isGeneratingName?: boolean;
  /** Toggle active / inactive (folded). Omit to hide the menu entry. */
  onToggleStatus?: () => void;
}

export function BinDetailToolbar({
  bin,
  canEdit,
  canPin,
  canDelete,
  binIcon: BinIcon,
  showAiButton,
  isAnalyzing,
  isReanalysis,
  analyzePhotoCount,
  otherLocations,
  onClose,
  onPrev,
  onNext,
  hasBinListContext,
  onAnalyze,
  onTogglePin,
  onCustomize,
  onPrint,
  onDuplicate,
  onMove,
  onLend,
  onDelete,
  onShare,
  showShareButton,
  onSaveName,
  nameSaved,
  onGenerateName,
  isGeneratingName,
  onToggleStatus,
}: BinDetailToolbarProps) {
  const t = useTerminology();
  const { visible, animating, close, toggle } = usePopover();
  const wrapperRef = useRef<HTMLDivElement>(null);
  useClickOutside(wrapperRef, close);
  const { menuRef, onKeyDown: menuKeyDown } = useMenuKeyboard(visible, close);
  const aiCost = visionWeight(analyzePhotoCount);
  const aiBaseLabel = isReanalysis ? 'Reanalyze with AI' : 'Analyze with AI';
  const { label: aiTipLabel, compactSuffix: aiMobileSuffix } = useCreditCostLabel(aiBaseLabel, aiCost);

  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState(bin.name);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync name from bin prop
  const prevName = useRef(bin.name);
  if (bin.name !== prevName.current) {
    prevName.current = bin.name;
    if (!editingName) setNameValue(bin.name);
  }

  useEffect(() => {
    if (editingName) inputRef.current?.select();
  }, [editingName]);

  function commitName() {
    setEditingName(false);
    const trimmed = nameValue.trim();
    // The display name is optional — clearing it is a valid edit.
    if (trimmed !== bin.name) {
      onSaveName(trimmed);
    } else {
      setNameValue(bin.name);
    }
  }

  const menuItemBase = 'w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-[14px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors duration-150';

  function handleItem(action: () => void) {
    close();
    action();
  }

  return (
    <div className="flex items-center gap-0.5 lg:gap-2" data-tour="bin-toolbar">
      {/* Desktop: nav arrows */}
      {hasBinListContext && (
        <div className="hidden lg:flex gap-1.5 shrink-0">
          <Tooltip content="Previous" side="bottom">
            <Button variant="ghost" size="icon" onClick={onPrev ?? undefined} disabled={!onPrev} aria-label="Previous bin">
              <ChevronLeft className="h-[18px] w-[18px]" />
            </Button>
          </Tooltip>
          <Tooltip content="Next" side="bottom">
            <Button variant="ghost" size="icon" onClick={onNext ?? undefined} disabled={!onNext} aria-label="Next bin">
              <ChevronRight className="h-[18px] w-[18px]" />
            </Button>
          </Tooltip>
        </div>
      )}

      <div className="min-w-0 flex-1 flex lg:justify-center items-center gap-2">
        {editingName ? (
          <div className="flex items-baseline gap-2 w-full min-w-0">
          <span className="font-mono tracking-[0.06em] text-[17px] font-semibold text-[var(--text-primary)] shrink-0">{bin.short_code}</span>
          <input
            ref={inputRef}
            value={nameValue}
            onChange={(e) => setNameValue(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); commitName(); }
              if (e.key === 'Escape') { e.preventDefault(); setNameValue(bin.name); setEditingName(false); }
            }}
            aria-label="Name"
            className="w-full min-w-0 bg-transparent text-[17px] font-semibold text-[var(--text-primary)] leading-tight border-b border-b-[var(--accent)] outline-none focus-visible:border-b-2 placeholder:text-[var(--text-tertiary)] placeholder:font-normal p-0"
            placeholder="Add a name"
          />
          </div>
        ) : (
          <h1 className={cn('m-0 min-w-0 text-[17px] font-semibold leading-tight', nameSaved && 'animate-save-flash')}>
            {(() => {
              const inner = (
                <>
                  <BinIcon className="hidden lg:block h-5 w-5 text-[var(--text-secondary)] shrink-0" />
                  <span className="text-[17px] text-[var(--text-primary)] truncate min-w-0"><BinTitle bin={bin} /></span>
                  {bin.visibility === 'private' && (
                    <Lock className="h-3.5 w-3.5 text-[var(--text-tertiary)] shrink-0" aria-label="Private" />
                  )}
                </>
              );
              return canEdit ? (
                <button
                  type="button"
                  onClick={() => { setNameValue(bin.name); setEditingName(true); }}
                  className={cn(
                    'row-tight min-w-0 w-full cursor-text text-left bg-transparent outline-none rounded-[var(--radius-xs)] font-semibold',
                    focusRing,
                  )}
                  aria-label={bin.name ? `Edit name: ${bin.name}` : `Add a name for ${bin.short_code}`}
                >
                  {inner}
                </button>
              ) : (
                <span className="row-tight min-w-0">{inner}</span>
              );
            })()}
          </h1>
        )}
      </div>

      <div className="flex gap-0.5 lg:gap-1.5 shrink-0">
        {/* Desktop-only action buttons */}
        <div className="hidden lg:flex gap-1.5">
          {showAiButton && (
            <Tooltip content={aiTipLabel} side="bottom">
              <Button size="icon" onClick={onAnalyze} disabled={isAnalyzing} aria-label={aiTipLabel} variant="ghost">
                {isAnalyzing ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <Sparkles className="h-[18px] w-[18px]" />}
              </Button>
            </Tooltip>
          )}
          {canPin && (
            <Tooltip content={bin.is_pinned ? 'Unpin' : 'Pin'} side="bottom">
              <Button variant="ghost" size="icon" onClick={onTogglePin} aria-label={bin.is_pinned ? `Unpin ${t.bin}` : `Pin ${t.bin}`}>
                <Pin className="h-[18px] w-[18px]" fill={bin.is_pinned ? 'currentColor' : 'none'} />
              </Button>
            </Tooltip>
          )}
          {canEdit && (
            <Tooltip content="Customize appearance" side="bottom">
              <Button variant="ghost" size="icon" onClick={onCustomize} aria-label="Customize appearance">
                <Palette className="h-[18px] w-[18px]" />
              </Button>
            </Tooltip>
          )}
        </div>

        {/* More menu */}
        <div className="relative" ref={wrapperRef}>
          <Tooltip content="More" side="bottom">
            <Button variant="ghost" size="icon" onClick={toggle} aria-label="More actions">
              <MoreHorizontal className="h-[18px] w-[18px]" />
            </Button>
          </Tooltip>
          {visible && (
            <div
              ref={menuRef}
              role="menu"
              onKeyDown={menuKeyDown}
              className={cn(
                animating === 'exit' ? 'animate-popover-exit' : 'animate-popover-enter',
                'absolute right-0 top-full mt-1.5 z-50 min-w-[180px] rounded-[var(--radius-lg)] flat-popover overflow-hidden',
              )}
            >
              {/* Mobile-only: AI, Pin */}
              {showAiButton && (
                <button type="button" role="menuitem" className={cn(menuItemBase, 'lg:hidden disabled:opacity-40 justify-between')} onClick={() => handleItem(onAnalyze)} disabled={isAnalyzing}>
                  <span className="row-tight">
                    {isAnalyzing ? <Loader2 className="h-4 w-4 text-[var(--text-tertiary)] animate-spin" /> : <Sparkles className="h-4 w-4 text-[var(--text-tertiary)]" />}
                    {aiBaseLabel}
                  </span>
                  <span className="text-xs text-[var(--text-tertiary)]">{aiCost}c{aiMobileSuffix}</span>
                </button>
              )}
              {canPin && (
                <button type="button" role="menuitem" className={cn(menuItemBase, 'lg:hidden')} onClick={() => handleItem(onTogglePin)}>
                  <Pin className="h-4 w-4 text-[var(--text-tertiary)]" fill={bin.is_pinned ? 'currentColor' : 'none'} />
                  {bin.is_pinned ? 'Unpin' : 'Pin'}
                </button>
              )}
              {canEdit && (
                <button type="button" role="menuitem" className={cn(menuItemBase, 'lg:hidden')} onClick={() => handleItem(onCustomize)}>
                  <Palette className="h-4 w-4 text-[var(--text-tertiary)]" />
                  Customize appearance
                </button>
              )}
              {(showAiButton || canPin || canEdit) && <div className="lg:hidden my-1 border-t border-[var(--border-flat)]" />}
              {canEdit && onGenerateName && (
                <button type="button" role="menuitem" className={cn(menuItemBase, 'disabled:opacity-40')} onClick={() => handleItem(onGenerateName)} disabled={isGeneratingName || bin.items.length === 0}>
                  {isGeneratingName ? <Loader2 className="h-4 w-4 text-[var(--text-tertiary)] animate-spin" /> : <Wand2 className="h-4 w-4 text-[var(--text-tertiary)]" />}
                  Name from contents
                </button>
              )}
              {onToggleStatus && (
                <button type="button" role="menuitem" className={menuItemBase} onClick={() => handleItem(onToggleStatus)}>
                  {bin.status === 'inactive'
                    ? <Package className="h-4 w-4 text-[var(--text-tertiary)]" />
                    : <PackageX className="h-4 w-4 text-[var(--text-tertiary)]" />}
                  {bin.status === 'inactive' ? 'Mark as active' : 'Mark as inactive'}
                </button>
              )}
              {canEdit && (onGenerateName || onToggleStatus) && <div className="my-1 border-t border-[var(--border-flat)]" />}
              <button type="button" role="menuitem" className={menuItemBase} onClick={() => handleItem(onPrint)}>
                <Printer className="h-4 w-4 text-[var(--text-tertiary)]" />
                Print label
              </button>
              {canEdit && (
                <button type="button" role="menuitem" className={menuItemBase} onClick={() => handleItem(onDuplicate)}>
                  <Copy className="h-4 w-4 text-[var(--text-tertiary)]" />
                  Duplicate
                </button>
              )}
              {canEdit && otherLocations.length > 0 && (
                <button type="button" role="menuitem" className={menuItemBase} onClick={() => handleItem(onMove)}>
                  <ArrowRightLeft className="h-4 w-4 text-[var(--text-tertiary)]" />
                  Move
                </button>
              )}
              {canEdit && onLend && (
                <button type="button" role="menuitem" className={menuItemBase} onClick={() => handleItem(onLend)}>
                  <UserRound className="h-4 w-4 text-[var(--text-tertiary)]" />
                  {bin.checked_out_to ? 'Returned by person' : 'Check out to a person'}
                </button>
              )}
              {showShareButton && onShare && (
                <button type="button" role="menuitem" className={menuItemBase} onClick={() => handleItem(onShare)}>
                  <Share2 className="h-4 w-4 text-[var(--text-tertiary)]" />
                  Share
                </button>
              )}
              {canDelete && (
                <>
                  <div className="my-1 border-t border-[var(--border-flat)]" />
                  <button type="button" role="menuitem" className={cn(menuItemBase, 'text-[var(--destructive)]')} onClick={() => handleItem(onDelete)}>
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Close */}
        <Tooltip content="Close" side="bottom">
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close" className="bg-[var(--bg-input)]">
            <X className="h-[18px] w-[18px]" />
          </Button>
        </Tooltip>
      </div>
    </div>
  );
}
