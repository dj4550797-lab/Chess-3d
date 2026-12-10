import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Blueprint-synchronized validation constants (matches firebase-blueprint.json & firestore.rules)
export const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,8}$/;
export const UID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const MAX_DISPLAY_NAME_LENGTH = 60;
export const MAX_LAST_MOVE_TEXT_LENGTH = 80;
export const MAX_MESSAGE_LENGTH = 200;

export const ALLOWED_PROMOTIONS = ['queen', 'rook', 'bishop', 'knight'] as const;
export type PromotionType = (typeof ALLOWED_PROMOTIONS)[number];

export const ALLOWED_PIECE_TYPES = [
  'pawn',
  'rook',
  'knight',
  'bishop',
  'queen',
  'king',
] as const;
export type PieceType = (typeof ALLOWED_PIECE_TYPES)[number];

export const STAGE_OPTIONS = [
  {
    id: 'india_championship',
    label: 'India Championship',
    badge: '🇮🇳',
    subtitle: 'Saffron & Emerald Grand Finals',
  },
  {
    id: 'royal_sanctum',
    label: 'Royal Sanctum',
    badge: '🏰',
    subtitle: 'Classic Golden Cathedral Altar',
  },
  {
    id: 'grandmaster_arena',
    label: 'Grandmaster Arena',
    badge: '⚔️',
    subtitle: 'Crimson Knight Duel Chamber',
  },
  {
    id: 'world_masters',
    label: 'World Masters',
    badge: '🌍',
    subtitle: 'Sapphire Global Championship',
  },
  {
    id: 'blitz_cup',
    label: 'Blitz Cup',
    badge: '⚡',
    subtitle: 'Electric High-Speed Tournament',
  },
  {
    id: 'champions_league',
    label: 'Champions League',
    badge: '🏆',
    subtitle: 'Imperial Crown Stage',
  },
] as const;

export type StageId = (typeof STAGE_OPTIONS)[number]['id'];

export const ALLOWED_STAGES: readonly StageId[] = STAGE_OPTIONS.map((s) => s.id);

export function getStageMeta(stageId?: string) {
  return STAGE_OPTIONS.find((s) => s.id === stageId) || STAGE_OPTIONS[1];
}

export const QUICK_EMOJIS = [
  { emoji: '👏', label: 'Well played' },
  { emoji: '🔥', label: 'Fire move' },
  { emoji: '👑', label: 'King' },
  { emoji: '⚔️', label: 'Battle' },
  { emoji: '😮', label: 'Surprised' },
  { emoji: '😂', label: 'Laugh' },
  { emoji: '🤝', label: 'Good game' },
  { emoji: '🙏', label: 'Namaste' },
] as const;

const PIECE_LABELS: Record<PieceType, string> = {
  pawn: 'Pawn',
  rook: 'Rook',
  knight: 'Knight',
  bishop: 'Bishop',
  queen: 'Queen',
  king: 'King',
};

const PIECE_ICONS: Record<'w' | 'b', Record<PieceType, string>> = {
  w: {
    king: '♔',
    queen: '♕',
    rook: '♖',
    bishop: '♗',
    knight: '♘',
    pawn: '♙',
  },
  b: {
    king: '♚',
    queen: '♛',
    rook: '♜',
    bishop: '♝',
    knight: '♞',
    pawn: '♟',
  },
};

export function getPieceLabel(pieceType?: string): string {
  if (pieceType && pieceType in PIECE_LABELS) {
    return PIECE_LABELS[pieceType as PieceType];
  }
  return 'Piece';
}

export function getPieceIcon(color: 'w' | 'b', pieceType?: string): string {
  const safeType: PieceType =
    pieceType && pieceType in PIECE_LABELS ? (pieceType as PieceType) : 'pawn';
  return PIECE_ICONS[color][safeType];
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export interface PlayerProfileData {
  uid: string;
  displayName: string;
  wins: number;
  losses: number;
  draws: number;
  gamesPlayed: number;
  updatedAt?: unknown;
}

export interface OnlineRoomData {
  code: string;
  hostUid: string;
  stage: StageId;
  whiteUid: string;
  whiteName: string;
  blackUid: string;
  blackName: string;
  status: 'waiting' | 'playing' | 'finished';
  turn: 'w' | 'b';
  moveCount: number;
  resetCount: number;
  lastMoveText: string;
  winner: '' | 'w' | 'b' | 'draw';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OnlineMoveData {
  epoch: number;
  seq: number;
  playerUid: string;
  color: 'w' | 'b';
  pieceType: PieceType;
  capturedType: '' | PieceType;
  notation: string;
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  promotion: PromotionType;
  createdAt?: unknown;
}

export interface RoomMessageData {
  id: string;
  senderUid: string;
  senderName: string;
  senderColor: 'w' | 'b';
  kind: 'text' | 'emoji';
  text: string;
  createdAt?: unknown;
}

export function sanitizeDisplayName(user: User, fallback: string): string {
  const raw = (user.displayName || fallback).trim().replace(/\s+/g, ' ');
  return raw.slice(0, MAX_DISPLAY_NAME_LENGTH) || fallback;
}

export function normalizeRoomCode(input: string): string {
  return String(input || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function subscribeAuth(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

// =========================================================================
// Player Profile & Match Record (/players/{uid})
// =========================================================================
export async function ensurePlayerProfile(user: User): Promise<PlayerProfileData | null> {
  if (!user || !UID_PATTERN.test(user.uid)) return null;
  const profileRef = doc(db, 'players', user.uid);
  const profilePath = `players/${user.uid}`;
  const displayName = sanitizeDisplayName(user, 'Wizard Player');

  try {
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      const initial: PlayerProfileData = {
        uid: user.uid,
        displayName,
        wins: 0,
        losses: 0,
        draws: 0,
        gamesPlayed: 0,
        updatedAt: serverTimestamp(),
      };
      await setDoc(profileRef, initial);
      return initial;
    }

    const existing = snap.data() as PlayerProfileData;
    if (existing.displayName !== displayName) {
      await updateDoc(profileRef, {
        displayName,
        updatedAt: serverTimestamp(),
      });
      return { ...existing, displayName };
    }
    return existing;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export function subscribePlayerProfile(
  uid: string,
  onProfile: (profile: PlayerProfileData | null) => void
): Unsubscribe {
  if (!uid || !UID_PATTERN.test(uid)) {
    onProfile(null);
    return () => {};
  }
  const profilePath = `players/${uid}`;
  return onSnapshot(
    doc(db, 'players', uid),
    (snap) => {
      if (snap.exists()) {
        onProfile(snap.data() as PlayerProfileData);
      } else {
        onProfile(null);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, profilePath);
      } catch {
        onProfile(null);
      }
    }
  );
}

export async function recordMyMatchOutcome(
  outcome: 'win' | 'loss' | 'draw'
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !UID_PATTERN.test(user.uid)) return;

  const profileRef = doc(db, 'players', user.uid);
  const profilePath = `players/${user.uid}`;
  const displayName = sanitizeDisplayName(user, 'Wizard Player');

  try {
    let snap = await getDoc(profileRef);
    if (!snap.exists()) {
      await setDoc(profileRef, {
        uid: user.uid,
        displayName,
        wins: 0,
        losses: 0,
        draws: 0,
        gamesPlayed: 0,
        updatedAt: serverTimestamp(),
      });
      snap = await getDoc(profileRef);
    }

    const current = snap.data() as PlayerProfileData;
    const nextGames = (current.gamesPlayed || 0) + 1;

    if (outcome === 'win') {
      await updateDoc(profileRef, {
        wins: (current.wins || 0) + 1,
        gamesPlayed: nextGames,
        displayName,
        updatedAt: serverTimestamp(),
      });
    } else if (outcome === 'loss') {
      await updateDoc(profileRef, {
        losses: (current.losses || 0) + 1,
        gamesPlayed: nextGames,
        displayName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, {
        draws: (current.draws || 0) + 1,
        gamesPlayed: nextGames,
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }
}

// =========================================================================
// Online Rooms (/rooms/{roomCode})
// =========================================================================
export async function createOnlineRoom(
  preferredColor: 'w' | 'b',
  stage: StageId = 'india_championship'
): Promise<{ code: string; color: 'w' | 'b'; room: OnlineRoomData }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google before creating an online room.');
  }
  if (!UID_PATTERN.test(user.uid)) {
    throw new Error('Invalid user identifier.');
  }

  const side: 'w' | 'b' = preferredColor === 'b' ? 'b' : 'w';
  const safeStage: StageId = ALLOWED_STAGES.includes(stage)
    ? stage
    : 'india_championship';
  const displayName = sanitizeDisplayName(
    user,
    side === 'w' ? 'White Wizard' : 'Black Wizard'
  );

  let chosenCode = '';
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = generateRoomCode();
    if (!ROOM_CODE_PATTERN.test(candidate)) continue;
    const roomPath = `rooms/${candidate}`;
    try {
      const existingSnap = await getDoc(doc(db, 'rooms', candidate));
      if (!existingSnap.exists()) {
        chosenCode = candidate;
        break;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, roomPath);
    }
  }

  if (!chosenCode) {
    throw new Error('Could not allocate an open room code. Please try again.');
  }

  const roomData: OnlineRoomData = {
    code: chosenCode,
    hostUid: user.uid,
    stage: safeStage,
    whiteUid: side === 'w' ? user.uid : '',
    whiteName: side === 'w' ? displayName : '',
    blackUid: side === 'b' ? user.uid : '',
    blackName: side === 'b' ? displayName : '',
    status: 'waiting',
    turn: 'w',
    moveCount: 0,
    resetCount: 0,
    lastMoveText: '',
    winner: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const roomPath = `rooms/${chosenCode}`;
  try {
    await setDoc(doc(db, 'rooms', chosenCode), roomData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, roomPath);
  }

  return {
    code: chosenCode,
    color: side,
    room: roomData,
  };
}

export async function joinOnlineRoom(
  rawCode: string
): Promise<{ code: string; color: 'w' | 'b'; room: OnlineRoomData }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google before joining an online room.');
  }

  const code = normalizeRoomCode(rawCode);
  if (!ROOM_CODE_PATTERN.test(code)) {
    throw new Error('Please enter a valid 4-character Room Code (letters & numbers).');
  }

  const roomRef = doc(db, 'rooms', code);
  const roomPath = `rooms/${code}`;
  let snap;
  try {
    snap = await getDoc(roomRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, roomPath);
  }

  if (!snap.exists()) {
    throw new Error(`Room ${code} was not found. Double-check the code with your opponent.`);
  }

  const data = snap.data() as OnlineRoomData;

  if (data.whiteUid === user.uid) {
    return { code, color: 'w', room: data };
  }
  if (data.blackUid === user.uid) {
    return { code, color: 'b', room: data };
  }

  if (data.status !== 'waiting') {
    throw new Error(`Room ${code} is already ${data.status === 'finished' ? 'finished' : 'full'}.`);
  }

  if (data.whiteUid === '') {
    const whiteName = sanitizeDisplayName(user, 'White Wizard');
    try {
      await updateDoc(roomRef, {
        whiteUid: user.uid,
        whiteName,
        status: 'playing',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, roomPath);
    }
    return {
      code,
      color: 'w',
      room: { ...data, whiteUid: user.uid, whiteName, status: 'playing' },
    };
  }

  if (data.blackUid === '') {
    const blackName = sanitizeDisplayName(user, 'Black Wizard');
    try {
      await updateDoc(roomRef, {
        blackUid: user.uid,
        blackName,
        status: 'playing',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, roomPath);
    }
    return {
      code,
      color: 'b',
      room: { ...data, blackUid: user.uid, blackName, status: 'playing' },
    };
  }

  throw new Error(`Room ${code} already has two players.`);
}

export async function commitOnlineMove(
  code: string,
  move: {
    epoch: number;
    seq: number;
    color: 'w' | 'b';
    pieceType: PieceType;
    capturedType?: '' | PieceType;
    notation: string;
    fromR: number;
    fromC: number;
    toR: number;
    toC: number;
    promotion?: PromotionType;
  }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  if (!ROOM_CODE_PATTERN.test(code)) return;

  const promotion: PromotionType = ALLOWED_PROMOTIONS.includes(move.promotion || 'queen')
    ? (move.promotion || 'queen')
    : 'queen';
  const pieceType: PieceType = ALLOWED_PIECE_TYPES.includes(move.pieceType)
    ? move.pieceType
    : 'pawn';
  const capturedType: '' | PieceType =
    move.capturedType && ALLOWED_PIECE_TYPES.includes(move.capturedType)
      ? move.capturedType
      : '';

  const clampCoord = (v: number) => Math.max(0, Math.min(7, Math.trunc(v)));
  const fromR = clampCoord(move.fromR);
  const fromC = clampCoord(move.fromC);
  const toR = clampCoord(move.toR);
  const toC = clampCoord(move.toC);
  if (fromR === toR && fromC === toC) return;

  const files = 'abcdefgh';
  const fallbackNotation = `${files[fromC]}${8 - fromR} → ${files[toC]}${8 - toR}`;
  const notation = (move.notation || fallbackNotation).trim().slice(0, 40) || fallbackNotation;

  const sideName = move.color === 'w' ? 'White' : 'Black';
  const pieceLabel = getPieceLabel(pieceType);
  const captureSuffix = capturedType ? ` (${getPieceLabel(capturedType)})` : '';
  const lastMoveText = `${sideName} ${pieceLabel} ${notation}${captureSuffix}`.slice(
    0,
    MAX_LAST_MOVE_TEXT_LENGTH
  );

  const epoch = 0; // Anti-cheat: mid-game reset is disabled so epoch is locked at 0
  const seq = Math.max(1, Math.min(500, Math.trunc(move.seq)));
  const moveId = `${epoch}_${seq}`;

  const roomRef = doc(db, 'rooms', code);
  const moveRef = doc(db, 'rooms', code, 'moves', moveId);

  const batch = writeBatch(db);
  batch.set(moveRef, {
    epoch,
    seq,
    playerUid: user.uid,
    color: move.color,
    pieceType,
    capturedType,
    notation,
    fromR,
    fromC,
    toR,
    toC,
    promotion,
    createdAt: serverTimestamp(),
  });
  batch.update(roomRef, {
    turn: move.color === 'w' ? 'b' : 'w',
    moveCount: seq,
    lastMoveText,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${code}/moves/${moveId}`);
  }
}

export async function finishOnlineGame(
  code: string,
  winner: 'w' | 'b' | 'draw'
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !ROOM_CODE_PATTERN.test(code)) return;
  const roomRef = doc(db, 'rooms', code);
  try {
    await updateDoc(roomRef, {
      status: 'finished',
      winner,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (!msg.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}`);
    }
  }
}

export function subscribeToOnlineRoom(
  code: string,
  onRoomChange: (room: OnlineRoomData) => void,
  onMovesChange: (moves: OnlineMoveData[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const roomPath = `rooms/${code}`;
  const movesPath = `rooms/${code}/moves`;

  const unsubRoom = onSnapshot(
    doc(db, 'rooms', code),
    (snap) => {
      if (snap.exists()) {
        onRoomChange(snap.data() as OnlineRoomData);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, roomPath);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const movesQuery = query(
    collection(db, 'rooms', code, 'moves'),
    orderBy('seq', 'asc'),
    limit(500)
  );

  const unsubMoves = onSnapshot(
    movesQuery,
    (snapshot) => {
      const list: OnlineMoveData[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as OnlineMoveData);
      });
      onMovesChange(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, movesPath);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  return () => {
    unsubRoom();
    unsubMoves();
  };
}

// =========================================================================
// In-Room Chat & Emoji Reactions (/rooms/{roomCode}/messages/{messageId})
// =========================================================================
export async function sendRoomMessage(
  code: string,
  payload: {
    senderColor: 'w' | 'b';
    kind: 'text' | 'emoji';
    text: string;
  }
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !ROOM_CODE_PATTERN.test(code)) return;

  const cleanText = String(payload.text || '')
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH);
  if (!cleanText) return;

  const senderName = sanitizeDisplayName(
    user,
    payload.senderColor === 'w' ? 'White Wizard' : 'Black Wizard'
  );
  const messagesPath = `rooms/${code}/messages`;

  try {
    await addDoc(collection(db, 'rooms', code, 'messages'), {
      senderUid: user.uid,
      senderName,
      senderColor: payload.senderColor,
      kind: payload.kind === 'emoji' ? 'emoji' : 'text',
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, messagesPath);
  }
}

export function subscribeToRoomMessages(
  code: string,
  onMessagesChange: (messages: RoomMessageData[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const messagesPath = `rooms/${code}/messages`;
  const messagesQuery = query(
    collection(db, 'rooms', code, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(50)
  );

  return onSnapshot(
    messagesQuery,
    (snapshot) => {
      const list: RoomMessageData[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Omit<RoomMessageData, 'id'>;
        list.push({ id: docSnap.id, ...data });
      });
      onMessagesChange(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, messagesPath);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
