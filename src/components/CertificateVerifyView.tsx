import React from 'react';
import { ArrowLeft, Award, CheckCircle2, XCircle } from 'lucide-react';
import { BrandJoistLogo } from './BrandJoistLogo';
import type { AcademyCertificate } from '../domain/types';

interface CertificateVerifyViewProps {
  certificate: AcademyCertificate | null;
  queriedCode?: string;
  onExit: () => void;
}

export function CertificateVerifyView({
  certificate,
  queriedCode,
  onExit,
}: CertificateVerifyViewProps) {
  return (
    <div className="min-h-screen bg-[#F5F5FA] text-[#26254A] flex flex-col">
      <header className="bg-white border-b border-[#D9D9E7]">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <BrandJoistLogo size="sm" />
          <span className="text-xs font-semibold text-[#55547A]">
            Public Academy Certificate Check
          </span>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Workspace
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        {certificate ? (
          <section className="bg-white border border-[#D9D9E7] rounded-xl max-w-2xl w-full p-8 space-y-6">
            <div className="flex items-center justify-between gap-3 border-b border-[#ECECF5] pb-4">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#167A4D]">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                Verified BrandJoist Academy Certificate
              </div>
              <span className="font-mono text-xs font-bold text-[#1B1464]">
                {certificate.code}
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-[#55547A]">This confirms that</p>
              <h1 className="font-display text-3xl font-extrabold text-[#17163F]">
                {certificate.holderName}
              </h1>
              <p className="text-sm text-[#26254A]">
                passed the BrandJoist Immersive Brand Experience (IBE) Academy test for:
              </p>
              <p className="font-display text-lg font-bold text-[#1B1464] inline-flex items-center gap-2 pt-1">
                <Award className="w-5 h-5 text-[#FBB03B]" aria-hidden="true" />
                {certificate.courseTitle}
              </p>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[#ECECF5] text-xs">
              <div>
                <dt className="text-[#55547A]">Track</dt>
                <dd className="font-bold text-[#17163F] capitalize mt-0.5">{certificate.track}</dd>
              </div>
              <div>
                <dt className="text-[#55547A]">Brand Type</dt>
                <dd className="font-bold text-[#17163F] capitalize mt-0.5">
                  {certificate.brandType.replace('_', ' ')}
                </dd>
              </div>
              <div>
                <dt className="text-[#55547A]">Test Score</dt>
                <dd className="font-mono font-bold text-[#167A4D] mt-0.5">
                  {certificate.scoreCorrect}/{certificate.totalQuestions}
                </dd>
              </div>
              <div>
                <dt className="text-[#55547A]">Issued</dt>
                <dd className="font-mono font-bold text-[#17163F] mt-0.5">
                  {certificate.issuedAt}
                </dd>
              </div>
            </dl>

            <p className="text-[11px] text-[#55547A] pt-2 border-t border-[#ECECF5]">
              Issued by BrandJoist Academy (IBE method). This certificate verifies mastery of the stated pillar lesson and does not constitute legal certification.
            </p>
          </section>
        ) : (
          <section className="bg-white border border-[#D9D9E7] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-[#C22F2F]">
              <XCircle className="w-5 h-5" aria-hidden="true" />
              Certificate not found
            </div>
            <p className="text-sm text-[#55547A]">
              {queriedCode
                ? `The certificate number "${queriedCode}" could not be verified in the BrandJoist Academy registry.`
                : 'This certificate verification link is invalid or incomplete.'}
            </p>
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
            >
              Open BrandJoist
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
