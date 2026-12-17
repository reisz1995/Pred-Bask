# Security Specification: Pred/Bask Favorites

## 1. Data Invariants
1. Favorites at `/users/{userId}/favorites/{gameId}` belong strictly to `userId` (`request.auth.uid == userId` with verified Google email `request.auth.token.email_verified == true`).
2. `userId` and `gameId` path variables must match `^[a-zA-Z0-9_-]+$` and stay within 128 characters.
3. Document `gameId` field must equal the `{gameId}` path parameter and never change on update.
4. All creates must specify `addedAt == request.time` and `updatedAt == request.time`.
5. All updates must preserve `addedAt == resource.data.addedAt` and set `updatedAt == request.time`.
6. Updates must strictly match a named action (`anchors`, `snapshots`, or `metadata`) via `affectedKeys().hasOnly(...)`.
7. Shadow/unlisted fields are strictly rejected on both create and update.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/uid1/favorites/123`.
2. Cross-user read/list/write by `uid2` targeting `/users/uid1/favorites/123`.
3. Unverified email token attempting create/update on `/users/uid1/favorites/123`.
4. Path ID poisoning with 500-char or special-char `{gameId}` (`../admin`).
5. Create with mismatched `data.gameId != gameId`.
6. Create with shadow field `isAdmin: true` or `extraProp: "x"`.
7. Create with client-forged `addedAt` timestamp instead of `request.time`.
8. Update attempting to overwrite `addedAt` or `gameId`.
9. Update with wrong field types (`preGameTotal: "220"` string instead of number).
10. Create/update with oversized `league` (> 120 chars) or `notes` (> 2000 chars).
11. Create/update with invalid `status` enum (`"hacked"`).
12. Create/update with `snapshots` containing an unlisted slot (`q1Start`) or non-map `payload`.
