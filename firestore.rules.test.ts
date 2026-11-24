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



