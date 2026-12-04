# NEXUS Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`settings`, `profiles`, `backups`) belongs strictly to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. Subcollection writes require the parent `/users/{userId}` document to exist (Master Gate).
3. All document IDs (`userId`, `settingId`, `profileId`, `backupId`) match `^[a-zA-Z0-9_\-]+$` and are bounded to 128 characters.
4. `ownerId` and `createdAt` are immutable after document creation. All `createdAt` (on create) and `updatedAt` (on create/update) equal `request.time`.
5. Keypad profiles hold 1 to 15 pages; backup snapshots hold 0 to 25 profiles; all string fields have explicit `.size()` ceilings.
6. Backups are immutable snapshots (no updates permitted; only create, get, list by owner, and delete).

## 2. Dirty Dozen Adversarial Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated read**: Anonymous `get(/users/alice)` without `request.auth`.
2. **Unverified email write**: Authenticated user with `email_verified: false` creating `/users/alice`.
3. **Cross-tenant read**: Authenticated `bob` reading `/users/alice/profiles/vscode`.
4. **Cross-tenant list**: Authenticated `bob` listing `/users/alice/backups`.
5. **Owner spoofing**: `alice` creating `/users/alice/profiles/p1` with `ownerId: "bob"`.
6. **Shadow ghost field**: `alice` creating `/users/alice` with extra field `isAdmin: true`.
7. **Immutable field tampering**: `alice` updating `/users/alice/profiles/vscode` and modifying `createdAt` or `ownerId`.
8. **Client timestamp forgery**: `alice` creating `/users/alice/profiles/p1` with a past client timestamp instead of `request.time`.
9. **ID poisoning**: `alice` creating `/users/alice/profiles/../../../etc` or a 200-char ID.
10. **Array flooding**: `alice` creating `/users/alice/profiles/p1` with 20 pages (>15 max).
11. **Value type poisoning**: `alice` updating `/users/alice/settings/preferences` with `dragSpeed: "fast"` or `deadZonePx: 999`.
12. **Immutable snapshot mutation**: `alice` attempting `update` on `/users/alice/backups/snap1`.
