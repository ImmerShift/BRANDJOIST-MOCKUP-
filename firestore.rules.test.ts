import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('1. Global default-deny safety net is declared first', () => {
  assert.match(rulesText, /rules_version = '2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test('2. Every blueprint collection has an explicit hardened match block', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.deepEqual(
    paths.sort(),
    [
      '/certificates/{certCode}',
      '/directory/{workspaceId}',
      '/entitlements/{userId}',
      '/insideCheckLinks/{surveyToken}',
      '/insideCheckLinks/{surveyToken}/submissions/{submissionId}',
      '/shares/{shareToken}',
      '/talents/{talentId}',
      '/users/{userId}',
      '/workspaces/{workspaceId}',
      '/workspaces/{workspaceId}/proofFiles/{fileId}',
      '/workspaces/{workspaceId}/proofFiles/{fileId}/chunks/{chunkId}',
    ]
  );
  for (const colPath of paths) {
    assert.ok(
      rulesText.includes(`match ${colPath}`),
      `Missing rules match block for blueprint path ${colPath}`
    );
  }
});

test('3. Dirty Dozen — Verified email gate & no blanket signed-in reads', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.doesNotMatch(rulesText, /allow read:\s*if isSignedIn\(\)/);
  assert.doesNotMatch(rulesText, /allow list:\s*if isSignedIn\(\)/);
});

test('4. Dirty Dozen — PII isolation on /users and anti-scraping on /shares', () => {
  const usersBlock = rulesText.slice(rulesText.indexOf('match /users/{userId}'), rulesText.indexOf('match /entitlements/{userId}'));
  assert.match(usersBlock, /allow get: if isVerifiedUser\(\) && isValidId\(userId\) && request\.auth\.uid == userId;/);
  assert.match(usersBlock, /allow list: if false;/);

  const sharesBlock = rulesText.slice(rulesText.indexOf('match /shares/{shareToken}'), rulesText.indexOf('match /admins/{userId}'));
  assert.match(sharesBlock, /allow list: if false;/);
  assert.match(sharesBlock, /exists\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(incoming\(\)\.workspaceId\)\)/);
});

test('5. Dirty Dozen — Entitlements cannot be self-granted by regular users', () => {
  const entBlock = rulesText.slice(rulesText.indexOf('match /entitlements/{userId}'), rulesText.indexOf('match /workspaces/{workspaceId}'));
  assert.match(entBlock, /allow create: if isFounderAdmin\(\)/);
  assert.match(entBlock, /allow update: if isFounderAdmin\(\)/);
  assert.match(entBlock, /allow delete: if isFounderAdmin\(\)/);
});

test('6. Dirty Dozen — Helper cannot escalate role, change share settings, or delete workspace', () => {
  const wsBlock = rulesText.slice(rulesText.indexOf('match /workspaces/{workspaceId}'), rulesText.indexOf('match /shares/{shareToken}'));
  assert.match(wsBlock, /allow delete: if isVerifiedUser\(\) && isValidId\(workspaceId\) && isWorkspaceOwner\(\);/);
  const helperBranch = wsBlock.slice(wsBlock.indexOf('Tier 2 Action:'));
  assert.ok(!helperBranch.includes("'helperEmail'"));
  assert.ok(!helperBranch.includes("'ownerUid'"));
  assert.ok(!helperBranch.includes("'shareEnabled'"));
  assert.ok(!helperBranch.includes("'earnedFloor'"));
});

test('7. Dirty Dozen — Shadow fields, timestamps, and immutable keys enforced across all blueprints', () => {
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesText, /incoming\(\)\.ownerUid == existing\(\)\.ownerUid/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /data\.name\.size\(\) <= 120/);
  assert.match(rulesText, /data\.customPlanSteps\.size\(\) <= 50/);
});

test('8. Stage 2 workspace fields are strictly size-capped and helpers cannot alter Re-Checks or Rule Register', () => {
  assert.match(rulesText, /data\.knownFor\.size\(\) <= 3/);
  assert.match(rulesText, /data\.todaysActs\.size\(\) <= 40/);
  assert.match(rulesText, /data\.ruleRegister\.size\(\) <= 50/);
  assert.match(rulesText, /data\.recheckSnapshots\.size\(\) <= 30/);
  const wsBlock = rulesText.slice(rulesText.indexOf('match /workspaces/{workspaceId}'), rulesText.indexOf('match /shares/{shareToken}'));
  const helperBranch = wsBlock.slice(wsBlock.indexOf('Tier 2 Action:'));
  assert.ok(!helperBranch.includes("'recheckSnapshots'"));
  assert.ok(!helperBranch.includes("'ruleRegister'"));
  assert.ok(!helperBranch.includes("'monthlyUsage'"));
});

test('9. Stage 3 workspace & share fields are strictly size-capped and helpers cannot alter Agency, AI Plug, or Share settings', () => {
  assert.match(rulesText, /data\.starItems\.size\(\) <= 40/);
  assert.match(rulesText, /data\.rivals\.size\(\) <= 15/);
  assert.match(rulesText, /data\.outsideProof\.size\(\) <= 10/);
  assert.match(rulesText, /data\.agencyMeta\.size\(\) <= 12/);
  assert.match(rulesText, /data\.aiPlug\.size\(\) <= 12/);
  assert.match(rulesText, /data\.shareSettings\.size\(\) <= 10/);
  assert.match(rulesText, /data\.agencyName\.size\(\) <= 120/);
  const wsBlock = rulesText.slice(rulesText.indexOf('match /workspaces/{workspaceId}'), rulesText.indexOf('match /shares/{shareToken}'));
  const helperBranch = wsBlock.slice(wsBlock.indexOf('Tier 2 Action:'));
  assert.ok(!helperBranch.includes("'agencyMeta'"));
  assert.ok(!helperBranch.includes("'aiPlug'"));
  assert.ok(!helperBranch.includes("'shareSettings'"));
});

test('10. Stage 4 workspace fields are strictly size-capped and /certificates is anti-scraping & immutable', () => {
  assert.match(rulesText, /data\.superbrandItems\.size\(\) <= 40/);
  assert.match(rulesText, /data\.gidJobs\.size\(\) <= 40/);
  assert.match(rulesText, /data\.brandAssets\.size\(\) <= 50/);
  assert.match(rulesText, /data\.academyProgress\.size\(\) <= 12/);

  const certBlock = rulesText.slice(
    rulesText.indexOf('match /certificates/{certCode}'),
    rulesText.indexOf('match /admins/{userId}')
  );
  assert.match(certBlock, /allow get: if isValidCertCode\(certCode\);/);
  assert.match(certBlock, /allow list: if false;/);
  assert.match(certBlock, /allow update: if false;/);
  assert.match(certBlock, /incoming\(\)\.ownerUid == request\.auth\.uid/);
  assert.match(certBlock, /existing\(\)\.ownerUid == request\.auth\.uid/);
});

test('11. Stage 5 workspace fields are strictly size-capped and helpers cannot alter Directory, Enterprise, or Talent settings', () => {
  assert.match(rulesText, /data\.directoryListing\.size\(\) <= 8/);
  assert.match(rulesText, /data\.enterpriseMeta\.size\(\) <= 10/);
  assert.match(rulesText, /data\.talentProfile\.size\(\) <= 18/);
  const wsBlock = rulesText.slice(
    rulesText.indexOf('match /workspaces/{workspaceId}'),
    rulesText.indexOf('match /shares/{shareToken}')
  );
  const helperBranch = wsBlock.slice(wsBlock.indexOf('Tier 2 Action:'));
  assert.ok(!helperBranch.includes("'directoryListing'"));
  assert.ok(!helperBranch.includes("'enterpriseMeta'"));
  assert.ok(!helperBranch.includes("'talentProfile'"));
});

test('12. Stage 5 /directory and /talents enforce opt-in public discovery, owner-only writes, and zero PII', () => {
  const dirBlock = rulesText.slice(
    rulesText.indexOf('match /directory/{workspaceId}'),
    rulesText.indexOf('match /talents/{talentId}')
  );
  assert.match(dirBlock, /allow list: if resource\.data\.listed == true/);
  assert.match(dirBlock, /exists\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(workspaceId\)\)/);
  assert.match(dirBlock, /existing\(\)\.ownerUid == request\.auth\.uid/);

  const talentBlock = rulesText.slice(
    rulesText.indexOf('match /talents/{talentId}'),
    rulesText.indexOf('match /admins/{userId}')
  );
  assert.match(talentBlock, /allow list: if resource\.data\.active == true/);
  assert.match(talentBlock, /existing\(\)\.ownerUid == request\.auth\.uid/);

  const dirFn = rulesText.slice(
    rulesText.indexOf('function isValidDirectoryListing'),
    rulesText.indexOf('function isValidTalentProfile')
  );
  assert.ok(!dirFn.includes("'email'"));
  assert.ok(!dirFn.includes("'privateNote'"));

  const talentFn = rulesText.slice(
    rulesText.indexOf('function isValidTalentProfile'),
    rulesText.indexOf('function isValidInsideCheckLink')
  );
  assert.ok(!talentFn.includes("'email'"));
  assert.ok(!talentFn.includes("'phone'"));
});

test('13. Inside Check anonymous survey links and submissions enforce anti-scraping, Master Gate active check, zero PII, and owner-only reads', () => {
  const linkBlock = rulesText.slice(
    rulesText.indexOf('match /insideCheckLinks/{surveyToken}'),
    rulesText.indexOf('match /insideCheckLinks/{surveyToken}/submissions/{submissionId}')
  );
  assert.match(linkBlock, /allow list: if false;/);
  assert.match(linkBlock, /exists\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(incoming\(\)\.workspaceId\)\)/);
  assert.match(linkBlock, /existing\(\)\.ownerUid == request\.auth\.uid/);

  const subBlock = rulesText.slice(
    rulesText.indexOf('match /insideCheckLinks/{surveyToken}/submissions/{submissionId}'),
    rulesText.indexOf('match /admins/{userId}')
  );
  assert.match(subBlock, /allow get: if isVerifiedUser\(\)/);
  assert.match(subBlock, /allow list: if isVerifiedUser\(\)\s*&& resource\.data\.ownerUid == request\.auth\.uid;/);
  assert.match(subBlock, /get\(\/databases\/\$\(database\)\/documents\/insideCheckLinks\/\$\(surveyToken\)\)\.data\.active == true/);
  assert.match(subBlock, /allow update: if false;/);

  const subFn = rulesText.slice(
    rulesText.indexOf('function isValidInsideCheckSubmission'),
    rulesText.indexOf('// --- Collection: /users/{userId}')
  );
  assert.match(subFn, /data\.promiseClarity is int && data\.promiseClarity >= 1 && data\.promiseClarity <= 5/);
  assert.match(subFn, /data\.honestNote is string && data\.honestNote\.size\(\) <= 320/);
  assert.ok(!subFn.includes("'email'"));
  assert.ok(!subFn.includes("'staffName'"));
});

test('14. Brand Cite and Digital Insights workspace fields are whitelisted with bounded map sizes', () => {
  const wsFn = rulesText.slice(
    rulesText.indexOf('function isValidWorkspace'),
    rulesText.indexOf('function isValidPublicShare')
  );
  assert.ok(wsFn.includes("'brandCite'"));
  assert.ok(wsFn.includes("'digitalInsights'"));
  assert.match(wsFn, /data\.brandCite is map && data\.brandCite\.size\(\) <= 12/);
  assert.match(wsFn, /data\.digitalInsights is map && data\.digitalInsights\.size\(\) <= 12/);

  const bp = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'firebase-blueprint.json'), 'utf8'));
  assert.ok(bp.entities.BrandWorkspaceDoc.properties.brandCite);
  assert.ok(bp.entities.BrandWorkspaceDoc.properties.digitalInsights);
  assert.ok(bp.entities.BrandWorkspaceDoc.properties.socialPublisher);
});

test('15. Social Publisher workspace field is whitelisted with bounded map size', () => {
  const wsFn = rulesText.slice(
    rulesText.indexOf('function isValidWorkspace'),
    rulesText.indexOf('function isValidPublicShare')
  );
  assert.ok(wsFn.includes("'socialPublisher'"));
  assert.match(wsFn, /data\.socialPublisher is map && data\.socialPublisher\.size\(\) <= 8/);
});

test('16. Talent Bookings workspace field is bounded and restricted to Owner-only updates', () => {
  const wsFn = rulesText.slice(
    rulesText.indexOf('function isValidWorkspace'),
    rulesText.indexOf('function isValidPublicShare')
  );
  assert.ok(wsFn.includes("'talentBookings'"));
  assert.match(
    wsFn,
    /data\.talentBookings is list && data\.talentBookings\.size\(\) <= 30 && \(data\.talentBookings\.size\(\) == 0 \|\| data\.talentBookings\[0\] is map\)/
  );

  const wsBlock = rulesText.slice(
    rulesText.indexOf('match /workspaces/{workspaceId}'),
    rulesText.indexOf('match /shares/{shareToken}')
  );
  const ownerBranch = wsBlock.slice(wsBlock.indexOf('Tier 1 Action A:'), wsBlock.indexOf('Tier 1 Action B:'));
  const helperBranch = wsBlock.slice(wsBlock.indexOf('Tier 2 Action:'));
  assert.ok(ownerBranch.includes("'talentBookings'"));
  assert.ok(!helperBranch.includes("'talentBookings'"));

  assert.ok(blueprint.entities.BrandWorkspaceDoc.properties.talentBookings);
});

test('17. Agency Ops workspace field is bounded and restricted to Owner-only updates', () => {
  const wsFn = rulesText.slice(
    rulesText.indexOf('function isValidWorkspace'),
    rulesText.indexOf('function isValidPublicShare')
  );
  assert.ok(wsFn.includes("'agencyOps'"));
  assert.match(wsFn, /data\.agencyOps is map && data\.agencyOps\.size\(\) <= 8/);

  const wsBlock = rulesText.slice(
    rulesText.indexOf('match /workspaces/{workspaceId}'),
    rulesText.indexOf('match /shares/{shareToken}')
  );
  const ownerBranch = wsBlock.slice(wsBlock.indexOf('Tier 1 Action A:'), wsBlock.indexOf('Tier 1 Action B:'));
  const helperBranch = wsBlock.slice(wsBlock.indexOf('Tier 2 Action:'));
  assert.ok(ownerBranch.includes("'agencyOps'"));
  assert.ok(!helperBranch.includes("'agencyOps'"));

  assert.ok(blueprint.entities.BrandWorkspaceDoc.properties.agencyOps);
});

test('18. Naming Suite workspace field is bounded and synced with blueprint for Owner & Helper collaboration', () => {
  const wsFn = rulesText.slice(
    rulesText.indexOf('function isValidWorkspace'),
    rulesText.indexOf('function isValidPublicShare')
  );
  assert.ok(wsFn.includes("'namingSuite'"));
  assert.match(wsFn, /data\.namingSuite is map && data\.namingSuite\.size\(\) <= 6/);

  const wsBlock = rulesText.slice(
    rulesText.indexOf('match /workspaces/{workspaceId}'),
    rulesText.indexOf('match /shares/{shareToken}')
  );
  const ownerBranch = wsBlock.slice(wsBlock.indexOf('Tier 1 Action A:'), wsBlock.indexOf('Tier 1 Action B:'));
  const helperBranch = wsBlock.slice(wsBlock.indexOf('Tier 2 Action:'));
  assert.ok(ownerBranch.includes("'namingSuite'"));
  assert.ok(helperBranch.includes("'namingSuite'"));

  assert.ok(blueprint.entities.BrandWorkspaceDoc.properties.namingSuite);
});

test('19. Brand Analyzer workspace field is bounded and synced with blueprint for Owner & Helper collaboration', () => {
  const wsFn = rulesText.slice(
    rulesText.indexOf('function isValidWorkspace'),
    rulesText.indexOf('function isValidPublicShare')
  );
  assert.ok(wsFn.includes("'brandAnalyzer'"));
  assert.match(wsFn, /data\.brandAnalyzer is map && data\.brandAnalyzer\.size\(\) <= 8/);

  const wsBlock = rulesText.slice(
    rulesText.indexOf('match /workspaces/{workspaceId}'),
    rulesText.indexOf('match /shares/{shareToken}')
  );
  const ownerBranch = wsBlock.slice(wsBlock.indexOf('Tier 1 Action A:'), wsBlock.indexOf('Tier 1 Action B:'));
  const helperBranch = wsBlock.slice(wsBlock.indexOf('Tier 2 Action:'));
  assert.ok(ownerBranch.includes("'brandAnalyzer'"));
  assert.ok(helperBranch.includes("'brandAnalyzer'"));

  assert.ok(blueprint.entities.BrandWorkspaceDoc.properties.brandAnalyzer);
});

test('20. BI Explorer workspace field is bounded and synced with blueprint for Owner & Helper collaboration', () => {
  const wsFn = rulesText.slice(
    rulesText.indexOf('function isValidWorkspace'),
    rulesText.indexOf('function isValidPublicShare')
  );
  assert.ok(wsFn.includes("'biExplorer'"));
  assert.match(wsFn, /data\.biExplorer is map && data\.biExplorer\.size\(\) <= 8/);

  const wsBlock = rulesText.slice(
    rulesText.indexOf('match /workspaces/{workspaceId}'),
    rulesText.indexOf('match /shares/{shareToken}')
  );
  const ownerBranch = wsBlock.slice(wsBlock.indexOf('Tier 1 Action A:'), wsBlock.indexOf('Tier 1 Action B:'));
  const helperBranch = wsBlock.slice(wsBlock.indexOf('Tier 2 Action:'));
  assert.ok(ownerBranch.includes("'biExplorer'"));
  assert.ok(helperBranch.includes("'biExplorer'"));

  assert.ok(blueprint.entities.BrandWorkspaceDoc.properties.biExplorer);
});

test('21. Data Connectors workspace field is bounded and synced with blueprint for Owner & Helper collaboration', () => {
  const wsFn = rulesText.slice(
    rulesText.indexOf('function isValidWorkspace'),
    rulesText.indexOf('function isValidPublicShare')
  );
  assert.ok(wsFn.includes("'dataConnectors'"));
  assert.match(wsFn, /data\.dataConnectors is map && data\.dataConnectors\.size\(\) <= 8/);

  const wsBlock = rulesText.slice(
    rulesText.indexOf('match /workspaces/{workspaceId}'),
    rulesText.indexOf('match /shares/{shareToken}')
  );
  const ownerBranch = wsBlock.slice(wsBlock.indexOf('Tier 1 Action A:'), wsBlock.indexOf('Tier 1 Action B:'));
  const helperBranch = wsBlock.slice(wsBlock.indexOf('Tier 2 Action:'));
  assert.ok(ownerBranch.includes("'dataConnectors'"));
  assert.ok(helperBranch.includes("'dataConnectors'"));

  assert.ok(blueprint.entities.BrandWorkspaceDoc.properties.dataConnectors);
});

test('22. Cloud Proof Vault manifests and chunks enforce Master Gate, MIME allowlist, 500 KB bound, immutability, and anti-listing', () => {
  const manifestBlock = rulesText.slice(
    rulesText.indexOf('match /workspaces/{workspaceId}/proofFiles/{fileId}'),
    rulesText.indexOf('match /workspaces/{workspaceId}/proofFiles/{fileId}/chunks/{chunkId}')
  );
  assert.match(manifestBlock, /allow list: if false;/);
  assert.match(manifestBlock, /allow update: if false;/);
  assert.match(manifestBlock, /isWorkspaceMemberById\(workspaceId\)/);
  assert.match(manifestBlock, /incoming\(\)\.uploadedByRole == 'owner'/);
  assert.match(manifestBlock, /incoming\(\)\.uploadedByRole == 'helper'/);

  const chunkBlock = rulesText.slice(
    rulesText.indexOf('match /workspaces/{workspaceId}/proofFiles/{fileId}/chunks/{chunkId}')
  );
  assert.match(chunkBlock, /allow list: if false;/);
  assert.match(chunkBlock, /allow update: if false;/);
  assert.match(chunkBlock, /exists\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(workspaceId\)\/proofFiles\/\$\(fileId\)\)/);
  assert.match(chunkBlock, /incoming\(\)\.chunkIndex < get\(/);

  assert.match(rulesText, /data\.sizeBytes is int && data\.sizeBytes >= 1 && data\.sizeBytes <= 5242880/);
  assert.match(rulesText, /data\.chunkCount is int && data\.chunkCount >= 1 && data\.chunkCount <= 16/);
  assert.match(rulesText, /data\.dataBase64 is string && data\.dataBase64\.size\(\) >= 1 && data\.dataBase64\.size\(\) <= 500000/);
  assert.ok(blueprint.entities.ProofFileManifestDoc);
  assert.ok(blueprint.entities.ProofFileChunkDoc);
});


