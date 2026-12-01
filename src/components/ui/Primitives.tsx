import React, { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Check, Info } from 'lucide-react';
import {
  getButtonClasses,
  getMetricToneClass,
  getNoticeClasses,
  getStatusClasses,
  type ButtonSize,
  type ButtonVariant,
  type MetricTone,
  type StatusTone,
} from './tokens';

const TAB_INDICATOR_SPRING = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 38,
  mass: 0.7,
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={getButtonClasses(variant, size, className)}
      {...props}
    />
  );
}

export interface StatusIndicatorProps {
  tone: StatusTone;
  label: string;
  showDot?: boolean;
  className?: string;
  title?: string;
  'data-testid'?: string;
  'data-status'?: string;
}

export function StatusIndicator({
  tone,
  label,
  showDot = false,
  className = '',
  title,
  'data-testid': testId,
  'data-status': dataStatus,
}: StatusIndicatorProps) {
  const styles = getStatusClasses(tone);
  return (
    <span
      data-testid={testId}
      data-status={dataStatus}
      title={title}
      className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${styles.textClass} ${className}`}
    >
      {showDot && (
        <span
          aria-hidden="true"
          className={`w-2 h-2 rounded-full ring-2 shrink-0 ${styles.dotClass} ${styles.ringClass}`}
        />
      )}
      {label}
    </span>
  );
}

export interface MetricItem {
  id: string;
  label: string;
  value: React.ReactNode;
  suffix?: string;
  sublabel?: React.ReactNode;
  tone?: MetricTone;
  valueTestId?: string;
  onClick?: () => void;
  ariaLabel?: string;
  /** Optional 0..100 progress bar rendered in bento KPI strips */
  progressPct?: number;
}

export interface MetricStripProps {
  items: MetricItem[];
  columns?: 3 | 4;
  size?: 'md' | 'lg';
  variant?: 'divided' | 'bento';
  className?: string;
}

function getProgressBarColor(tone: MetricTone): string {
  switch (tone) {
    case 'navy':
      return 'bg-[#1B1464]';
    case 'info':
      return 'bg-[#0071BC]';
    case 'success':
      return 'bg-[#167A4D]';
    case 'warning':
      return 'bg-[#B97A00]';
    case 'error':
      return 'bg-[#C22F2F]';
    default:
      return 'bg-[#55547A]';
  }
}

export function MetricStrip({
  items,
  columns = 4,
  size = 'md',
  variant = 'divided',
  className = '',
}: MetricStripProps) {
  const reduceMotion = useReducedMotion();
  const valueSizeCls = size === 'lg' ? 'text-3xl' : 'text-2xl';

  if (variant === 'bento') {
    const bentoColCls =
      columns === 3
        ? 'grid-cols-1 sm:grid-cols-3 gap-3'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3';

    return (
      <div className={`grid ${bentoColCls} tabular-nums ${className}`}>
        {items.map((item) => {
          const tone = item.tone ?? 'ink';
          const toneCls = getMetricToneClass(tone);
          const barColorCls = getProgressBarColor(tone);
          const hasBar = typeof item.progressPct === 'number';
          const pct = hasBar
            ? Math.max(0, Math.min(100, item.progressPct ?? 0)) / 100
            : 0;

          const inner = (
            <div className="flex flex-col justify-between h-full">
              <div>
                <p className="text-xs font-medium text-[#55547A]">{item.label}</p>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span
                    data-testid={item.valueTestId}
                    className={`font-display ${valueSizeCls} font-extrabold tracking-tight leading-none ${toneCls}`}
                  >
                    {item.value}
                  </span>
                  {item.suffix && (
                    <span className="text-xs font-medium text-[#7A799B]">{item.suffix}</span>
                  )}
                </div>
                {item.sublabel && (
                  <p className="mt-1.5 text-xs text-[#55547A] leading-snug">{item.sublabel}</p>
                )}
              </div>
              {hasBar && (
                <div
                  aria-hidden="true"
                  className="mt-3 h-1 w-full rounded-full bg-[#ECECF5] overflow-hidden"
                >
                  <motion.div
                    className={`h-full w-full origin-left rounded-full ${barColorCls}`}
                    initial={false}
                    animate={{ scaleX: pct }}
                    transition={
                      reduceMotion
                        ? { duration: 0 }
                        : { duration: 0.28, ease: [0.16, 1, 0.3, 1] }
                    }
                  />
                </div>
              )}
            </div>
          );

          const bentoCellClasses =
            'rounded-xl bg-[#FAFAFD] border border-[#ECECF5] px-4 py-3.5 transition-colors duration-150';

          if (item.onClick) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-label={item.ariaLabel ?? item.label}
                className={`${bentoCellClasses} text-left hover:border-[#C7C6DF] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464]`}
              >
                {inner}
              </button>
            );
          }

          return (
            <div key={item.id} className={bentoCellClasses}>
              {inner}
            </div>
          );
        })}
      </div>
    );
  }

  const colCls =
    columns === 3
      ? 'grid-cols-1 sm:grid-cols-3 gap-y-4 sm:gap-y-0 sm:divide-x'
      : 'grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 lg:gap-x-0 lg:gap-y-0 lg:divide-x';

  return (
    <div
      className={`grid ${colCls} divide-[#ECECF5] tabular-nums ${className}`}
    >
      {items.map((item, idx) => {
        const toneCls = getMetricToneClass(item.tone ?? 'ink');
        const cellPad =
          columns === 3
            ? idx === 0
              ? 'sm:pr-5'
              : idx === items.length - 1
                ? 'sm:pl-5'
                : 'sm:px-5'
            : idx === 0
              ? 'lg:pr-5'
              : idx === items.length - 1
                ? 'lg:pl-5'
                : 'lg:px-5';
        const inner = (
          <>
            <p className="text-xs font-medium text-[#55547A]">{item.label}</p>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span
                data-testid={item.valueTestId}
                className={`font-display ${valueSizeCls} font-extrabold tracking-tight leading-none ${toneCls}`}
              >
                {item.value}
              </span>
              {item.suffix && (
                <span className="text-xs font-medium text-[#7A799B]">{item.suffix}</span>
              )}
            </div>
            {item.sublabel && (
              <p className="mt-1 text-xs text-[#55547A] leading-snug">{item.sublabel}</p>
            )}
          </>
        );

        if (item.onClick) {
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-label={item.ariaLabel ?? item.label}
              className={`text-left group rounded-lg lg:rounded-none transition-colors hover:bg-[#FAFAFD] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] py-1 ${cellPad}`}
            >
              {inner}
            </button>
          );
        }

        return (
          <div key={item.id} className={`py-1 ${cellPad}`}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}

export interface UnderlineTabOption<T extends string> {
  id: T;
  label: string;
  count?: number;
  icon?: React.ComponentType<{ className?: string }>;
  testId?: string;
}

export function UnderlineTabs<T extends string>({
  tabs,
  activeId,
  onChange,
  ariaLabel,
  className = '',
}: {
  tabs: ReadonlyArray<UnderlineTabOption<T>>;
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const indicatorId = useId();
  const reduceMotion = useReducedMotion();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex items-center gap-1 overflow-x-auto border-b border-[#ECECF5] -mb-px ${className}`}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={tab.testId}
            onClick={() => onChange(tab.id)}
            className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] focus-visible:ring-inset ${
              active
                ? 'text-[#1B1464]'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            {Icon && (
              <Icon
                className={`w-3.5 h-3.5 shrink-0 transition-colors duration-150 ${
                  active ? 'text-[#1B1464]' : 'text-[#7A799B]'
                }`}
                aria-hidden="true"
              />
            )}
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`text-[11px] font-mono tabular-nums ${
                  active ? 'text-[#1B1464]/80' : 'text-[#7A799B]'
                }`}
              >
                {tab.count}
              </span>
            )}
            {active && (
              <motion.span
                layoutId={`underline-tab-${indicatorId}`}
                aria-hidden="true"
                transition={reduceMotion ? { duration: 0 } : TAB_INDICATOR_SPRING}
                className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-[#1B1464]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  testId?: string;
}

export function SegmentedControl<T extends string>({
  options,
  activeId,
  onChange,
  ariaLabel,
  roleMode = 'tablist',
  className = '',
}: {
  options: ReadonlyArray<SegmentedOption<T>>;
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  roleMode?: 'tablist' | 'group';
  className?: string;
}) {
  const indicatorId = useId();
  const reduceMotion = useReducedMotion();

  return (
    <div
      role={roleMode}
      aria-label={ariaLabel}
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F5F5FA] border border-[#ECECF5] ${className}`}
    >
      {options.map((opt) => {
        const active = opt.id === activeId;
        return (
          <button
            key={opt.id}
            type="button"
            role={roleMode === 'tablist' ? 'tab' : undefined}
            aria-selected={roleMode === 'tablist' ? active : undefined}
            aria-pressed={roleMode === 'group' ? active : undefined}
            data-testid={opt.testId}
            onClick={() => onChange(opt.id)}
            className={`relative px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] ${
              active ? 'text-[#17163F]' : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`segmented-bg-${indicatorId}`}
                aria-hidden="true"
                transition={reduceMotion ? { duration: 0 } : TAB_INDICATOR_SPRING}
                className="absolute inset-0 rounded-md bg-white shadow-xs"
              />
            )}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function InlineNotice({
  tone,
  children,
  testId,
  className = '',
}: {
  tone: Exclude<StatusTone, 'neutral'>;
  children: React.ReactNode;
  testId?: string;
  className?: string;
}) {
  const Icon =
    tone === 'success'
      ? Check
      : tone === 'error' || tone === 'warning'
        ? AlertTriangle
        : Info;

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      data-testid={testId}
      className={`${getNoticeClasses(tone)} ${className}`}
    >
      <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
