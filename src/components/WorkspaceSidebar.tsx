import React, { useEffect, useMemo } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronDown,
  ChevronRight,
  Cloud,
  LayoutGrid,
  LogIn,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { BrandJoistLogo, BrandJoistMark } from './BrandJoistLogo';
import { NAV_TAB_ICONS } from './navIcons';
import {
  getVisibleSidebarSections,
  type NavSectionId,
  type SidebarFocusMode,
  type TabId,
} from '../domain/navigation';
import type { BrandWorkspace } from '../domain/types';

interface WorkspaceSidebarProps {
  workspaces: BrandWorkspace[];
  activeWorkspace: BrandWorkspace;
  activeTab: TabId;
  user: User | null;
  authBusy: boolean;
  canToggleLocalRole: boolean;
  collapsed: boolean;
  focusMode: SidebarFocusMode;
  expandedSections: Record<NavSectionId, boolean>;
  mobileOpen: boolean;
  onToggleSection: (sectionId: NavSectionId) => void;
  onToggleFocusMode: () => void;
  onSelectTab: (tabId: TabId) => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onChangeLocalRole: (role: 'owner' | 'helper') => void;
  onSignInGoogle: () => void;
  onOpenCommandPalette: () => void;
  onCloseMobile: () => void;
}

export function WorkspaceSidebar({
  workspaces,
  activeWorkspace,
  activeTab,
  user,
  authBusy,
  canToggleLocalRole,
  collapsed,
  focusMode,
  expandedSections,
  mobileOpen,
  onToggleSection,
  onToggleFocusMode,
  onSelectTab,
  onSelectWorkspace,
  onChangeLocalRole,
  onSignInGoogle,
  onOpenCommandPalette,
  onCloseMobile,
}: WorkspaceSidebarProps) {
  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const workspaceInitial = (activeWorkspace.name.trim()[0] || 'B').toUpperCase();
  const visibleNav = useMemo(
    () => getVisibleSidebarSections(focusMode, activeTab),
    [focusMode, activeTab]
  );

  return (
    <>
      {/* Desktop Collapsible Workspace Sidebar */}
      <aside
        aria-label="Workspace sidebar"
        data-collapsed={collapsed ? 'true' : 'false'}
        data-focus-mode={focusMode}
        className={`hidden lg:flex lg:flex-col lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white border-r border-[#D9D9E7] no-print transition-[width] duration-150 ease-out ${
          collapsed ? 'lg:w-[68px]' : 'lg:w-[256px]'
        }`}
      >
        {/* Top Brand Row */}
        <div
          className={`h-16 border-b border-[#ECECF5] flex items-center shrink-0 ${
            collapsed ? 'justify-center px-2' : 'px-4'
          }`}
        >
          {collapsed ? (
            <button
              type="button"
              onClick={() => onSelectTab('map')}
              aria-label="Go to Brand Map"
              title="BrandJoist — Brand Map"
              className="w-10 h-10 rounded-lg flex items-center justify-center hover:bg-[#F5F5FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] transition-colors"
            >
              <BrandJoistMark className="w-6 h-6" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSelectTab('map')}
              className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464]"
              aria-label="Go to Brand Map"
            >
              <BrandJoistLogo size="sm" />
            </button>
          )}
        </div>

        {/* Active Brand Workspace Selector */}
        {collapsed ? (
          <div className="py-2 border-b border-[#ECECF5] flex flex-col items-center shrink-0">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label={`Active workspace: ${activeWorkspace.name}. Open command palette`}
              title={`${activeWorkspace.name} — Switch brand or jump (⌘K)`}
              className="w-9 h-9 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-sm font-display font-bold text-[#1B1464] hover:border-[#1B1464]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] transition-colors"
            >
              {workspaceInitial}
            </button>
          </div>
        ) : (
          <div className="px-4 py-3.5 border-b border-[#ECECF5] space-y-2.5 shrink-0">
            <label
              htmlFor="workspace-select"
              className="block text-xs font-semibold text-[#55547A]"
            >
              Active Brand Heart
            </label>
            <select
              id="workspace-select"
              value={activeWorkspace.id}
              onChange={(e) => onSelectWorkspace(e.target.value)}
              className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm font-semibold text-[#17163F] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} {ws.cloudSynced ? '(Cloud)' : '(Local)'}
                </option>
              ))}
            </select>

            <div className="flex items-center justify-between text-xs text-[#55547A] pt-0.5">
              <span>{canToggleLocalRole ? 'Acting as' : 'Role'}</span>
              {canToggleLocalRole ? (
                <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F5F5FA] border border-[#D9D9E7] rounded-md">
                  {(['owner', 'helper'] as const).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => onChangeLocalRole(role)}
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors ${
                        activeWorkspace.activeRole === role
                          ? 'bg-[#1B1464] text-white'
                          : 'text-[#55547A] hover:text-[#17163F]'
                      }`}
                    >
                      {role === 'owner' ? 'Owner' : 'Helper'}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="font-semibold text-[#17163F]">
                  {activeWorkspace.activeRole === 'owner' ? 'Owner (Cloud)' : 'Invited Helper'}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Navigation Sections */}
        {collapsed ? (
          <nav
            aria-label="Primary navigation"
            className="flex-1 py-2 px-2 overflow-y-auto flex flex-col items-center gap-0.5"
          >
            {visibleNav.sections.map((section, sectionIdx) => (
              <React.Fragment key={`${section.id}-${section.title}`}>
                {sectionIdx > 0 && (
                  <div
                    className="w-7 h-px bg-[#ECECF5] my-1 shrink-0"
                    role="separator"
                    aria-hidden="true"
                  />
                )}
                {section.items.map((item) => {
                  const Icon = NAV_TAB_ICONS[item.id];
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      title={`${item.label} — ${section.title}`}
                      onClick={() => onSelectTab(item.id)}
                      className={`w-9 h-8 shrink-0 flex items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] ${
                        active
                          ? 'bg-[#1B1464] text-white'
                          : 'text-[#55547A] hover:bg-[#F5F5FA] hover:text-[#17163F]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 ${active ? 'text-[#FBB03B]' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </React.Fragment>
            ))}

            <div
              className="w-7 h-px bg-[#ECECF5] my-1 shrink-0"
              role="separator"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={onToggleFocusMode}
              aria-label={
                focusMode === 'focused'
                  ? 'Show all 21 tools in sidebar'
                  : 'Switch sidebar to Focused mode'
              }
              title={
                focusMode === 'focused'
                  ? 'Show all 21 tools'
                  : 'Switch to Focused mode (8 core tools)'
              }
              className="w-9 h-8 shrink-0 flex items-center justify-center rounded-lg text-[#55547A] hover:bg-[#F5F5FA] hover:text-[#1B1464] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] transition-colors"
            >
              {focusMode === 'focused' ? (
                <LayoutGrid className="w-4 h-4" aria-hidden="true" />
              ) : (
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </nav>
        ) : (
          <nav
            aria-label="Primary navigation"
            className="flex-1 px-3 py-3 space-y-3 overflow-y-auto"
          >
            {visibleNav.sections.map((section) => {
              const isOpen =
                focusMode === 'focused' ? true : expandedSections[section.id];
              const hasActiveChild = section.items.some((i) => i.id === activeTab);
              return (
                <div key={`${section.id}-${section.title}`} className="space-y-0.5">
                  {focusMode === 'focused' ? (
                    <div className="px-2.5 py-1 flex items-center justify-between text-[11px] font-semibold text-[#55547A]">
                      <span className="truncate">{section.title}</span>
                      <span className="font-normal text-[#7A799B] tabular-nums">
                        {section.items.length}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => onToggleSection(section.id)}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] ${
                        !isOpen && hasActiveChild
                          ? 'text-[#1B1464] bg-[#F5F5FA]'
                          : 'text-[#55547A] hover:text-[#17163F] hover:bg-[#F5F5FA]/70'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0 truncate">
                        <span className="truncate">{section.title}</span>
                        <span aria-hidden="true" className="text-[#9E9DB8] font-normal">
                          ·
                        </span>
                        <span className="text-[11px] font-normal text-[#7A799B] tabular-nums">
                          {section.items.length}
                        </span>
                      </span>
                      {isOpen ? (
                        <ChevronDown
                          className="w-3.5 h-3.5 shrink-0 text-[#7A799B]"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronRight
                          className="w-3.5 h-3.5 shrink-0 text-[#7A799B]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  )}

                  {isOpen && (
                    <div className="space-y-0.5 pt-0.5">
                      {section.items.map((item) => {
                        const Icon = NAV_TAB_ICONS[item.id];
                        const active = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-current={active ? 'page' : undefined}
                            onClick={() => onSelectTab(item.id)}
                            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] ${
                              active
                                ? 'bg-[#1B1464] text-white'
                                : 'text-[#26254A] hover:bg-[#F5F5FA] hover:text-[#17163F]'
                            }`}
                          >
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                active ? 'text-[#FBB03B]' : 'text-[#55547A]'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        )}

        {/* Pinned Focus Mode / All 21 Tools Switcher (always visible above footer) */}
        {!collapsed && (
          <div className="px-3 py-2.5 border-t border-[#ECECF5] bg-white shrink-0">
            <button
              type="button"
              data-testid="sidebar-focus-toggle"
              onClick={onToggleFocusMode}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[#55547A] hover:text-[#1B1464] hover:bg-[#F5F5FA] border border-[#E5E5F0] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464]"
            >
              <span className="inline-flex items-center gap-2 min-w-0 truncate">
                {focusMode === 'focused' ? (
                  <LayoutGrid className="w-3.5 h-3.5 text-[#0071BC] shrink-0" aria-hidden="true" />
                ) : (
                  <SlidersHorizontal
                    className="w-3.5 h-3.5 text-[#0071BC] shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">
                  {focusMode === 'focused' ? 'Show all 21 tools' : 'Focused mode'}
                </span>
              </span>
              <span className="text-[11px] font-normal text-[#7A799B] tabular-nums shrink-0">
                {focusMode === 'focused' ? `+${visibleNav.hiddenToolsCount}` : '8 core'}
              </span>
            </button>
          </div>
        )}

        {/* Footer */}
        <div
          className={`border-t border-[#ECECF5] shrink-0 ${
            collapsed ? 'p-2 flex flex-col items-center' : 'p-3.5 text-xs text-[#55547A] space-y-2'
          }`}
        >
          {collapsed ? (
            user ? (
              <button
                type="button"
                onClick={() => onSelectTab('account')}
                aria-label={`Account: ${user.displayName || user.email}`}
                title={`${user.displayName || user.email} — Account & Privacy`}
                className="w-10 h-10 rounded-lg flex items-center justify-center text-[#0071BC] hover:bg-[#F5F5FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464]"
              >
                <Cloud className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                disabled={authBusy}
                onClick={onSignInGoogle}
                aria-label="Sign in with Google"
                title="Sign in with Google"
                className="w-10 h-10 rounded-lg border border-[#D9D9E7] flex items-center justify-center text-[#0071BC] hover:bg-[#F5F5FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464]"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
              </button>
            )
          ) : (
            <>
              {user ? (
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#17163F] truncate flex items-center gap-1.5">
                    <Cloud className="w-3.5 h-3.5 text-[#0071BC] shrink-0" aria-hidden="true" />
                    <span className="truncate">{user.displayName || user.email}</span>
                  </p>
                  <p className="truncate text-[11px]">{user.email}</p>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={onSignInGoogle}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] transition-colors whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                  Sign in with Google
                </button>
              )}
              <p className="text-[11px] text-[#55547A]">Money opens tools. Merit opens floors.</p>
            </>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
        >
          <div className="w-[280px] max-w-[85vw] bg-white h-full flex flex-col border-r border-[#D9D9E7] shadow-xl relative z-10">
            <div className="px-4 h-16 border-b border-[#ECECF5] flex items-center justify-between shrink-0">
              <BrandJoistLogo size="sm" />
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={onCloseMobile}
                className="p-2 rounded-lg text-[#55547A] hover:text-[#17163F] hover:bg-[#F5F5FA]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 border-b border-[#ECECF5] space-y-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onOpenCommandPalette();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] text-xs font-medium text-[#55547A] hover:text-[#17163F]"
              >
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Jump to a page or action...</span>
              </button>

              <div>
                <label
                  htmlFor="mobile-ws-select"
                  className="block text-xs font-semibold text-[#55547A] mb-1"
                >
                  Active Brand Heart
                </label>
                <select
                  id="mobile-ws-select"
                  value={activeWorkspace.id}
                  onChange={(e) => {
                    onSelectWorkspace(e.target.value);
                    onCloseMobile();
                  }}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm font-semibold text-[#17163F]"
                >
                  {workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <nav aria-label="Mobile navigation" className="flex-1 p-3 space-y-3 overflow-y-auto">
              {visibleNav.sections.map((section) => {
                const isOpen =
                  focusMode === 'focused' ? true : expandedSections[section.id];
                return (
                  <div key={`${section.id}-${section.title}`} className="space-y-0.5">
                    {focusMode === 'focused' ? (
                      <div className="px-2.5 py-1 flex items-center justify-between text-[11px] font-semibold text-[#55547A]">
                        <span>{section.title}</span>
                        <span className="font-normal text-[#7A799B] tabular-nums">
                          {section.items.length}
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => onToggleSection(section.id)}
                        className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold text-[#55547A] hover:bg-[#F5F5FA]"
                      >
                        <span className="flex items-center gap-1.5">
                          <span>{section.title}</span>
                          <span aria-hidden="true" className="text-[#9E9DB8] font-normal">
                            ·
                          </span>
                          <span className="text-[11px] font-normal text-[#7A799B] tabular-nums">
                            {section.items.length}
                          </span>
                        </span>
                        {isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 text-[#7A799B]" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[#7A799B]" aria-hidden="true" />
                        )}
                      </button>
                    )}

                    {isOpen && (
                      <div className="space-y-0.5 pt-0.5">
                        {section.items.map((item) => {
                          const Icon = NAV_TAB_ICONS[item.id];
                          const active = activeTab === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              aria-current={active ? 'page' : undefined}
                              onClick={() => {
                                onSelectTab(item.id);
                                onCloseMobile();
                              }}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold ${
                                active
                                  ? 'bg-[#1B1464] text-white'
                                  : 'text-[#26254A] hover:bg-[#F5F5FA]'
                              }`}
                            >
                              <Icon
                                className={`w-4 h-4 shrink-0 ${
                                  active ? 'text-[#FBB03B]' : 'text-[#55547A]'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>

            <div className="p-3 border-t border-[#ECECF5] bg-white shrink-0">
              <button
                type="button"
                data-testid="mobile-sidebar-focus-toggle"
                onClick={onToggleFocusMode}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold text-[#55547A] hover:text-[#1B1464] hover:bg-[#F5F5FA] border border-[#E5E5F0] transition-colors whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-2 min-w-0 truncate">
                  {focusMode === 'focused' ? (
                    <LayoutGrid className="w-3.5 h-3.5 text-[#0071BC] shrink-0" aria-hidden="true" />
                  ) : (
                    <SlidersHorizontal
                      className="w-3.5 h-3.5 text-[#0071BC] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">
                    {focusMode === 'focused' ? 'Show all 21 tools' : 'Focused mode'}
                  </span>
                </span>
                <span className="text-[11px] font-normal text-[#7A799B] tabular-nums shrink-0">
                  {focusMode === 'focused' ? `+${visibleNav.hiddenToolsCount}` : '8 core'}
                </span>
              </button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={onCloseMobile}
            className="flex-1 bg-[#17163F]/45 backdrop-blur-[1px]"
          />
        </div>
      )}
    </>
  );
}
