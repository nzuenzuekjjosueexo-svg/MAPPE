# Security Summary

**Reviewed Files**: 36
**Issues Resolved**: 15

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Overly Broad Origin Allowlist | `server/src/security/guard.ts` | 135 | Any subdomain on shared PaaS hosts (`*.onrender.com`, `*.run.app`, `*.fly.dev`, etc.) was accepted by Socket.IO CORS/handshake validation. | High | Fixed | Replaced wildcard PaaS suffix matching with explicit `CORS_ORIGIN`, same-host `Host`/`X-Forwarded-Host`, exact `RENDER_EXTERNAL_URL`, and local/LAN hosts (`isAllowedOrigin`). |
| Missing HTTP Security Headers & CSP | `server/src/index.ts` | 57 | Express served responses without `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, or `x-powered-by` suppression. | Medium | Fixed | Disabled `x-powered-by`, added strict self-only CSP + security headers on every response, and self-hosted fonts in `client/src/main.tsx` (`client/index.html:34`). |
| Unthrottled HTTP Endpoints & Missing Honeypot Trap | `server/src/index.ts` | 83 | HTTP routes and static paths had no per-IP sliding rate limits or automated scraper trap. | Medium | Fixed | Added `SlidingRateLimiter` (`300/min` static, `60/min` pages) and `IpBlocklist` banning IPs for 30 minutes on `HONEYPOT_PATHS` (`/_trap/catalog`, `/api/tout`, `/.env`, etc.). |
| Socket Reconnection Bypassing Auth Rate Limits | `server/src/socket/handlers.ts` | 638 | Rate limiting existed only per `socket.id`, allowing an attacker to reconnect repeatedly to brute-force `login_account` or spam `claim_account` / `create_room` / `create_tournament`. | High | Fixed | Moved authentication + IP blocklist + IP `ws_connect` check into `io.use()` (`handlers.ts:638-664`) and layered per-IP (`ipRateLimiter`) and per-username (`user-login:<name>`) throttling on sensitive events (`handlers.ts:825-861, 963-970, 1507-1514`). |
| Unsanitized Control & Bidi Characters in Display Names | `server/src/utils/sanitize.ts` | 13 | Player and tournament names only trimmed whitespace, permitting `<` `>`, ASCII control chars, and Unicode bidirectional override characters. | Medium | Fixed | Added `sanitizeDisplayText()` to strip control characters, bidi overrides, and `<`/`>` before storing or broadcasting (`handlers.ts:806, 972, 1105`, `identity.ts:79`, `tournamentManager.ts`). |
| Unbounded List Queries (`SELECT *` & Uncapped Lists) | `server/src/db/postgresStore.ts` | 47 | Database queries used `SELECT *` and public room / tournament listings returned unbounded arrays. | Low | Fixed | Switched both `sqliteStore.ts:54` and `postgresStore.ts:47` to explicit column lists and capped `list_public_rooms` at 30 (`handlers.ts:530`) and `list_tournaments` at 50 (`tournamentManager.ts:33`). |
| Missing Data Erasure Flow | `server/src/socket/handlers.ts` | 919 | Users had no mechanism to delete their account, stats, credentials, or tournament history. | Medium | Fixed | Added `delete_account` socket handler (`handlers.ts:919-961`), transactional `deleteUser()` in SQLite and PostgreSQL (`postgresStore.ts:551`), and confirmation UI in `Profile.tsx`. |
| Cloud-Restore Paid Skin Self-Grant Bypass | `server/src/db/sqliteStore.ts` | 1926 | `restoreFirebaseProfile` evaluated `ensureEquippedSkinInPurchased` on client-supplied `input.skin` before authorization checks, allowing authenticated clients to auto-grant paid or locked skins as `'skin:<id>'`. | High | Fixed | Removed client `input.skin` from `ensureEquippedSkinInPurchased` in `sqliteStore.ts:1926` and `postgresStore.ts:1982` so only `existing.skin` is preserved while requested skins are checked strictly against owned/unlocked entitlements. |
| Missing Ban Checks on Bot, Random, Spectator & Tournament Entry | `server/src/socket/handlers.ts` | 1982 | Suspended users with an open Socket.IO connection could bypass moderation via `play_vs_bots`, `join_random_room`, `spectate_room`, `create_tournament`, or `join_tournament`. | Medium | Fixed | Added `getStore().getUserById` + `isUserBanned` checks returning `ACCOUNT_BANNED` across `play_vs_bots` (`1982`), `join_random_room` (`2282`), `spectate_room` (`2551`), `create_tournament` (`2938`), and `join_tournament` (`2983`). |
| Predictable PRNG in Economy & Daily Rewards | `server/src/game/economy.ts` | 420 | Mystery pack rarity upgrades, item rolls, and daily gift candidate selection defaulted to `Math.random`. | Medium | Fixed | Replaced `Math.random` defaults with `cryptoRandomFloat()` backed by `node:crypto` `randomInt(0, 0x1_0000_0000)` in `economy.ts:420-513` and `dailyRewards.ts:248-352`, preserving injectable `rng` for deterministic tests. |
| Firestore Nested Schema & List Validation Gaps | `firestore.rules` | 87 | `pendingPacks`, `dailyMilestonesClaimed`, `recentGiftHistory`, `seasonMeta.pendingReward.tierKey`, and `avatarUrl` lacked full key/enum/regex validation, and `firebase-blueprint.json` left nested schemas untyped. | Medium | Fixed | Added `isValidPendingPack`, `isValidDailyGiftHistoryEntry`, strict enum allowlists (`bois..prestige_2`, `[1, 3, 6]`), UTC/PNG/JPEG/WebP regexes in `firestore.rules:87-286` & `isValidUserAvatarMedia`, synced `firebase-blueprint.json`, linted cleanly, and deployed rules. |
| Redundant Firestore Reads & Unbounded Retry Loop | `client/src/utils/cloudProfile.ts` | 26 | Every profile/avatar save performed redundant `getDoc` pre-reads, and sync errors triggered an infinite 2.5s retry loop without surfacing quota/permission failures. | Medium | Fixed | Added `knownExistingProfiles` / `knownExistingAvatars` caches to issue direct `updateDoc` calls (`cloudProfile.ts:113-192`), and replaced infinite retries in `useGame.ts:3960-3999` with capped exponential backoff (`cloudRetryCountRef`, max 3 attempts) + UI error notice. |
| Service Worker Protocol-Relative Path Bypass | `client/public/sw.js` | 27 | Cache refresh/skin prefetch checked only `startsWith('/')`, permitting protocol-relative `//host/...` targets inside `REFRESH_PWA_ASSETS` / `CACHE_SKIN_PACK`. | Low | Fixed | Added `isSafeSameOriginPath()` (`sw.js:27-38`) rejecting `//`, whitespace, control characters, and cross-origin resolutions before fetching or caching shell/manifest/skin URLs. |
| Skin Catalogue & Preloader Test Drift | `client/src/utils/skins.test.ts` | — | Three unit tests expected the older 18-skin / 17-pack (510 files) catalogue after 10 illustrated packs and 3 pure-CSS streak skins were added. | Low | Fixed | Aligned `skins.test.ts` and `skinPreloader.test.ts` with the 31-skin catalogue (27 disk packs = 810 assets + `'aucun'` + 3 CSS-only streak skins); all 73 tests pass. |
| Transitive `ws` & `@grpc/grpc-js` Advisories | `package.json` | — | Dependency audit flagged transitive `ws` (HIGH memory DoS) and `@grpc/grpc-js` (HIGH/LOW) inside Socket.IO and Firebase SDK dependencies. | High | Fixed | Added `"overrides": { "ws": ">=8.23.1", "@grpc/grpc-js": ">=1.14.7" }` in `package.json`, reinstalled dependencies, and verified `bun audit` reports 0 vulnerabilities across 541 packages. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Database Credentials | `.env.example`, `server/src/db/index.ts` | Database URLs (`DATABASE_URL`) and `CORS_ORIGIN` are read exclusively from server `process.env`; `.env*` files are excluded in `.gitignore`, and client bundles contain zero secrets. |
| Authoritative Game State & Anti-Cheat | `server/src/game/turnManager.ts`, `server/src/socket/handlers.ts` | Deck shuffling, hands, legal card validation, scoring, XP, ELO, and trophies are computed exclusively on the server; clients send only card choices and never see hidden opponent hands (`sanitizeRoomForClient` at `handlers.ts:453`). |
| CSPRNG Economy & Card Shuffling | `server/src/game/economy.ts`, `server/src/game/dailyRewards.ts` | Mystery pack rarity upgrades, item rolls, and daily gifts default to `node:crypto` `randomInt` (`cryptoRandomFloat()`), preventing predictable roll outcomes. |
| Password Hashing & Timing-Safe Login | `server/src/identity.ts` | Passwords are hashed with `bcryptjs` (10 rounds, min length 8 / max 128) and `loginAccount` performs constant-work hash comparison even on unknown usernames (`identity.ts:201-207`). |
| SQL Query Safety | `server/src/db/sqliteStore.ts`, `server/src/db/postgresStore.ts` | Every SQLite and PostgreSQL statement uses bound parameters (`?` or `$1..$n`) and explicit transactions for multi-table updates. |
| Firestore Isolation, Quota & PII Separation | `firestore.rules`, `client/src/utils/cloudProfile.ts` | Owner-only UID access (`request.auth.uid == userId`), immutable `createdAt`, bounded/regex-checked arrays and nested objects, zero-PII separation (avatars stored in `/users/{uid}/media/avatar`), and cached existence tracking avoiding redundant `getDoc` reads. |
| Self-Hosted Fonts & Offline Cache | `client/src/main.tsx`, `client/public/sw.js` | All fonts (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`) are bundled locally via `@fontsource/*`; no external CDN or font requests are made, and `sw.js` enforces same-origin path safety while skipping honeypot paths. |

## PoC Verification

### Arbitrary Third-Party Origin Accepted by WebSocket Handshake

#### Summary
| Field | Value |
|---|---|
| Issue Type | Overly Permissive Cross-Origin Check |
| Impact | High |
| Affected File | `server/src/security/guard.ts:135` & `server/src/index.ts:162` |
| Test Scenario | `isAllowedOrigin('https://attaquant.onrender.com', 'la-mappe.onrender.com', { RENDER_EXTERNAL_URL: 'https://la-mappe.onrender.com' })` |

#### How It Was Fixed
Removed wildcard checks matching `*.onrender.com` and similar hosting domains. `isAllowedOrigin` now allows only explicitly configured `CORS_ORIGIN` entries, requests whose origin host matches the reverse-proxy `Host`/`X-Forwarded-Host`, the exact `RENDER_EXTERNAL_URL` origin, or local/LAN hosts when no production allowlist is set.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Browser on `https://attaquant.onrender.com` initiates Socket.IO handshake against `server/src/index.ts:169` (`allowRequest`). | Enters origin validation |
| 2 | `isAllowedOrigin(req.headers.origin, hostHeader)` executes at `server/src/security/guard.ts:135`. | Parses origin URL |
| 3 | `parsed.host !== hostHeader` (`attaquant.onrender.com !== la-mappe.onrender.com`), `parsed.origin !== RENDER_EXTERNAL_URL`, and hostname is not local/LAN (`guard.ts:158-175`). | Returns `false` (`allowRequest` invokes `callback(null, false)`) |

#### Conclusion
**Fix Verified** — Arbitrary third-party apps hosted on the same PaaS provider can no longer open authenticated Socket.IO sessions against La Mappe.

---

### Automated Scraper & Account Brute-Force via Reconnects

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing IP-Scoped Rate Limiting & Honeypot Block |
| Impact | High |
| Affected File | `server/src/index.ts:83` & `server/src/socket/handlers.ts:638,851` |
| Test Scenario | Burst >15 `login_account` attempts or >10 logins on `@cible` across fresh sockets, or HTTP `GET /_trap/catalog` |

#### How It Was Fixed
Added `ipBlocklist` and `ipRateLimiter` shared across HTTP middleware and Socket.IO `io.use()` + auth events (`claim_account`, `login_account`, `create_room`, `create_tournament`). Hitting a hidden honeypot path immediately bans the IP for 30 minutes across both HTTP and WebSockets.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Bot triggers `GET /_trap/catalog` (or repeats `login_account` on new sockets). | Reaches guard check |
| 2 | `server/src/index.ts:90` detects `HONEYPOT_PATHS.has(req.path)` and calls `ipBlocklist.block(clientIp, 30 * 60_000)` (or `handlers.ts:855-857` exceeds `checkIpLimit` / `user-login:<name>`). | IP flagged / throttled |
| 3 | Subsequent HTTP requests return `403` at `index.ts:84-86`, and Socket.IO handshakes reject with `ip_blocked` at `handlers.ts:641-643`. | **Handled Safely** |

#### Conclusion
**Fix Verified** — Automated enumeration, login brute-force across fresh sockets, and scraper crawls are blocked at both HTTP and WebSocket boundaries.

---

### Control & Bidirectional Character Injection in Player Names

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsanitized User-Supplied Text |
| Impact | Medium |
| Affected File | `server/src/utils/sanitize.ts:13` & `server/src/socket/handlers.ts:806` |
| Test Scenario | `set_display_name` or `create_room` with `"<script>alert(1)</script>\u202EAdmin\x00"` |

#### How It Was Fixed
Created `sanitizeDisplayText()` to strip ASCII control characters, Unicode directional overrides (`U+202A–U+202E`, `U+2066–U+2069`), and `<`/`>` characters before saving to SQLite/PostgreSQL or broadcasting room snapshots, alongside React's escaped text bindings and a `script-src 'self'` CSP.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client emits `set_display_name` with `"<script>alert(1)</script>\u202EAdmin\x00"`. | Enters socket handler |
| 2 | `handlers.ts:806` passes `payload?.displayName` to `sanitizeDisplayText()` (`sanitize.ts:13-21`). | Strips `<`, `>`, `\u202E`, `\x00` -> `"scriptalert(1)/scriptAdmin"` |
| 3 | Server enforces 20-character cap (`handlers.ts:811`, `identity.ts:79`) and client renders string via JSX text nodes under `script-src 'self'` CSP. | **Handled Safely** |

#### Conclusion
**Fix Verified** — Crafted names cannot inject HTML tags, execute scripts, or spoof right-to-left text layout.

---

### Cloud-Restore Paid Skin Self-Grant Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Trusted Entitlement Elevation |
| Impact | High |
| Affected File | `server/src/db/sqliteStore.ts:1926`, `server/src/db/postgresStore.ts:1982` & `server/src/security-and-db.test.ts:493` |
| Test Scenario | Authenticated novice account invokes `restoreFirebaseProfile` with `{ skin: 'magma', purchasedCosmetics: [] }` |

#### How It Was Fixed
Removed the client-supplied `input.skin` candidate from `ensureEquippedSkinInPurchased(...)` so only the server's pre-existing `existing.skin` is normalized into `purchasedCosmetics`. Requested skins from the cloud payload are then checked strictly against persisted purchases, unlocked achievements, and progression rules.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Novice account (0 games, 0 purchases) triggers `restoreFirebaseProfile` with `{ skin: 'magma', purchasedCosmetics: [] }` (`security-and-db.test.ts:493-505`). | Enters store transaction |
| 2 | `sqliteStore.ts:1926-1929` (`postgresStore.ts:1982-1985`) calls `ensureEquippedSkinInPurchased(existing.skin, mergedPurchased)` without trusting `input.skin`. | `'skin:magma'` is not added |
| 3 | Skin entitlement verification rejects `'magma'` and falls back to `'aucun'`; `clamped.user.skin === 'aucun'` and `purchasedCosmetics.includes('skin:magma') === false` (`security-and-db.test.ts:509-510`). | **Handled Safely** |

#### Conclusion
**Fix Verified** — Manipulated Firestore documents or modified client payloads can no longer self-grant paid or prestige skins during profile restoration.

---

### Suspended Account Room, Bot, Spectator & Tournament Entry

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Moderation Enforcement Across Socket Entrypoints |
| Impact | Medium |
| Affected File | `server/src/socket/handlers.ts:1982,2282,2551,2938,2983` |
| Test Scenario | Already-connected banned user emits `play_vs_bots`, `join_random_room`, `spectate_room`, `create_tournament`, or `join_tournament` |

#### How It Was Fixed
Added `getStore().getUserById(currentUserId)` and `isUserBanned(storedUser)` checks at the top of all five handlers, returning `ACCOUNT_BANNED` with the formatted suspension message before creating or joining any room or tournament.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User is suspended after their Socket.IO handshake completed, then emits `join_random_room` or `spectate_room` (`handlers.ts:2272`, `2551`). | Enters event handler |
| 2 | Handler queries `getStore().getUserById(currentUserId)` and evaluates `isUserBanned(storedUser)` (`handlers.ts:2281-2285`, `2937-2941`, `2982-2986`). | Detects active ban |
| 3 | Server immediately invokes `ack?.(serverError('ACCOUNT_BANNED', formatBanMessage(storedUser)))` and returns before touching matchmaking or room state. | **Handled Safely** |

#### Conclusion
**Fix Verified** — Suspended accounts are uniformly blocked from all room, bot, matchmaking, spectator, and tournament flows even on pre-existing WebSocket connections.

---

### Weak Economy PRNG & Firestore Schema / Avatar Poisoning

#### Summary
| Field | Value |
|---|---|
| Issue Type | Predictable PRNG & Underspecified Firestore Nested Validation |
| Impact | Medium |
| Affected File | `server/src/game/economy.ts:420`, `server/src/game/dailyRewards.ts:248` & `firestore.rules:87-286` |
| Test Scenario | Mystery pack upgrade/daily gift rolls without custom RNG; direct Firestore write injecting invalid `pendingPacks[0]`, `tierKey: 'hack'`, or `avatarUrl: 'data:image/svg+xml;...'` |

#### How It Was Fixed
Switched default RNG in `economy.ts` and `dailyRewards.ts` to `cryptoRandomFloat()` (`node:crypto` `randomInt`), tightened `firestore.rules` with `isValidPendingPack`, `isValidDailyGiftHistoryEntry`, strict enum lists (`tierKey`, `dailyMilestonesClaimed`), and `isValidUserAvatarMedia` image allowlists, and redeployed rules.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Player opens a Mystery Pack or claims a daily gift (`economy.ts:428,513`, `dailyRewards.ts:254,352`). | Calls `cryptoRandomFloat()` via `node:crypto` `randomInt` |
| 2 | Attacker attempts direct Firestore write to `/users/{uid}` with forged `tierKey` or SVG `avatarUrl`. | Evaluates `isValidSeasonMeta` (`firestore.rules:206`) / `isValidUserAvatarMedia` |
| 3 | Firestore rules reject malformed nested objects, unknown keys, out-of-range fields, and non-PNG/JPEG/WebP/Googleusercontent avatars at the rule boundary. | **Handled Safely** |

#### Conclusion
**Fix Verified** — Economy rolls use cryptographic randomness and malformed client writes are rejected at the Firestore security rules layer (linted cleanly and deployed).

---

### Service Worker Protocol-Relative Path Injection

#### Summary
| Field | Value |
|---|---|
| Issue Type | Loose Path Prefix Check (`//evil.example/...`) |
| Impact | Low |
| Affected File | `client/public/sw.js:27-38,42,59,114` |
| Test Scenario | Window posts `{ type: 'REFRESH_PWA_ASSETS', manifestUrl: '//evil.example/manifest.webmanifest', iconUrls: ['//evil.example/a.png'] }` |

#### How It Was Fixed
Implemented `isSafeSameOriginPath(url, requiredPrefix)` to reject non-strings, protocol-relative `//` prefixes, whitespace/control characters, and any URL whose `new URL(url, self.location.origin)` origin differs from `self.location.origin`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `sw.js` `message` listener receives `REFRESH_PWA_ASSETS` (`sw.js:112`) or `CACHE_SKIN_PACK` (`sw.js:134`). | Extracts target URLs |
| 2 | `manifestUrl`, `refreshShellUrls`, and `cacheSkinPackUrls` filter inputs through `isSafeSameOriginPath()` (`sw.js:27-38,42,59,114`). | Rejects `//evil.example/...` (`url.startsWith('//')` is `true`) |
| 3 | Only verified same-origin shell/manifest/skin paths are fetched and written to Cache Storage. | **Handled Safely** |

#### Conclusion
**Fix Verified** — Protocol-relative and cross-origin URLs cannot be fetched or cached by the Service Worker.
