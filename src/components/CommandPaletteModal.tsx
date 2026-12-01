import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  CornerDownLeft,
  Layers,
  PanelLeft,
  Plug,
  Plus,
  Search,
  UserCog,
  X,
} from 'lucide-react';
import { NAV_TAB_ICONS } from './navIcons';
import {
  filterAndGroupCommandEntries,
  type CommandActionKind,
  type CommandEntry,
} from '../domain/navigation';

interface CommandPaletteModalProps {
  open: boolean;
  entries: CommandEntry[];
  onClose: () => void;
  onExecute: (action: CommandActionKind) => void;
}

export function CommandPaletteModal({
  open,
  entries,
  onClose,
  onExecute,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const groups = useMemo(
    () => filterAndGroupCommandEntries(entries, query),
    [entries, query]
  );

  const flatEntries = useMemo(
    () => groups.flatMap((group) => group.items),
    [groups]
  );

  // Reset search & focus input whenever palette opens
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  // Keep activeIndex in bounds when query changes
  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // Scroll highlighted option into view during keyboard navigation
  useEffect(() => {
    if (!open) return;
    const node = itemRefs.current[activeIndex];
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatEntries.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatEntries.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatEntries.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatEntries.length) % flatEntries.length);
      }
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      if (flatEntries.length > 0) {
        setActiveIndex(flatEntries.length - 1);
      }
      return;
    }
    if (e.key === 'Enter') {
      const target = flatEntries[activeIndex];
      if (target) {
        e.preventDefault();
        onExecute(target.action);
        onClose();
      }
    }
  };

  const renderEntryIcon = (entry: CommandEntry, highlighted: boolean) => {
    const iconTone = highlighted ? 'text-[#1B1464]' : 'text-[#55547A]';
    if (entry.group === 'recent') {
      return <Clock className={`w-4 h-4 shrink-0 ${iconTone}`} aria-hidden="true" />;
    }
    if (entry.group === 'workspaces') {
      return <Layers className={`w-4 h-4 shrink-0 ${iconTone}`} aria-hidden="true" />;
    }
    if (entry.group === 'connectors') {
      return <Plug className={`w-4 h-4 shrink-0 ${iconTone}`} aria-hidden="true" />;
    }
    if (entry.action.type === 'new_brand') {
      return <Plus className={`w-4 h-4 shrink-0 ${iconTone}`} aria-hidden="true" />;
    }
    if (entry.action.type === 'toggle_sidebar') {
      return <PanelLeft className={`w-4 h-4 shrink-0 ${iconTone}`} aria-hidden="true" />;
    }
    if (entry.action.type === 'switch_role') {
      return <UserCog className={`w-4 h-4 shrink-0 ${iconTone}`} aria-hidden="true" />;
    }
    if (entry.tabId) {
      const TabIcon = NAV_TAB_ICONS[entry.tabId];
      return <TabIcon className={`w-4 h-4 shrink-0 ${iconTone}`} aria-hidden="true" />;
    }
    return <Search className={`w-4 h-4 shrink-0 ${iconTone}`} aria-hidden="true" />;
  };

  let runningFlatIdx = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] sm:pt-[13vh] px-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onKeyDown={handleKeyDown}
    >
      {/* Backdrop */}
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close command palette"
        onClick={onClose}
        className="fixed inset-0 bg-[#17163F]/45 backdrop-blur-[2px]"
      />

      {/* Dialog Surface */}
      <div className="relative z-10 w-full max-w-[600px] bg-white rounded-xl border border-[#D9D9E7] shadow-2xl overflow-hidden flex flex-col">
        {/* Search Input Row */}
        <div className="flex items-center gap-3 px-4 h-14 border-b border-[#ECECF5]">
          <Search className="w-4 h-4 text-[#55547A] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-autocomplete="list"
            aria-label="Search pages, brands, connectors, and actions"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page, brand, connector, or action..."
            className="flex-1 min-w-0 bg-transparent text-sm text-[#17163F] placeholder:text-[#7A799B] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search query"
              className="p-1 rounded-md text-[#7A799B] hover:text-[#17163F] hover:bg-[#F5F5FA]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="px-2 py-1 text-[11px] font-mono text-[#55547A] border border-[#D9D9E7] rounded-md hover:bg-[#F5F5FA] shrink-0"
          >
            Esc
          </button>
        </div>

        {/* Grouped Command List */}
        <div
          id="command-palette-listbox"
          role="listbox"
          aria-label="Command results"
          className="max-h-[420px] overflow-y-auto py-2 divide-y divide-[#F0F0F7]"
        >
          {groups.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#17163F]">
                No matches for &ldquo;{query.trim()}&rdquo;
              </p>
              <p className="text-xs text-[#55547A]">
                Try searching for a page name like Brand Map, Outside Proof, Craft, or an action like New Brand.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="inline-flex items-center px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
              >
                Clear search
              </button>
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.group} className="py-1.5 px-2">
                <p className="px-2.5 py-1.5 text-xs font-semibold text-[#7A799B]">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((entry) => {
                    runningFlatIdx += 1;
                    const idx = runningFlatIdx;
                    const highlighted = idx === activeIndex;
                    return (
                      <button
                        key={entry.id}
                        ref={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={highlighted}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          onExecute(entry.action);
                          onClose();
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left transition-colors ${
                          highlighted ? 'bg-[#F0F0FA] text-[#17163F]' : 'text-[#26254A] hover:bg-[#F7F7FC]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {renderEntryIcon(entry, highlighted)}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#17163F] truncate">
                              {entry.title}
                            </p>
                            <p className="text-xs text-[#55547A] truncate">
                              {entry.subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {entry.metaText && (
                            <span className="hidden sm:inline text-xs text-[#7A799B] whitespace-nowrap">
                              {entry.metaText}
                            </span>
                          )}
                          {entry.shortcut && (
                            <kbd className="px-1.5 py-0.5 text-[11px] font-mono text-[#55547A] bg-[#F5F5FA] border border-[#D9D9E7] rounded">
                              {entry.shortcut}
                            </kbd>
                          )}
                          {highlighted && (
                            <CornerDownLeft
                              className="w-3.5 h-3.5 text-[#1B1464]"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Minimal Keyboard Footer */}
        <div className="px-4 py-2.5 border-t border-[#ECECF5] bg-[#FAFAFD] flex items-center justify-between text-[11px] text-[#55547A]">
          <div className="flex items-center gap-2">
            <span>↑↓ Navigate</span>
            <span aria-hidden="true">·</span>
            <span>↵ Open</span>
            <span aria-hidden="true">·</span>
            <span>Esc Close</span>
          </div>
          <span className="tabular-nums">
            {flatEntries.length} {flatEntries.length === 1 ? 'result' : 'results'}
          </span>
        </div>
      </div>
    </div>
  );
}
