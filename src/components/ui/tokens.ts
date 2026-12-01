export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';
export type StatusTone = 'success' | 'warning' | 'error' | 'neutral' | 'info';
export type MetricTone = 'navy' | 'ink' | 'success' | 'warning' | 'error' | 'info';

const BUTTON_BASE =
  'inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] focus-visible:ring-offset-1 disabled:opacity-45 disabled:pointer-events-none';

const BUTTON_VARIANT_MAP: Record<ButtonVariant, string> = {
  primary: 'bg-[#1B1464] text-white hover:bg-[#130e4a] border border-transparent',
  secondary:
    'bg-white text-[#17163F] border border-[#D9D9E7] hover:bg-[#F5F5FA] hover:border-[#C5C4DC]',
  ghost: 'bg-transparent text-[#55547A] border border-transparent hover:text-[#17163F] hover:bg-[#F5F5FA]',
  danger:
    'bg-white text-[#55547A] border border-[#D9D9E7] hover:text-[#C22F2F] hover:border-[#F1C6C6] hover:bg-[#FDF2F2]',
};

const BUTTON_SIZE_MAP: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-xs',
};

export function getButtonClasses(
  variant: ButtonVariant = 'secondary',
  size: ButtonSize = 'md',
  extraClass = ''
): string {
  return [BUTTON_BASE, BUTTON_VARIANT_MAP[variant], BUTTON_SIZE_MAP[size], extraClass]
    .filter(Boolean)
    .join(' ');
}

export interface StatusToneTokens {
  textClass: string;
  dotClass: string;
  ringClass: string;
}

const STATUS_TONE_MAP: Record<StatusTone, StatusToneTokens> = {
  success: {
    textClass: 'text-[#167A4D]',
    dotClass: 'bg-[#16A34A]',
    ringClass: 'ring-[#16A34A]/20',
  },
  warning: {
    textClass: 'text-[#8A5A00]',
    dotClass: 'bg-[#D97706]',
    ringClass: 'ring-[#D97706]/20',
  },
  error: {
    textClass: 'text-[#C22F2F]',
    dotClass: 'bg-[#DC2626]',
    ringClass: 'ring-[#DC2626]/20',
  },
  info: {
    textClass: 'text-[#0071BC]',
    dotClass: 'bg-[#0071BC]',
    ringClass: 'ring-[#0071BC]/20',
  },
  neutral: {
    textClass: 'text-[#55547A]',
    dotClass: 'bg-[#94A3B8]',
    ringClass: 'ring-[#94A3B8]/25',
  },
};

export function getStatusClasses(tone: StatusTone): StatusToneTokens {
  return STATUS_TONE_MAP[tone];
}

const NOTICE_TONE_MAP: Record<Exclude<StatusTone, 'neutral'>, string> = {
  success: 'bg-[#F2FBF6] border-[#C5E8D5] text-[#167A4D]',
  warning: 'bg-[#FFF9ED] border-[#F0D6A8] text-[#7A4F00]',
  error: 'bg-[#FDF4F4] border-[#F1C6C6] text-[#9E1C1C]',
  info: 'bg-[#F2F8FD] border-[#C5DFF5] text-[#005A96]',
};

export function getNoticeClasses(tone: Exclude<StatusTone, 'neutral'>): string {
  return `px-4 py-3 rounded-lg border text-xs font-medium flex items-start gap-2.5 ${NOTICE_TONE_MAP[tone]}`;
}

const METRIC_TONE_MAP: Record<MetricTone, string> = {
  navy: 'text-[#1B1464]',
  ink: 'text-[#17163F]',
  success: 'text-[#167A4D]',
  warning: 'text-[#8A5A00]',
  error: 'text-[#C22F2F]',
  info: 'text-[#0071BC]',
};

export function getMetricToneClass(tone: MetricTone = 'ink'): string {
  return METRIC_TONE_MAP[tone];
}
