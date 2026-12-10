# Wizard Chess 3D Multiplayer Security Specification

## Collections & Access Matrix

1. **`/players/{uid}`** (Non-PII Public Scoreboard Profile)
   - `list`: Denied (`false`) to prevent player enumeration/scraping.
   - `get`: Signed-in users with valid `uid` format (allows live fetching of opponent display name and win/loss/draw totals). Contains zero PII (no email, phone, or private metadata).
   - `create`: Verified owner (`uid == request.auth.uid`) with exact schema (`uid`, `displayName`, `wins: 0`, `losses: 0`, `draws: 0`, `updatedAt == request.time`).
   - `update`: Verified owner only, strict Action-Based whitelist:
     - Action 1: Update `displayName` + `updatedAt`.
     - Action 2: Increment exactly one outcome counter (`wins`, `losses`, or `draws`) by `+1` + `updatedAt`.
   - `delete`: Denied (`false`).

2. **`/rooms/{roomCode}`**
   - `list`: Denied (`false`) to prevent room scraping.
   - `get`: Signed-in users when room does not yet exist, is `waiting`, or caller is a seated participant (`whiteUid` or `blackUid`).
   - `create`: Verified user claiming either White or Black seat, `status == 'waiting'`, `moveCount == 0`, `resetCount == 0`, `winner == ''`, `createdAt == updatedAt == request.time`.
   - `update`: Verified user on non-`finished` room only; strict immutable fields (`code`, `hostUid`, `createdAt`) and 5 whitelisted actions (Join White, Join Black, Commit Atomic Move, Record Terminal Outcome, Mid-Game Reset).
   - `delete`: Denied (`false`).

3. **`/rooms/{roomCode}/moves/{moveId}`**
   - `get` / `list`: Room participants only (`isRoomParticipantByPath`).
   - `create`: Verified active turn player, strict schema + `moveId == epoch_seq`, atomically verified against parent room via `get` and `getAfter`.
   - `update` / `delete`: Denied (`false`, append-only log).

4. **`/rooms/{roomCode}/messages/{messageId}`**
   - `get` / `list`: Room participants only (`isRoomParticipantByPath`).
   - `create`: Verified room participant with `senderUid == request.auth.uid`, strict length bounds (`text <= 280`, `emoji <= 16`, at least one non-empty), `createdAt == request.time`.
   - `update` / `delete`: Denied (`false`, immutable chat log).
