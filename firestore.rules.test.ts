/**
 * Security Rules Verification Checklist for Wizard Chess 3D Multiplayer
 * Covers: /players/{uid}, /rooms/{roomCode}, /rooms/{roomCode}/moves/{moveId}, /rooms/{roomCode}/messages/{messageId}
 */
export const SECURITY_RULE_TEST_MATRIX = [
  {
    id: 'players-no-list',
    collection: '/players/{uid}',
    expect: 'deny',
    scenario: 'Unauthenticated or signed-in user attempts bulk list on /players',
  },
  {
    id: 'players-create-zero-stats',
    collection: '/players/{uid}',
    expect: 'allow',
    scenario: 'Verified user creates own profile with wins=0, losses=0, draws=0',
  },
  {
    id: 'players-block-fake-wins',
    collection: '/players/{uid}',
    expect: 'deny',
    scenario: 'Owner attempts to jump wins by +50 in a single update',
  },
  {
    id: 'rooms-no-list',
    collection: '/rooms/{roomCode}',
    expect: 'deny',
    scenario: 'User attempts to list all active multiplayer rooms',
  },
  {
    id: 'rooms-atomic-move',
    collection: '/rooms/{roomCode}/moves/{moveId}',
    expect: 'allow',
    scenario: 'Turn player commits move doc atomically with room turn/moveCount increment',
  },
  {
    id: 'messages-participant-only',
    collection: '/rooms/{roomCode}/messages/{messageId}',
    expect: 'deny',
    scenario: 'Non-participant attempts to read or post messages in another room',
  },
  {
    id: 'messages-valid-emoji-chat',
    collection: '/rooms/{roomCode}/messages/{messageId}',
    expect: 'allow',
    scenario: 'Seated room participant sends bounded chat message or emoji reaction',
  },
];
