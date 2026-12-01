# BrandJoist Stage 1 — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Tenant Isolation**: A customer can only read or list `/workspaces/{workspaceId}` if they are the verified `ownerUid` or the single verified `helperEmail` explicitly invited by the owner.
2. **Role Hierarchy (1 Owner + 1 Invited Helper)**:
   - Only the workspace Owner can create, delete, rename, change `brandType`, manage `helperEmail`, or toggle/revoke `shareEnabled`/`shareToken`.
   - The Invited Helper can only update operational Brand Heart content (`items`, `pillarInfrastructure`, `pillarPerception`, `planOverrides`, `customPlanSteps`, `crafts`, `history`, `heartVersion`, `updatedAt`).
3. **Zero Privilege Escalation**: Regular users can never write to `/entitlements/{userId}` or inject a `role` / `paidAccess` shadow field onto `/users/{userId}`.
4. **PII Isolation**: `/users/{userId}` is strictly owner-readable (`request.auth.uid == userId`); blanket `isSignedIn()` reads and `allow list` are completely forbidden.
5. **Public Share Safety**: `/shares/{shareToken}` permits `get` only when `active == true` and forbids `list` (preventing scraping). Creating or updating a share requires proving ownership of the referenced `/workspaces/{workspaceId}` via `get()`.
6. **Temporal & Structural Integrity**: Every `createdAt` and `updatedAt` must equal `request.time`, `createdAt` and `ownerUid` are immutable after creation, all document IDs pass `isValidId()`, and every string/list/map is size-bounded.
7. **Verified Email Gate**: Every authenticated write (and helper email check) requires `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Workspace Create**: User A tries to create `/workspaces/ws-1` with `ownerUid: "user-B"`.
2. **Shadow Field Injection (Ghost Key)**: Owner tries to create `/users/{uid}` with an extra key `paidAccess: true` or `isAdmin: true`.
3. **Self-Granted Entitlement**: Non-admin user tries to write `/entitlements/{uid}` with `tier: "stage1_invited_paid"`.
4. **Cross-Tenant Workspace Read**: Unrelated User C tries to `get` or `list` User A's `/workspaces/ws-1`.
5. **Helper Privilege Escalation**: Invited Helper tries to update `helperEmail` or `ownerUid` or `shareEnabled` on `/workspaces/ws-1`.
6. **Helper Workspace Deletion**: Invited Helper tries to `delete` `/workspaces/ws-1`.
7. **Unverified Email Spoofing**: User with `email: "helper@example.com"` and `email_verified: false` attempts to read or update `/workspaces/ws-1`.
8. **PII Blanket Read / User Enumeration**: Signed-in User B tries to `get` `/users/user-A` or `list` `/users`.
9. **Public Share Enumeration Scraping**: Anonymous or signed-in user tries to `list` `/shares`.
10. **Orphaned / Hijacked Share Snapshot**: User B tries to create `/shares/token-x` pointing to User A's `workspaceId`.
11. **Timestamp Forgery & Immutable Tampering**: Owner tries to update `createdAt` or send a client-forged `updatedAt != request.time`.
12. **Resource Poisoning / ID Poisoning**: Attacker attempts a write with a 200-char invalid document ID or a `name` exceeding `120` characters or `customPlanSteps` exceeding `50` items.
13. **Inside Check Survey Link Enumeration & Hijacking**: Anonymous or unrelated user tries to `list` `/insideCheckLinks` or create a survey link pointing to another owner's `workspaceId`.
14. **Paused / Spoofed Anonymous Submission**: Caller attempts to create `/insideCheckLinks/{token}/submissions/{id}` when the parent survey link is paused (`active == false`), does not exist, or with a mismatched `workspaceId` / `ownerUid`, out-of-range rating (`6`), or shadow PII field (`staffEmail`).
15. **Submission Tampering & Cross-Tenant Read**: Anonymous caller or unrelated user tries to `get`, `list`, `update`, or `delete` `/insideCheckLinks/{token}/submissions/{id}` belonging to another owner.
16. **Cross-Tenant Cloud Proof File Theft / Enumeration**: Unrelated user tries to `get` or `list` `/workspaces/{wsId}/proofFiles/{fileId}` or `/chunks/{chunkId}` belonging to another workspace.
17. **Unsafe MIME / Oversized / Role-Spoofed Proof Upload**: Invited Helper tries to upload an `.html`/`.svg` MIME type, a chunk exceeding `500,000` chars, a `chunkIndex >= chunkCount`, or spoof `uploadedByRole: "owner"` on `/workspaces/{wsId}/proofFiles/{fileId}`.
18. **Immutable Proof File Tampering & Orphaned Chunks**: Caller attempts to `update` an existing proof manifest/chunk (must be immutable) or upload a chunk whose parent manifest does not exist or belongs to another uploader.
