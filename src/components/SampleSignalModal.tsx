import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Code2,
  Copy,
  Globe,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type {
  ConnectorAuthType,
  ConnectorPipeline,
  ConnectorStreamField,
} from '../domain/types';
import type { SampleSignalPayload } from '../domain/connectorHelpers';
import { humanizeConnectorError } from '../domain/plainCopy';
import {
  Button,
  InlineNotice,
  MetricStrip,
  SegmentedControl,
} from './ui/Primitives';
import { Sheet } from './ui/Sheet';
import { notify } from './ui/Toaster';

export interface SampleSignalApplyArgs {
  url: string;
  schema: ConnectorStreamField[];
  sampleRecord: Record<string, string> | null;
  rawRecords: Record<string, string>[];
  format: string;
  recordCount: number;
}

interface SampleSignalModalProps {
  open: boolean;
  connector: ConnectorPipeline;
  initialUrl: string;
  transientAuth?: {
    authType: ConnectorAuthType;
    headerName?: string;
    secret?: string;
  };
  onClose: () => void;
  onApplySampleSchema: (args: SampleSignalApplyArgs) => void;
}

const QUICK_PUBLIC_FEEDS: Array<{ label: string; url: string }> = [
  {
    label: 'Hacker News RSS (5 items)',
    url: 'https://hnrss.org/frontpage?count=5',
  },
  {
    label: 'JSONPlaceholder Reviews Sample (JSON)',
    url: 'https://jsonplaceholder.typicode.com/posts?_limit=5',
  },
];

function isPlaceholderExampleUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    return host === 'example.com' || host.endsWith('.example') || host.endsWith('.example.com');
  } catch {
    return false;
  }
}

export function SampleSignalModal({
  open,
  connector,
  initialUrl,
  transientAuth,
  onClose,
  onApplySampleSchema,
}: SampleSignalModalProps) {
  const [urlInput, setUrlInput] = useState(initialUrl || connector.endpointUrl || '');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [payload, setPayload] = useState<SampleSignalPayload | null>(null);
  const [viewMode, setViewMode] = useState<'json' | 'schema'>('json');
  const [copied, setCopied] = useState(false);
  const fetchedOnOpenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      fetchedOnOpenRef.current = null;
      return;
    }
    const startingUrl = (initialUrl || connector.endpointUrl || '').trim();
    setUrlInput(startingUrl);
    setErrorMsg(null);
    setPayload(null);
    setViewMode('json');
    setCopied(false);

    if (
      startingUrl &&
      /^https?:\/\//i.test(startingUrl) &&
      !isPlaceholderExampleUrl(startingUrl) &&
      fetchedOnOpenRef.current !== `${connector.id}:${startingUrl}`
    ) {
      fetchedOnOpenRef.current = `${connector.id}:${startingUrl}`;
      void runFetch(startingUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, connector.id, initialUrl]);

  async function runFetch(targetUrl?: string) {
    const url = (targetUrl ?? urlInput).trim();
    if (!url) {
      setErrorMsg('Enter a public https:// feed link first.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setCopied(false);
    try {
      const res = await fetch('/api/connectors/sample-signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          sourceType: connector.sourceType,
          auth: transientAuth,
        }),
      });
      const data = (await res.json()) as Partial<SampleSignalPayload> & { error?: string };
      if (!res.ok || !data.ok || typeof data.rawJsonText !== 'string') {
        setPayload(null);
        setErrorMsg(
          humanizeConnectorError(
            data.error,
            "We couldn't load a sample from that link. Check the URL and try again."
          )
        );
        return;
      }
      setPayload(data as SampleSignalPayload);
    } catch {
      setPayload(null);
      setErrorMsg("Couldn't connect right now. Check your internet connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyJson() {
    if (!payload?.rawJsonText) return;
    try {
      await navigator.clipboard.writeText(payload.rawJsonText);
      setCopied(true);
      notify.success('Sample JSON copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg('Your browser blocked copying to the clipboard.');
    }
  }

  const isPlaceholder = isPlaceholderExampleUrl(urlInput);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="lg"
      zIndexClass="z-[60]"
      testId="sample-signal-modal"
      closeButtonTestId="sample-signal-close-btn"
      closeAriaLabel="Close Sample Signal drawer"
      kicker="Live Feed Check"
      title={`Sample Signal — ${connector.name}`}
      description="Test your feed link and preview sample data before matching fields."
      icon={<Code2 className="w-4 h-4 text-[#0071BC]" aria-hidden="true" />}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-[#55547A]">
            {payload
              ? `Found ${payload.schema.length} ${payload.schema.length === 1 ? 'field' : 'fields'} ready for Field Mapping.`
              : 'Test your link first, then send the fields to Field Mapping.'}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
            <Button
              variant="primary"
              size="sm"
              data-testid="sample-signal-apply-btn"
              disabled={!payload || payload.schema.length === 0}
              onClick={() => {
                if (!payload) return;
                onApplySampleSchema({
                  url: urlInput.trim() || payload.finalUrl,
                  schema: payload.schema,
                  sampleRecord: payload.rawRecords[0] ?? null,
                  rawRecords: payload.rawRecords,
                  format: payload.format,
                  recordCount: payload.recordCount,
                });
                onClose();
              }}
            >
              Use Fields &amp; Open Mapping
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* URL bar + Fetch CTA */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runFetch();
          }}
          className="space-y-2.5"
        >
          <label
            htmlFor="sample-signal-url-input"
            className="block text-xs font-semibold text-[#17163F]"
          >
            Feed Web Address (URL)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="sample-signal-url-input"
              data-testid="sample-signal-url-input"
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://yoursite.com/feed.xml or https://yoursite.com/reviews.json"
              className="flex-1 min-w-0 rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F] focus:outline-none focus:ring-2 focus:ring-[#1B1464]/20 focus:border-[#1B1464]"
            />
            <Button
              type="submit"
              variant="primary"
              size="md"
              data-testid="sample-signal-fetch-btn"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Checking...
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Test &amp; Fetch Sample
                </>
              )}
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#55547A]">
            <span>
              Checks public web links safely using any sign-in details set on this source.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#17163F]">Quick live test:</span>
              {QUICK_PUBLIC_FEEDS.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  data-testid={`sample-signal-preset-${preset.label.toLowerCase().includes('rss') ? 'rss' : 'json'}`}
                  onClick={() => {
                    setUrlInput(preset.url);
                    void runFetch(preset.url);
                  }}
                  className="font-semibold text-[#0071BC] hover:underline"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </form>

        {/* Placeholder hint */}
        {isPlaceholder && !payload && !loading && !errorMsg && (
          <InlineNotice tone="warning">
            <div className="space-y-0.5">
              <p className="font-semibold text-[#17163F]">
                Example link detected ({urlInput})
              </p>
              <p>
                Replace this <span className="font-mono">.example</span> link with your real RSS,
                review, or JSON feed—or click a quick live test above.
              </p>
            </div>
          </InlineNotice>
        )}

        {/* Error banner */}
        {errorMsg && (
          <InlineNotice tone="error" testId="sample-signal-error">
            <div className="space-y-0.5">
              <p className="font-semibold">Couldn&apos;t reach this feed</p>
              <p>{errorMsg}</p>
            </div>
          </InlineNotice>
        )}

        {/* Loading state */}
        {loading && (
          <div className="p-8 rounded-lg bg-[#F8F8FC] flex flex-col items-center justify-center gap-2 text-center">
            <Loader2 className="w-5 h-5 text-[#1B1464] animate-spin" aria-hidden="true" />
            <p className="text-xs font-semibold text-[#17163F]">
              Connecting to your feed and reading a sample...
            </p>
            <p className="text-[11px] text-[#55547A] font-mono truncate max-w-md">{urlInput}</p>
          </div>
        )}

        {/* Fetched Payload Result */}
        {payload && !loading && (
          <div className="space-y-4" data-testid="sample-signal-result">
            {/* Unboxed Connectivity Metrics Strip */}
            <div className="py-3 border-y border-[#ECECF5]">
              <MetricStrip
                columns={4}
                items={[
                  {
                    id: 'http-status',
                    label: 'Connection',
                    value: 'Connected',
                    sublabel: 'Feed link is live',
                    tone: 'success',
                  },
                  {
                    id: 'latency',
                    label: 'Speed',
                    value: `${payload.durationMs}ms`,
                    sublabel: 'Response time',
                    tone: 'ink',
                  },
                  {
                    id: 'format',
                    label: 'Format',
                    value: payload.format.toUpperCase(),
                    sublabel: 'Auto-detected',
                    tone: 'info',
                  },
                  {
                    id: 'signals',
                    label: 'Found',
                    value: `${payload.recordCount}`,
                    suffix: `items · ${payload.schema.length} fields`,
                    tone: 'navy',
                  },
                ]}
              />
            </div>

            {/* Quiet View Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SegmentedControl
                ariaLabel="Sample view mode"
                roleMode="group"
                activeId={viewMode}
                onChange={setViewMode}
                options={[
                  { id: 'json', label: 'Sample JSON' },
                  { id: 'schema', label: `Found Fields (${payload.schema.length})` },
                ]}
              />

              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#55547A] truncate max-w-xs">
                <Globe className="w-3 h-3 shrink-0" aria-hidden="true" />
                {payload.finalUrl}
              </span>
            </div>

            {viewMode === 'json' ? (
              <div className="rounded-lg bg-[#17163F] overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#121033] border-b border-white/10">
                  <span className="text-[11px] font-mono text-[#C9C8E4]">
                    JSON · showing up to {payload.rawRecords.length} sample{' '}
                    {payload.rawRecords.length === 1 ? 'item' : 'items'}
                    {payload.truncated ? ' (trimmed)' : ''}
                  </span>
                  <button
                    type="button"
                    data-testid="sample-signal-copy-btn"
                    onClick={() => void handleCopyJson()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded bg-white/15 text-white hover:bg-white/25"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3 h-3 text-[#6EE7B7]" aria-hidden="true" />
                        Copied JSON
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        Copy JSON
                      </>
                    )}
                  </button>
                </div>
                <pre
                  data-testid="sample-signal-json-pre"
                  className="p-3.5 text-[11px] font-mono text-[#ECECF5] overflow-x-auto max-h-96 leading-relaxed"
                >
                  {payload.rawJsonText}
                </pre>
              </div>
            ) : (
              <div className="rounded-lg border border-[#ECECF5] overflow-hidden">
                {payload.schema.length === 0 ? (
                  <div className="p-4 text-xs text-[#55547A]">
                    The link connected, but we didn&apos;t find any readable items or fields.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-96">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAFAFD] border-b border-[#ECECF5] text-[#55547A]">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Feed Field</th>
                          <th className="px-3 py-2 font-semibold">Type</th>
                          <th className="px-3 py-2 font-semibold">Example Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECECF5]">
                        {payload.schema.map((field) => (
                          <tr key={field.name} className="bg-white">
                            <td className="px-3 py-2 font-mono font-semibold text-[#1B1464] whitespace-nowrap">
                              {field.name}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-[#55547A] whitespace-nowrap">
                              {field.inferredType}
                            </td>
                            <td className="px-3 py-2 text-[#17163F] max-w-sm truncate">
                              {field.sampleValue || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
