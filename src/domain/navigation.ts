import type { BrandWorkspace } from './types';
import { getWorkspaceDataConnectors } from './dataConnectors';

export type TabId =
  | 'map'
  | 'scan'
  | 'missions'
  | 'heart'
  | 'truth'
  | 'plan'
  | 'gid'
  | 'insights'
  | 'talent'
  | 'academy'
  | 'keep'
  | 'outside'
  | 'rivals'
  | 'recheck'
  | 'tools'
  | 'craft'
  | 'directory'
  | 'share'
  | 'agency'
  | 'enterprise'
  | 'account';

export type NavSectionId = 'core' | 'build' | 'scale';

export type SidebarFocusMode = 'focused' | 'all';

export interface NavItemMeta {
  id: TabId;
  label: string;
  sectionId: NavSectionId;
  sectionTitle: string;
  description: string;
  keywords: string[];
}

export interface NavSectionMeta {
  id: NavSectionId;
  title: string;
  items: NavItemMeta[];
}

export const NAV_SECTIONS_META: NavSectionMeta[] = [
  {
    id: 'core',
    title: 'Core Brand Heart',
    items: [
      {
        id: 'map',
        label: 'Brand Map',
        sectionId: 'core',
        sectionTitle: 'Core Brand Heart',
        description: 'Visual overview of all 8 pillars, IBE score, and floor progress',
        keywords: ['dashboard', 'overview', 'pillars', 'ibe', 'score', '3d', 'd3', 'seed', 'home'],
      },
      {
        id: 'scan',
        label: 'Brand Cite',
        sectionId: 'core',
        sectionTitle: 'Core Brand Heart',
        description: 'Scan public websites, track brand citations, and monitor AI visibility',
        keywords: ['website', 'scan', 'citations', 'mentions', 'ai visibility', 'seo', 'url'],
      },
      {
        id: 'missions',
        label: 'Missions',
        sectionId: 'core',
        sectionTitle: 'Core Brand Heart',
        description: 'Complete pillar facts and attach proof across Seed, Sprout, Star, and Superbrand',
        keywords: ['tasks', 'checklist', 'proof', 'evidence', 'pillars', 'facts', 'sprout', 'star'],
      },
      {
        id: 'heart',
        label: 'Brand Heart',
        sectionId: 'core',
        sectionTitle: 'Core Brand Heart',
        description: 'Living record of your verified brand identity, CSV import, and version history',
        keywords: ['identity', 'tokens', 'csv', 'history', 'profile', 'bible', 'guidelines'],
      },
      {
        id: 'truth',
        label: 'Truth Check',
        sectionId: 'core',
        sectionTitle: 'Core Brand Heart',
        description: 'Inspect your Truth Index and find gaps between claims and proof',
        keywords: ['audit', 'verify', 'verification', 'truth index', 'honesty', 'evidence'],
      },
      {
        id: 'plan',
        label: 'Plan',
        sectionId: 'core',
        sectionTitle: 'Core Brand Heart',
        description: 'Prioritized roadmap of next steps ranked by brand score impact',
        keywords: ['roadmap', 'actions', 'steps', 'priorities', 'todo', 'backlog'],
      },
    ],
  },
  {
    id: 'build',
    title: 'Build, Check & Learn',
    items: [
      {
        id: 'insights',
        label: 'Digital Insights',
        sectionId: 'build',
        sectionTitle: 'Build, Check & Learn',
        description: 'Analytics workspace, channel performance, and BI explorer',
        keywords: ['analytics', 'bi', 'metrics', 'charts', 'data', 'explorer', 'kpi'],
      },
      {
        id: 'gid',
        label: 'Get It Done',
        sectionId: 'build',
        sectionTitle: 'Build, Check & Learn',
        description: 'Manage brand briefs, deliverables, and job approvals',
        keywords: ['jobs', 'briefs', 'deliverables', 'execution', 'workflow', 'approvals'],
      },
      {
        id: 'talent',
        label: 'Talent Market',
        sectionId: 'build',
        sectionTitle: 'Build, Check & Learn',
        description: 'Browse certified Joist specialists, bookings, and milestones',
        keywords: ['freelancers', 'specialists', 'hire', 'bookings', 'experts', 'marketplace'],
      },
      {
        id: 'craft',
        label: 'Craft',
        sectionId: 'build',
        sectionTitle: 'Build, Check & Learn',
        description: 'Generate on-brand documents, social posts, naming ideas, and archetypes',
        keywords: ['ai', 'studio', 'copy', 'naming', 'social', 'publisher', 'analyzer', 'website', 'logo'],
      },
      {
        id: 'academy',
        label: 'Academy',
        sectionId: 'build',
        sectionTitle: 'Build, Check & Learn',
        description: 'Brand building lessons, quizzes, and verifiable certificates',
        keywords: ['learn', 'courses', 'training', 'certification', 'quiz', 'lessons'],
      },
      {
        id: 'keep',
        label: 'Keeping It Up',
        sectionId: 'build',
        sectionTitle: 'Build, Check & Learn',
        description: 'Track what you are known for, daily brand acts, and brand rules',
        keywords: ['habits', 'rituals', 'rules', 'daily', 'culture', 'consistency'],
      },
      {
        id: 'outside',
        label: 'Outside Proof',
        sectionId: 'build',
        sectionTitle: 'Build, Check & Learn',
        description: 'Data Connector Hub, external mentions, staff Inside Check, and mystery visits',
        keywords: [
          'connectors',
          'data connector hub',
          'rss',
          'webhooks',
          'sync',
          'reviews',
          'airbyte',
          'inside check',
          'ghost buyer',
          'signals',
        ],
      },
      {
        id: 'rivals',
        label: 'Rivals',
        sectionId: 'build',
        sectionTitle: 'Build, Check & Learn',
        description: 'Compare your brand strength against competitors',
        keywords: ['competitors', 'benchmark', 'comparison', 'market', 'gaps'],
      },
      {
        id: 'recheck',
        label: 'Re-Check',
        sectionId: 'build',
        sectionTitle: 'Build, Check & Learn',
        description: 'Periodic brand health snapshots and score trend over time',
        keywords: ['trends', 'snapshots', 'quarterly', 'progress', 'history', 'chart'],
      },
      {
        id: 'tools',
        label: 'Book Tools',
        sectionId: 'build',
        sectionTitle: 'Build, Check & Learn',
        description: 'Interactive frameworks and worksheets from the BrandJoist playbook',
        keywords: ['frameworks', 'worksheets', 'templates', 'playbook', 'exercises'],
      },
    ],
  },
  {
    id: 'scale',
    title: 'Ecosystem & Scale',
    items: [
      {
        id: 'directory',
        label: 'Brand Directory',
        sectionId: 'scale',
        sectionTitle: 'Ecosystem & Scale',
        description: 'Public directory of verified BrandJoist brands and listings',
        keywords: ['public', 'listing', 'showcase', 'verified brands', 'catalog'],
      },
      {
        id: 'share',
        label: 'Share & AI Plug',
        sectionId: 'scale',
        sectionTitle: 'Ecosystem & Scale',
        description: 'Read-only share links, PDF/DOCX exports, JSON backups, and AI Plug API',
        keywords: ['export', 'pdf', 'docx', 'json', 'api', 'link', 'mcp', 'gateway', 'webhook'],
      },
      {
        id: 'agency',
        label: 'Agency Studio',
        sectionId: 'scale',
        sectionTitle: 'Ecosystem & Scale',
        description: 'Multi-client portfolio operations, workload board, and white-label sharing',
        keywords: ['clients', 'portfolio', 'white-label', 'workload', 'team', 'ops'],
      },
      {
        id: 'enterprise',
        label: 'Enterprise Studio',
        sectionId: 'scale',
        sectionTitle: 'Ecosystem & Scale',
        description: 'Multi-brand group rollups, governance, and subsidiary benchmarks',
        keywords: ['group', 'holding', 'governance', 'subsidiaries', 'multi-brand', 'rollup'],
      },
      {
        id: 'account',
        label: 'Account & Privacy',
        sectionId: 'scale',
        sectionTitle: 'Ecosystem & Scale',
        description: 'Cloud sync, team helpers, billing plans, consent, and data controls',
        keywords: ['settings', 'billing', 'pricing', 'stripe', 'privacy', 'helper', 'invite', 'cloud', 'delete'],
      },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItemMeta[] = NAV_SECTIONS_META.flatMap((s) => s.items);

export function getNavItemMeta(tabId: TabId): NavItemMeta {
  return ALL_NAV_ITEMS.find((item) => item.id === tabId) ?? ALL_NAV_ITEMS[0];
}

export function getSectionIdForTab(tabId: TabId): NavSectionId {
  return getNavItemMeta(tabId).sectionId;
}

export const FOCUSED_CORE_LOOP_TABS: readonly TabId[] = [
  'map',
  'missions',
  'heart',
  'truth',
  'plan',
  'recheck',
  'scan',
] as const;

export const FOCUSED_WORKSPACE_TABS: readonly TabId[] = ['account'] as const;

export const FOCUSED_SIDEBAR_TABS: readonly TabId[] = [
  ...FOCUSED_CORE_LOOP_TABS,
  ...FOCUSED_WORKSPACE_TABS,
] as const;

export interface VisibleSidebarSectionsResult {
  sections: NavSectionMeta[];
  hiddenToolsCount: number;
  activeTabPromotedFromAdvanced: boolean;
}

/**
 * Returns the sidebar navigation sections to display based on Focus Mode.
 * - 'all': all 3 full sections (21 tools).
 * - 'focused': curated Core Founder Loop (7 tools) + Account & Privacy (1 tool) = 8 tools,
 *   plus the currently active advanced tab if navigated via Cmd+K or deep link so users never get stranded.
 */
export function getVisibleSidebarSections(
  focusMode: SidebarFocusMode,
  activeTab: TabId
): VisibleSidebarSectionsResult {
  if (focusMode === 'all') {
    return {
      sections: NAV_SECTIONS_META,
      hiddenToolsCount: 0,
      activeTabPromotedFromAdvanced: false,
    };
  }

  const coreLoopItems = FOCUSED_CORE_LOOP_TABS.map((id) => getNavItemMeta(id));
  const workspaceItems = FOCUSED_WORKSPACE_TABS.map((id) => getNavItemMeta(id));
  const focusedSet = new Set<TabId>(FOCUSED_SIDEBAR_TABS);

  const sections: NavSectionMeta[] = [
    {
      id: 'core',
      title: 'Core Founder Loop',
      items: coreLoopItems,
    },
  ];

  let activeTabPromotedFromAdvanced = false;
  if (!focusedSet.has(activeTab)) {
    const activeMeta = getNavItemMeta(activeTab);
    sections.push({
      id: activeMeta.sectionId === 'core' ? 'build' : activeMeta.sectionId,
      title: 'Currently Open',
      items: [activeMeta],
    });
    activeTabPromotedFromAdvanced = true;
  }

  sections.push({
    id: 'scale',
    title: 'Workspace',
    items: workspaceItems,
  });

  const visibleCount = sections.reduce((sum, s) => sum + s.items.length, 0);
  return {
    sections,
    hiddenToolsCount: Math.max(0, ALL_NAV_ITEMS.length - visibleCount),
    activeTabPromotedFromAdvanced,
  };
}

export interface SidebarUiState {
  collapsed: boolean;
  focusMode: SidebarFocusMode;
  expandedSections: Record<NavSectionId, boolean>;
  recentTabs: TabId[];
}

const SIDEBAR_UI_STORAGE_KEY = 'brandjoist_sidebar_ui_v1';

export function getDefaultSidebarUiState(activeTab: TabId = 'map'): SidebarUiState {
  const activeSection = getSectionIdForTab(activeTab);
  return {
    collapsed: false,
    focusMode: 'focused',
    expandedSections: {
      core: true,
      build: activeSection === 'build',
      scale: activeSection === 'scale',
    },
    recentTabs: [activeTab],
  };
}

export function loadSidebarUiState(activeTab: TabId = 'map'): SidebarUiState {
  const fallback = getDefaultSidebarUiState(activeTab);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(SIDEBAR_UI_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SidebarUiState>;
    const validTabIds = new Set<string>(ALL_NAV_ITEMS.map((item) => item.id));
    const recentTabs = Array.isArray(parsed.recentTabs)
      ? parsed.recentTabs.filter((id): id is TabId => typeof id === 'string' && validTabIds.has(id)).slice(0, 5)
      : fallback.recentTabs;
    const activeSection = getSectionIdForTab(activeTab);
    const focusMode: SidebarFocusMode =
      parsed.focusMode === 'all' || parsed.focusMode === 'focused'
        ? parsed.focusMode
        : fallback.focusMode;
    return {
      collapsed: Boolean(parsed.collapsed),
      focusMode,
      expandedSections: {
        core: parsed.expandedSections?.core ?? fallback.expandedSections.core,
        build: parsed.expandedSections?.build ?? fallback.expandedSections.build,
        scale: parsed.expandedSections?.scale ?? fallback.expandedSections.scale,
        [activeSection]: true,
      },
      recentTabs: recentTabs.length > 0 ? recentTabs : fallback.recentTabs,
    };
  } catch {
    return fallback;
  }
}

export function saveSidebarUiState(state: SidebarUiState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SIDEBAR_UI_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function ensureSectionExpandedForTab(
  current: Record<NavSectionId, boolean>,
  tabId: TabId
): Record<NavSectionId, boolean> {
  const sectionId = getSectionIdForTab(tabId);
  if (current[sectionId]) return current;
  return {
    ...current,
    [sectionId]: true,
  };
}

export function recordRecentTab(
  current: TabId[],
  nextTab: TabId,
  maxItems = 5
): TabId[] {
  const deduped = [nextTab, ...current.filter((id) => id !== nextTab)];
  return deduped.slice(0, Math.max(1, maxItems));
}

export type CommandGroupId =
  | 'recent'
  | 'pages'
  | 'workspaces'
  | 'connectors'
  | 'actions';

export type CommandActionKind =
  | { type: 'navigate'; tabId: TabId }
  | { type: 'switch_workspace'; workspaceId: string }
  | { type: 'open_connector'; connectorId: string }
  | { type: 'new_brand' }
  | { type: 'toggle_sidebar' }
  | { type: 'toggle_focus_mode' }
  | { type: 'switch_role'; role: 'owner' | 'helper' };

export interface CommandEntry {
  id: string;
  group: CommandGroupId;
  groupLabel: string;
  title: string;
  subtitle: string;
  metaText?: string;
  shortcut?: string;
  keywords: string[];
  action: CommandActionKind;
  tabId?: TabId;
  isCurrent?: boolean;
}

export interface BuildCommandEntriesInput {
  workspaces: BrandWorkspace[];
  activeWorkspace: BrandWorkspace;
  activeTab: TabId;
  recentTabs: TabId[];
  sidebarCollapsed: boolean;
  sidebarFocusMode?: SidebarFocusMode;
  canToggleLocalRole: boolean;
}

export function buildCommandEntries({
  workspaces,
  activeWorkspace,
  activeTab,
  recentTabs,
  sidebarCollapsed,
  sidebarFocusMode = 'focused',
  canToggleLocalRole,
}: BuildCommandEntriesInput): CommandEntry[] {
  const entries: CommandEntry[] = [];

  // 1. Recent tabs (excluding the currently open tab so jump suggestions stay useful)
  const recentCandidates = recentTabs.filter((id) => id !== activeTab).slice(0, 4);
  for (const tabId of recentCandidates) {
    const item = getNavItemMeta(tabId);
    entries.push({
      id: `recent-${item.id}`,
      group: 'recent',
      groupLabel: 'Recent',
      title: item.label,
      subtitle: item.description,
      metaText: item.sectionTitle,
      keywords: item.keywords,
      tabId: item.id,
      action: { type: 'navigate', tabId: item.id },
    });
  }

  // 2. All 21 navigation pages
  for (const item of ALL_NAV_ITEMS) {
    entries.push({
      id: `page-${item.id}`,
      group: 'pages',
      groupLabel: 'Pages',
      title: item.label,
      subtitle: item.description,
      metaText: item.id === activeTab ? `${item.sectionTitle} · Current` : item.sectionTitle,
      keywords: [...item.keywords, item.sectionTitle.toLowerCase()],
      tabId: item.id,
      isCurrent: item.id === activeTab,
      action: { type: 'navigate', tabId: item.id },
    });
  }

  // 3. Brand workspaces
  for (const ws of workspaces) {
    const isCurrent = ws.id === activeWorkspace.id;
    entries.push({
      id: `ws-${ws.id}`,
      group: 'workspaces',
      groupLabel: 'Brand Workspaces',
      title: ws.name,
      subtitle: ws.tagline?.trim() || `${ws.brandType} brand · ${ws.earnedFloor} floor`,
      metaText: isCurrent
        ? `${ws.cloudSynced ? 'Cloud' : 'Local'} · Active`
        : ws.cloudSynced
          ? 'Cloud'
          : 'Local',
      keywords: [ws.name, ws.brandType, ws.earnedFloor, ws.cloudSynced ? 'cloud' : 'local', 'brand', 'workspace', 'switch'],
      isCurrent,
      action: { type: 'switch_workspace', workspaceId: ws.id },
    });
  }

  // 4. Configured Data Connectors on active workspace
  const connectors = getWorkspaceDataConnectors(activeWorkspace).connectors;
  for (const conn of connectors) {
    const typeLabel = conn.sourceType.replace(/_/g, ' ');
    entries.push({
      id: `conn-${conn.id}`,
      group: 'connectors',
      groupLabel: 'Data Connectors',
      title: conn.name,
      subtitle: `${typeLabel} · ${conn.endpointUrl || conn.streamName || 'Configured pipeline'}`,
      metaText:
        conn.status === 'active'
          ? 'Active'
          : conn.status === 'paused'
            ? 'Paused'
            : 'Error',
      keywords: [
        conn.name,
        conn.sourceType,
        typeLabel,
        'connector',
        'pipeline',
        'sync',
        'outside proof',
        conn.status,
      ],
      tabId: 'outside',
      action: { type: 'open_connector', connectorId: conn.id },
    });
  }

  // 5. Quick Actions
  entries.push({
    id: 'action-new-brand',
    group: 'actions',
    groupLabel: 'Quick Actions',
    title: 'Create New Brand',
    subtitle: 'Start a fresh Brand Heart workspace from scratch or a template',
    keywords: ['new', 'create', 'add', 'brand', 'workspace'],
    action: { type: 'new_brand' },
  });

  entries.push({
    id: 'action-toggle-focus-mode',
    group: 'actions',
    groupLabel: 'Quick Actions',
    title:
      sidebarFocusMode === 'focused'
        ? 'Show All 21 Sidebar Tools'
        : 'Switch Sidebar to Focused Mode',
    subtitle:
      sidebarFocusMode === 'focused'
        ? 'Reveal Build, Check & Learn and Ecosystem & Scale tools in the sidebar'
        : 'Show only the 8 Core Founder Loop tools to stay focused on your next floor',
    keywords: ['focus', 'focused', 'all tools', 'sidebar', 'simplify', 'seed', 'advanced', '21'],
    action: { type: 'toggle_focus_mode' },
  });

  entries.push({
    id: 'action-toggle-sidebar',
    group: 'actions',
    groupLabel: 'Quick Actions',
    title: sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar',
    subtitle: sidebarCollapsed
      ? 'Show full navigation labels and grouped sections'
      : 'Switch to compact icon rail for extra workspace width',
    shortcut: '⌘B',
    keywords: ['sidebar', 'collapse', 'expand', 'rail', 'layout', 'width', 'focus'],
    action: { type: 'toggle_sidebar' },
  });

  if (canToggleLocalRole) {
    const nextRole = activeWorkspace.activeRole === 'owner' ? 'helper' : 'owner';
    entries.push({
      id: `action-role-${nextRole}`,
      group: 'actions',
      groupLabel: 'Quick Actions',
      title: nextRole === 'helper' ? 'Switch Role to Helper' : 'Switch Role to Owner',
      subtitle:
        nextRole === 'helper'
          ? 'Preview the invited helper experience on this local workspace'
          : 'Return to full brand owner permissions on this local workspace',
      keywords: ['role', 'owner', 'helper', 'switch', 'permissions', 'preview'],
      action: { type: 'switch_role', role: nextRole },
    });
  }

  return entries;
}

function scoreEntry(entry: CommandEntry, tokens: string[], normalizedQuery: string): number {
  const title = entry.title.toLowerCase();
  const subtitle = entry.subtitle.toLowerCase();
  const keywordsJoined = entry.keywords.join(' ').toLowerCase();
  const haystack = `${title} ${subtitle} ${keywordsJoined} ${(entry.metaText ?? '').toLowerCase()}`;

  // Every search token must match somewhere in the entry
  for (const token of tokens) {
    if (!haystack.includes(token)) return 0;
  }

  let score = 10;
  if (title === normalizedQuery) score += 120;
  else if (title.startsWith(normalizedQuery)) score += 80;
  else if (title.includes(normalizedQuery)) score += 55;

  for (const token of tokens) {
    if (title.startsWith(token)) score += 25;
    else if (title.includes(token)) score += 15;
    else if (entry.keywords.some((k) => k.toLowerCase().startsWith(token))) score += 12;
    else if (keywordsJoined.includes(token)) score += 8;
    else if (subtitle.includes(token)) score += 5;
  }

  // Prefer canonical Pages over duplicate Recent entries when actively searching
  if (entry.group === 'recent') score -= 100;

  return score;
}

export interface CommandEntryGroup {
  group: CommandGroupId;
  label: string;
  items: CommandEntry[];
}

const GROUP_ORDER: CommandGroupId[] = [
  'recent',
  'pages',
  'connectors',
  'workspaces',
  'actions',
];

export function filterAndGroupCommandEntries(
  entries: CommandEntry[],
  rawQuery: string
): CommandEntryGroup[] {
  const normalizedQuery = rawQuery.trim().toLowerCase();

  let matched: CommandEntry[];
  if (!normalizedQuery) {
    // Curated default view: Recent + Quick Actions + Core Pages + Workspaces + up to 3 Connectors
    const recent = entries.filter((e) => e.group === 'recent');
    const actions = entries.filter((e) => e.group === 'actions');
    const pages = entries.filter((e) => e.group === 'pages');
    const connectors = entries.filter((e) => e.group === 'connectors').slice(0, 4);
    const workspaces = entries.filter((e) => e.group === 'workspaces');
    matched = [...recent, ...actions, ...pages, ...connectors, ...workspaces];
  } else {
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    // Deduplicate recent entries when searching so each page appears once
    const nonRecent = entries.filter((e) => e.group !== 'recent');
    const scored = nonRecent
      .map((entry) => ({ entry, score: scoreEntry(entry, tokens, normalizedQuery) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
    matched = scored.map((item) => item.entry);
  }

  const byGroup = new Map<CommandGroupId, CommandEntry[]>();
  for (const entry of matched) {
    const list = byGroup.get(entry.group) ?? [];
    list.push(entry);
    byGroup.set(entry.group, list);
  }

  const orderedGroups: CommandEntryGroup[] = [];
  for (const groupId of GROUP_ORDER) {
    const items = byGroup.get(groupId);
    if (items && items.length > 0) {
      orderedGroups.push({
        group: groupId,
        label: items[0].groupLabel,
        items,
      });
    }
  }

  return orderedGroups;
}
