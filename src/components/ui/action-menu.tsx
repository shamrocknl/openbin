import { MoreHorizontal } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';

const MenuCloseContext = createContext<() => void>(() => {});

interface ActionMenuProps {
  triggerClassName: string;
  triggerAriaLabel?: string;
  menuClassName?: string;
  children: React.ReactNode;
}

export function ActionMenu({
  triggerClassName,
  triggerAriaLabel = 'Actions',
  menuClassName,
  children,
}: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const close = useCallback(() => {
    setOpen(false);
    setPos(null);
  }, []);
  // The bottom sheet is hidden from the sm breakpoint (640px) up, so the popover takes over there.
  const isMobile = useMediaQuery('(max-width: 639px)');
  // The desktop menu lives in a portal (an ancestor card with overflow hidden would clip it),
  // so close on a click outside both the trigger and the menu. Listeners exist only while open,
  // which matters in lists that render N menus (e.g. bin items). Mobile uses Dialog's own dismissal.
  useEffect(() => {
    if (!open || isMobile) return;
    function onDown(e: MouseEvent) {
      if (menuRef.current?.contains(e.target as Node)) return;
      if (ref.current?.contains(e.target as Node)) return;
      close();
    }
    document.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open, isMobile, close]);
  // Place the menu under the trigger, or above it when there is no room below.
  useLayoutEffect(() => {
    if (!open || isMobile || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const menuH = menuRef.current?.offsetHeight ?? 0;
    const below = r.bottom + 6;
    const top = below + menuH > window.innerHeight && r.top - menuH - 6 > 0 ? r.top - menuH - 6 : below;
    setPos({ top, right: Math.max(8, window.innerWidth - r.right) });
  }, [open, isMobile]);

  const trigger = (
    <button
      type="button"
      aria-label={triggerAriaLabel}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={() => setOpen((v) => !v)}
      className={triggerClassName}
    >
      <MoreHorizontal className="h-4 w-4" />
    </button>
  );

  return (
    <MenuCloseContext.Provider value={close}>
      {isMobile ? (
        <>
          {trigger}
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent
              className="sm:hidden rounded-b-none rounded-t-[var(--radius-xl)] p-0 max-h-[60vh]"
              flush
            >
              <div role="menu" className="py-1">{children}</div>
            </DialogContent>
          </Dialog>
        </>
      ) : (
        <div ref={ref} className="relative">
          {trigger}
          {open &&
            createPortal(
              <div
                ref={menuRef}
                role="menu"
                style={{ position: 'fixed', top: pos?.top ?? 0, right: pos?.right ?? 0, visibility: pos ? 'visible' : 'hidden' }}
                className={cn('z-50 rounded-[var(--radius-md)] flat-popover overflow-hidden py-1', menuClassName)}
              >
                {children}
              </div>,
              document.body,
            )}
        </div>
      )}
    </MenuCloseContext.Provider>
  );
}

export function MenuItem({
  icon: Icon, label, onClick, destructive,
}: { icon: React.ElementType; label: string; onClick?: () => void; destructive?: boolean }) {
  const close = useContext(MenuCloseContext);
  return (
    <button
      type="button"
      role="menuitem"
      onClick={() => { close(); onClick?.(); }}
      className={cn(
        'w-full px-3 py-2 flex items-center gap-2 text-left text-[13px] hover:bg-[var(--bg-active)]',
        destructive ? 'text-[var(--destructive)]' : 'text-[var(--text-primary)]',
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="flex-1">{label}</span>
    </button>
  );
}

export function MenuDivider() {
  return <div className="my-1 h-px bg-[var(--border-subtle)]" />;
}
