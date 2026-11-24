import React from 'react';
import { Check, HelpCircle, Pencil, Waves, Clock, Minus } from 'lucide-react';
import type { FactTag, PartState } from '../domain/types';

/**
 * SRS Ch. 40 fixed semantic fact-tag indicators:
 * Always paired with icon + text label (never color alone), rendered as clean unboxed inline typography.
 */
export function FactTagLabel({ tag }: { tag: FactTag }) {
  if (tag === 'verified') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#167A4D] whitespace-nowrap">
        <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
        Verified
      </span>
    );
  }
  if (tag === 'self_reported') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5F5E78] whitespace-nowrap">
        <Pencil className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        Self-reported
      </span>
    );
  }
  if (tag === 'estimated') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A5A00] whitespace-nowrap">
        <Waves className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        Estimated
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C22F2F] whitespace-nowrap">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
      Missing
    </span>
  );
}

export function PartStateLabel({ state }: { state: PartState }) {
  if (state === 'proven') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#167A4D] whitespace-nowrap">
        <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
        Proven
      </span>
    );
  }
  if (state === 'claimed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5F5E78] whitespace-nowrap">
        <Pencil className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        Claimed
      </span>
    );
  }
  if (state === 'expired') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A5A00] whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        Expired
      </span>
    );
  }
  if (state === 'not_for_us') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#55547A] whitespace-nowrap">
        <Minus className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        Not for us
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C22F2F] whitespace-nowrap">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
      Missing
    </span>
  );
}
