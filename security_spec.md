# Security Specification — Telegram-Style Messenger

## 1. Data Invariants
1. **Identity & Email Verification**: Every write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **PII Isolation**: User email is stored exclusively in `/users/{userId}/private/info` and is readable/writable only by `isOwner(userId)` or `isAdmin()`. Public `/users/{userId}` never stores emails, phones, or addresses.
3. **Blue Checkmark & Ban Integrity**: Normal users cannot set `isVerified: true` or `isBanned: true` on creation, nor mutate `isVerified` or `isBanned` on update. Only `isAdmin()` (bootstrapped `badcooling66@gmail.com` with `email_verified == true` or verified record in `/admins/{uid}`) may toggle `isVerified` or `isBanned`.
4. **Username Uniqueness**: `/usernames/{username}` enforces `^[a-z0-9_]{3,32}$` and binds `uid == request.auth.uid`. Users cannot hijack another user's username.
5. **Chat Membership Gate**: Every message read/create/update/delete under `/chats/{chatId}/messages/{messageId}` validates parent membership via `exists(/databases/$(database)/documents/chats/$(chatId)/members/$(request.auth.uid))` (or public channel read/admin). Banned users (`isBanned == true`) are blocked from posting.
6. **Temporal & Schema Integrity**: All `createdAt`/`updatedAt` timestamps must match `request.time`. All strings/arrays have explicit `.size()` bounds and strict `keys().hasAll(...)` / `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)` checks.
7. **Stars Supply & Admin Monopoly**: Regular users start at `starsBalance == 0` and cannot increment their own `starsBalance`. Only `isAdmin()` has unlimited Stars and may grant `starsBalance` to any user. Peer Star transfers require exact zero-sum atomic balance transfer (`get`/`getAfter`).
8. **NFT Minting & Ownership Integrity**: Creating `/nftGifts/{giftId}` by a non-admin requires atomic subtraction of `priceStars` (`>= minPriceForRarity(rarity)`) from the sender's `starsBalance`. Only the NFT `ownerId` may pin or transfer an owned NFT.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Verification on Signup**: Creating `/users/{uid}` with `isVerified: true` as a regular user -> `PERMISSION_DENIED`.
2. **Shadow Blue-Tick Update**: Updating `/users/{uid}` with `{ displayName: "Hack", isVerified: true }` -> `PERMISSION_DENIED`.
3. **Admin Privilege Escalation**: Creating `/admins/{uid}` as a non-admin user -> `PERMISSION_DENIED`.
4. **PII Theft**: Reading `/users/{otherUid}/private/info` as a non-owner non-admin -> `PERMISSION_DENIED`.
5. **Username Hijack**: Overwriting `/usernames/taken_handle` owned by another UID -> `PERMISSION_DENIED`.
6. **Unauthorized Chat Read**: Listing `/chats/{privateChatId}/messages` without being in `/chats/{privateChatId}/members/{uid}` -> `PERMISSION_DENIED`.
7. **Sender Spoofing**: Creating a message in `/chats/{chatId}/messages/{msgId}` with `senderId != request.auth.uid` -> `PERMISSION_DENIED`.
8. **Timestamp Forgery**: Creating a message with backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Creating a document with an oversized or invalid-character ID (`"../bad id!"`) -> `PERMISSION_DENIED`.
10. **Payload Bomb / Denial of Wallet**: Sending `text` > 4200 chars or `attachmentData` > 550000 chars or `reactions` > 30 items -> `PERMISSION_DENIED`.
11. **Non-Member Inbox Injection**: Writing `/users/{victimUid}/chats/{chatId}` without an atomic `chats/{chatId}/members/{victimUid}` record -> `PERMISSION_DENIED`.
12. **Email Spoofing**: Attempting admin access with matching email claim where `email_verified == false` -> `PERMISSION_DENIED`.
13. **Self-Minting Stars**: Regular user updating own `/users/{uid}` with `{ starsBalance: 999999 }` -> `PERMISSION_DENIED`.
14. **Free NFT Forgery**: Regular user creating `/nftGifts/{giftId}` without an atomic `starsBalance` deduction >= `minPriceForRarity` -> `PERMISSION_DENIED`.
