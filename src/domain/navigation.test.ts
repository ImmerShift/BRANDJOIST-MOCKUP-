import test from 'node:test';
import assert from 'node:assert/strict';
import { createRumahMadeWorkspace } from './sampleData';
import { getWorkspaceDataConnectors } from './dataConnectors';
import {
  ALL_NAV_ITEMS,
  buildCommandEntries,
  ensureSectionExpandedForTab,
  filterAndGroupCommandEntries,
  getDefaultSidebarUiState,
  getNavItemMeta,
  recordRecentTab,
} from './navigation';

test('ALL_NAV_ITEMS covers all 21 BrandJoist views with valid section mappings', () => {
  assert.equal(ALL_NAV_ITEMS.length, 21);
  assert.equal(getNavItemMeta('map').sectionId, 'core');
  assert.equal(getNavItemMeta('outside').sectionId, 'build');
  assert.equal(getNavItemMeta('account').sectionId, 'scale');
});

test('getDefaultSidebarUiState expands core and active tab section while keeping other sections folded', () => {
  const mapState = getDefaultSidebarUiState('map');
  assert.equal(mapState.collapsed, false);
  assert.equal(mapState.expandedSections.core, true);
  assert.equal(mapState.expandedSections.build, false);
  assert.equal(mapState.expandedSections.scale, false);

  const outsideState = getDefaultSidebarUiState('outside');
  assert.equal(outsideState.expandedSections.core, true);
  assert.equal(outsideState.expandedSections.build, true);
  assert.equal(outsideState.expandedSections.scale, false);
});

test('ensureSectionExpandedForTab expands the section containing the newly active tab', () => {
  const initial = { core: true, build: false, scale: false };
  const afterOutside = ensureSectionExpandedForTab(initial, 'outside');
  assert.deepEqual(afterOutside, { core: true, build: true, scale: false });

  // No-op returns same reference when already expanded
  const unchanged = ensureSectionExpandedForTab(afterOutside, 'map');
  assert.equal(unchanged, afterOutside);
});

test('recordRecentTab deduplicates and caps MRU tab history', () => {
  const step1 = recordRecentTab(['map', 'heart', 'plan'], 'outside', 4);
  assert.deepEqual(step1, ['outside', 'map', 'heart', 'plan']);

  const step2 = recordRecentTab(step1, 'heart', 4);
  assert.deepEqual(step2, ['heart', 'outside', 'map', 'plan']);

  const step3 = recordRecentTab(step2, 'craft', 4);
  assert.deepEqual(step3, ['craft', 'heart', 'outside', 'map']);
});

test('buildCommandEntries and filterAndGroupCommandEntries match pages, keywords, workspaces, and connectors', () => {
  const ws = createRumahMadeWorkspace(1);
  ws.dataConnectors = getWorkspaceDataConnectors(ws);
  const secondWs = { ...createRumahMadeWorkspace(0), id: 'ws-2', name: 'Kopi Senja' };

  const entries = buildCommandEntries({
    workspaces: [ws, secondWs],
    activeWorkspace: ws,
    activeTab: 'map',
    recentTabs: ['map', 'outside', 'heart'],
    sidebarCollapsed: false,
    canToggleLocalRole: true,
  });

  // Empty query includes recent, actions, pages, connectors, workspaces
  const defaultGroups = filterAndGroupCommandEntries(entries, '');
  const defaultGroupIds = defaultGroups.map((g) => g.group);
  assert.ok(defaultGroupIds.includes('recent'));
  assert.ok(defaultGroupIds.includes('actions'));
  assert.ok(defaultGroupIds.includes('pages'));
  assert.ok(defaultGroupIds.includes('workspaces'));

  // Keyword search for "airbyte" finds Outside Proof cleanly without duplicate Recent entry
  const airbyteGroups = filterAndGroupCommandEntries(entries, 'airbyte');
  assert.equal(airbyteGroups.some((g) => g.group === 'recent'), false);
  const pageGroup = airbyteGroups.find((g) => g.group === 'pages');
  assert.ok(pageGroup);
  assert.equal(pageGroup.items[0].tabId, 'outside');

  // Workspace search finds Kopi Senja
  const wsGroups = filterAndGroupCommandEntries(entries, 'kopi senja');
  const wsGroup = wsGroups.find((g) => g.group === 'workspaces');
  assert.ok(wsGroup);
  assert.equal(wsGroup.items[0].title, 'Kopi Senja');

  // Action search finds Create New Brand
  const actionGroups = filterAndGroupCommandEntries(entries, 'new brand');
  const actionGroup = actionGroups.find((g) => g.group === 'actions');
  assert.ok(actionGroup);
  assert.equal(actionGroup.items[0].action.type, 'new_brand');

  // Action search finds Sidebar Focus Mode toggle
  const focusGroups = filterAndGroupCommandEntries(entries, '21 sidebar');
  const focusGroup = focusGroups.find((g) => g.group === 'actions');
  assert.ok(focusGroup);
  assert.equal(focusGroup.items[0].action.type, 'toggle_focus_mode');

  // Non-matching query returns empty list
  const emptyGroups = filterAndGroupCommandEntries(entries, 'zzzz-nonexistent-query');
  assert.equal(emptyGroups.length, 0);
});

test('getDefaultSidebarUiState defaults to focused mode and getVisibleSidebarSections reduces 21 tabs cleanly', async () => {
  const { FOCUSED_SIDEBAR_TABS, getVisibleSidebarSections } = await import('./navigation');
  const state = getDefaultSidebarUiState('map');
  assert.equal(state.focusMode, 'focused');

  const focusedOnMap = getVisibleSidebarSections('focused', 'map');
  const visibleMapTabs = focusedOnMap.sections.flatMap((s) => s.items.map((i) => i.id));
  assert.equal(visibleMapTabs.length, FOCUSED_SIDEBAR_TABS.length);
  assert.equal(focusedOnMap.hiddenToolsCount, 21 - FOCUSED_SIDEBAR_TABS.length);
  assert.equal(focusedOnMap.activeTabPromotedFromAdvanced, false);

  // Navigating to an advanced tab in focused mode temporarily surfaces that tab so user is never lost
  const focusedOnRivals = getVisibleSidebarSections('focused', 'rivals');
  const visibleRivalsTabs = focusedOnRivals.sections.flatMap((s) => s.items.map((i) => i.id));
  assert.ok(visibleRivalsTabs.includes('rivals'));
  assert.equal(focusedOnRivals.activeTabPromotedFromAdvanced, true);

  // 'all' mode exposes all 21 tools with 0 hidden
  const allMode = getVisibleSidebarSections('all', 'map');
  assert.equal(allMode.sections.flatMap((s) => s.items).length, 21);
  assert.equal(allMode.hiddenToolsCount, 0);
});

