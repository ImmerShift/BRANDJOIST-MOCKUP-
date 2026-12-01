import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  kicker?: string;
  icon?: React.ReactNode;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'md' | 'lg' | 'xl';
  zIndexClass?: string;
  testId?: string;
  closeButtonTestId?: string;
  closeAriaLabel?: string;
  disableEscapeClose?: boolean;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<SheetProps['size']>, string> = {
  md: 'max-w-xl',
  lg: 'max-w-2xl',
  xl: 'max-w-3xl',
};

export function Sheet({
  open,
  onClose,
  title,
  description,
  kicker,
  icon,
  headerActions,
  footer,
  size = 'lg',
  zIndexClass = 'z-50',
  testId,
  closeButtonTestId,
  closeAriaLabel = 'Close panel',
  disableEscapeClose = false,
  children,
}: SheetProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const disableEscapeRef = useRef(disableEscapeClose);
  disableEscapeRef.current = disableEscapeClose;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useRef(`sheet-title-${Math.random().toString(36).slice(2, 8)}`).current;
  const descId = useRef(`sheet-desc-${Math.random().toString(36).slice(2, 8)}`).current;

  useEffect(() => {
    if (!open) return;
    const prevActive = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !disableEscapeRef.current) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      prevActive?.focus?.();
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className={`fixed inset-0 ${zIndexClass} flex justify-end`}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descId : undefined}
          data-testid={testId}
        >
          {/* Quiet Scrim Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 bg-[#17163F]/35 backdrop-blur-[1px]"
          />

          {/* Slide-Over Detail Panel */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={`relative w-full ${SIZE_CLASSES[size]} h-full bg-white border-l border-[#D9D9E7] shadow-2xl flex flex-col overflow-hidden`}
          >
            {/* Sticky Sheet Header */}
            <div className="flex items-start justify-between gap-4 px-5 lg:px-6 py-4 border-b border-[#ECECF5] bg-white shrink-0">
              <div className="min-w-0 space-y-0.5">
                {kicker && (
                  <p className="text-[11px] font-semibold text-[#0071BC] truncate">{kicker}</p>
                )}
                <div className="flex items-center gap-2 min-w-0">
                  {icon && <span className="shrink-0">{icon}</span>}
                  <h2
                    id={titleId}
                    className="font-display text-lg font-bold tracking-tight text-[#17163F] truncate"
                  >
                    {title}
                  </h2>
                </div>
                {description && (
                  <p id={descId} className="text-xs text-[#55547A] leading-relaxed">
                    {description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {headerActions}
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={onClose}
                  aria-label={closeAriaLabel}
                  data-testid={closeButtonTestId}
                  className="p-1.5 rounded-lg text-[#55547A] hover:text-[#17163F] hover:bg-[#F5F5FA] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 lg:px-6 py-5">{children}</div>

            {/* Optional Sticky Footer */}
            {footer && (
              <div className="px-5 lg:px-6 py-3.5 border-t border-[#ECECF5] bg-[#FAFAFD] shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
