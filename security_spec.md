# La Mappe — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership & Zero PII**:
   - Every `/users/{userId}` document belongs strictly to `request.auth.uid == userId` (`ownerId == request.auth.uid`).
   - No `email`, phone number, or credential hash is stored in Firestore.
   - Because access is keyed solely by verified Firebase `request.auth.uid` (never `request.auth.token.email`), both Google and Email/Password accounts can safely persist their own profile without email spoofing risk.
2. **No Directory Scraping**:
   - `allow list: if false;` on `/users/{userId}` and `/users/{userId}/media/{mediaId}` prevents any user from enumerating accounts.
3. **Master Gate on Subcollections**:
   - `/users/{userId}/media/avatar` validates parent existence and ownership via `get(/databases/$(database)/documents/users/$(userId)).data.ownerId == request.auth.uid` and strictly limits `mediaId == 'avatar'`.
4. **Immutable Lineage & Temporal Integrity**:
   - `ownerId` and `createdAt` are immutable once created.
   - `createdAt` (on create) and `updatedAt` (on create & update) must equal `request.time`.
5. **Bounded Types & Allowlists**:
   - All cosmetic IDs, `displayName` (`<= 20` chars), numeric stats (`elo` 100..10000, `level` 1..60, `gamesPlayed >= 0`, etc.), `achievements` (`list <= 20` matching static achievement ID allowlist), and `avatarUrl` (`<= 80000` chars) are bounded and reject extra/ghost fields (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Read or write `/users/uid1` with `auth = null`.
2. **Cross-User Spoofed Create**: Authenticated as `uid2`, create `/users/uid1` with `ownerId: "uid1"` or `ownerId: "uid2"`.
3. **Cross-User Read/Update/Delete**: Authenticated as `uid2`, `get`, `update`, or `delete` `/users/uid1`.
4. **Collection List Scrape**: Authenticated as `uid1`, execute `list` query on `/users`.
5. **Shadow / Ghost Field Injection (Create & Update)**: Include `{ isAdmin: true }` or `{ role: "admin" }` on `/users/uid1`.
6. **Immutable `ownerId` / `createdAt` Hijack on Update**: Update `/users/uid1` changing `ownerId` to `"uid2"` or backdating `createdAt`.
7. **Forged Client Timestamp**: Create or update `/users/uid1` with a hardcoded client `Date` for `createdAt` or `updatedAt` instead of `serverTimestamp()` (`request.time`).
8. **Oversized `displayName` Buffer Attack**: Set `displayName` to 21+ characters (e.g. `"A".repeat(250)`).
9. **Path Variable Poisoning**: Access `/users/` with oversized (>128 chars) or illegal-character ID (`"uid$bad/foo"`), or subdoc `/users/uid1/media/arbitrary_id` (`!= 'avatar'`).
10. **Invalid Stat Type / Out-of-Range Poisoning**: Set `level: 999`, `elo: -50`, or `wins: "999"` (string instead of int).
11. **Array Guard / Achievement Injection**: Set `achievements: ["fake_god_mode"]` or inject >20 elements into `achievements`.
12. **Subcollection Orphan / Oversized Avatar**: Write `/users/uid1/media/avatar` before parent `/users/uid1` exists, or write `avatarUrl` > 80,000 characters.
