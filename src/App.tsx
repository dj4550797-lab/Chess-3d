import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { initWizardChess } from './wizardChessEngine.js';
import {
  commitOnlineMove,
  createOnlineRoom,
  ensurePlayerProfile,
  finishOnlineGame,
  getStageMeta,
  joinOnlineRoom,
  normalizeRoomCode,
  recordMyMatchOutcome,
  ROOM_CODE_PATTERN,
  sendRoomMessage,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  subscribePlayerProfile,
  subscribeToOnlineRoom,
  subscribeToRoomMessages,
  type OnlineMoveData,
  type OnlineRoomData,
  type PieceType,
  type PlayerProfileData,
  type PromotionType,
  type RoomMessageData,
  type StageId,
} from './firebaseMultiplayer';
import { MultiplayerModal } from './components/MultiplayerModal';
import { RoomLiveDrawer } from './components/RoomLiveDrawer';

interface WizardChessEngineAPI {
  toggleUI?: (force?: boolean) => void;
  setStageTheme?: (stageId: string) => void;
  enterOnlineRoom?: (opts: {
    code: string;
    color: 'w' | 'b';
    room: OnlineRoomData;
    onLocalMove: (move: {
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
    }) => void;
    onLocalReset: (nextResetCount: number, isFinished: boolean) => void;
    onLocalGameOver: (winner: 'w' | 'b' | 'draw') => void;
  }) => void;
  syncOnlineRoomState?: (room: OnlineRoomData, moves: OnlineMoveData[]) => void;
  leaveOnlineRoom?: () => void;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
  senderColor: 'w' | 'b';
}

function getEngine(): WizardChessEngineAPI | undefined {
  return (window as unknown as { wizardChess?: WizardChessEngineAPI }).wizardChess;
}

export default function App() {
  const initializedRef = useRef(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Online Multiplayer State
  const [mpModalOpen, setMpModalOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [myProfile, setMyProfile] = useState<PlayerProfileData | null>(null);
  const [whiteProfile, setWhiteProfile] = useState<PlayerProfileData | null>(null);
  const [blackProfile, setBlackProfile] = useState<PlayerProfileData | null>(null);

  const [activeRoom, setActiveRoom] = useState<OnlineRoomData | null>(null);
  const [activeColor, setActiveColor] = useState<'w' | 'b'>('w');
  const [roomMoves, setRoomMoves] = useState<OnlineMoveData[]>([]);
  const [roomMessages, setRoomMessages] = useState<RoomMessageData[]>([]);
  const [roomDrawerOpen, setRoomDrawerOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [floatingReaction, setFloatingReaction] = useState<FloatingReaction | null>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);

  const [mpBusy, setMpBusy] = useState(false);
  const [mpStatus, setMpStatus] = useState('');
  const [mpError, setMpError] = useState('');
  const [exportingHtml, setExportingHtml] = useState(false);

  const latestRoomRef = useRef<OnlineRoomData | null>(null);
  const latestMovesRef = useRef<OnlineMoveData[]>([]);
  const roomUnsubRef = useRef<(() => void) | null>(null);
  const msgUnsubRef = useRef<(() => void) | null>(null);
  const pendingInviteCodeRef = useRef<string | null>(null);
  const recordedRoomsRef = useRef<Set<string>>(new Set());
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const messagesHydratedRef = useRef(false);
  const roomDrawerOpenRef = useRef(false);
  const reactionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    roomDrawerOpenRef.current = roomDrawerOpen;
    if (roomDrawerOpen) {
      setUnreadChatCount(0);
    }
  }, [roomDrawerOpen]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    initWizardChess();

    // Check if opened via a ?room=XXXX invite link
    const params = new URLSearchParams(window.location.search);
    const inviteCode = normalizeRoomCode(params.get('room') || '');
    if (ROOM_CODE_PATTERN.test(inviteCode)) {
      pendingInviteCodeRef.current = inviteCode;
      setMpModalOpen(true);
      setMpStatus(`Invite detected for Room ${inviteCode}. Sign in to join your opponent.`);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeAuth((nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (nextUser) {
        ensurePlayerProfile(nextUser).catch(() => {
          // Non-fatal if profile sync fails offline
        });
      } else {
        setMyProfile(null);
      }
    });
    return unsub;
  }, []);

  // Subscribe to signed-in user's own career win/loss/draw stats
  useEffect(() => {
    if (!user?.uid) {
      setMyProfile(null);
      return;
    }
    return subscribePlayerProfile(user.uid, (profile) => {
      setMyProfile(profile);
    });
  }, [user?.uid]);

  // Subscribe to White & Black players' career win/loss/draw stats while in a room
  useEffect(() => {
    if (!activeRoom?.whiteUid) {
      setWhiteProfile(null);
      return;
    }
    return subscribePlayerProfile(activeRoom.whiteUid, (profile) => {
      setWhiteProfile(profile);
    });
  }, [activeRoom?.whiteUid]);

  useEffect(() => {
    if (!activeRoom?.blackUid) {
      setBlackProfile(null);
      return;
    }
    return subscribePlayerProfile(activeRoom.blackUid, (profile) => {
      setBlackProfile(profile);
    });
  }, [activeRoom?.blackUid]);

  // Automatically record each participant's win/loss/draw once when the room finishes
  useEffect(() => {
    if (!activeRoom || !user) return;
    if (activeRoom.status !== 'finished' || !activeRoom.winner) return;
    if (recordedRoomsRef.current.has(activeRoom.code)) return;

    recordedRoomsRef.current.add(activeRoom.code);
    const outcome: 'win' | 'loss' | 'draw' =
      activeRoom.winner === 'draw'
        ? 'draw'
        : activeRoom.winner === activeColor
          ? 'win'
          : 'loss';

    recordMyMatchOutcome(outcome).catch(() => {
      // Allow retry if transient error
      recordedRoomsRef.current.delete(activeRoom.code);
    });
  }, [activeRoom, activeColor, user]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSheetOpen(false);
        setMpModalOpen(false);
        setExitConfirmOpen(false);
      }
    };
    const handleResize = () => {
      if (window.innerWidth > 768) {
        setMobileSheetOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (roomUnsubRef.current) {
        roomUnsubRef.current();
        roomUnsubRef.current = null;
      }
      if (msgUnsubRef.current) {
        msgUnsubRef.current();
        msgUnsubRef.current = null;
      }
      if (reactionTimerRef.current) {
        window.clearTimeout(reactionTimerRef.current);
      }
    };
  }, []);

  const performExitRoom = useCallback(async (forfeitActiveMatch: boolean) => {
    const currentRoom = latestRoomRef.current;
    setExitConfirmOpen(false);

    if (
      forfeitActiveMatch &&
      currentRoom &&
      currentRoom.status === 'playing' &&
      currentRoom.whiteUid &&
      currentRoom.blackUid
    ) {
      const mySide: 'w' | 'b' =
        currentRoom.whiteUid === user?.uid ? 'w' : 'b';
      const opponentSide: 'w' | 'b' = mySide === 'w' ? 'b' : 'w';
      recordedRoomsRef.current.add(currentRoom.code);
      try {
        await finishOnlineGame(currentRoom.code, opponentSide);
        await recordMyMatchOutcome('loss');
      } catch {
        // Proceed with exit even if opponent finalized simultaneously
      }
    }

    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
    if (msgUnsubRef.current) {
      msgUnsubRef.current();
      msgUnsubRef.current = null;
    }
    latestRoomRef.current = null;
    latestMovesRef.current = [];
    seenMessageIdsRef.current.clear();
    messagesHydratedRef.current = false;

    setActiveRoom(null);
    setRoomMoves([]);
    setRoomMessages([]);
    setRoomDrawerOpen(false);
    setUnreadChatCount(0);
    setFloatingReaction(null);
    setMpError('');
    setMpStatus(
      forfeitActiveMatch
        ? 'You forfeited and exited the room. Returned to Single-Player vs AI mode.'
        : 'Exited online room. Returned to Single-Player vs AI mode.'
    );
    getEngine()?.leaveOnlineRoom?.();
    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // Ignore on file:// origins
    }
    setMpModalOpen(false);
  }, [user?.uid]);

  const handleRequestExitRoom = useCallback(() => {
    const currentRoom = latestRoomRef.current;
    if (
      currentRoom &&
      currentRoom.status === 'playing' &&
      currentRoom.whiteUid &&
      currentRoom.blackUid
    ) {
      setMpModalOpen(false);
      setExitConfirmOpen(true);
      return;
    }
    void performExitRoom(false);
  }, [performExitRoom]);

  const attachRoomSession = useCallback(
    (code: string, color: 'w' | 'b', initialRoom: OnlineRoomData) => {
      if (roomUnsubRef.current) {
        roomUnsubRef.current();
        roomUnsubRef.current = null;
      }
      if (msgUnsubRef.current) {
        msgUnsubRef.current();
        msgUnsubRef.current = null;
      }
      latestRoomRef.current = initialRoom;
      latestMovesRef.current = [];
      seenMessageIdsRef.current.clear();
      messagesHydratedRef.current = false;

      setActiveRoom(initialRoom);
      setActiveColor(color);
      setRoomMoves([]);
      setRoomMessages([]);
      setUnreadChatCount(0);
      setRoomDrawerOpen(window.innerWidth > 960);

      const engine = getEngine();
      engine?.enterOnlineRoom?.({
        code,
        color,
        room: initialRoom,
        onLocalMove: (move) => {
          commitOnlineMove(code, move).catch((err) => {
            setMpError(err instanceof Error ? err.message : 'Failed to sync move.');
          });
        },
        // Anti-cheat: online reset is disabled; clicking the post-match action exits the room
        onLocalReset: () => {
          handleRequestExitRoom();
        },
        onLocalGameOver: (winner) => {
          finishOnlineGame(code, winner).catch(() => {
            // Ignored if opponent already finalized match state
          });
        },
      });

      const unsubRoom = subscribeToOnlineRoom(
        code,
        (updatedRoom) => {
          latestRoomRef.current = updatedRoom;
          setActiveRoom(updatedRoom);
          getEngine()?.syncOnlineRoomState?.(updatedRoom, latestMovesRef.current);
        },
        (updatedMoves) => {
          latestMovesRef.current = updatedMoves;
          setRoomMoves(updatedMoves);
          if (latestRoomRef.current) {
            getEngine()?.syncOnlineRoomState?.(latestRoomRef.current, updatedMoves);
          }
        },
        (err) => {
          setMpError(err.message);
        }
      );
      roomUnsubRef.current = unsubRoom;

      const unsubMsgs = subscribeToRoomMessages(
        code,
        (messages) => {
          setRoomMessages(messages);

          if (!messagesHydratedRef.current) {
            messages.forEach((m) => seenMessageIdsRef.current.add(m.id));
            messagesHydratedRef.current = true;
            return;
          }

          let newCount = 0;
          let latestEmojiMsg: RoomMessageData | null = null;
          for (const msg of messages) {
            if (!seenMessageIdsRef.current.has(msg.id)) {
              seenMessageIdsRef.current.add(msg.id);
              newCount++;
              if (msg.kind === 'emoji') {
                latestEmojiMsg = msg;
              }
            }
          }

          if (newCount > 0 && !roomDrawerOpenRef.current) {
            setUnreadChatCount((prev) => prev + newCount);
          }

          if (latestEmojiMsg) {
            setFloatingReaction({
              id: latestEmojiMsg.id,
              emoji: latestEmojiMsg.text,
              senderName: latestEmojiMsg.senderName,
              senderColor: latestEmojiMsg.senderColor,
            });
            if (reactionTimerRef.current) {
              window.clearTimeout(reactionTimerRef.current);
            }
            reactionTimerRef.current = window.setTimeout(() => {
              setFloatingReaction(null);
            }, 2600);
          }
        },
        (err) => {
          setMpError(err.message);
        }
      );
      msgUnsubRef.current = unsubMsgs;

      try {
        window.history.replaceState({}, '', `?room=${code}`);
      } catch {
        // Ignore history errors on file:// origins
      }
    },
    [handleRequestExitRoom]
  );

  const handleJoinRoom = useCallback(
    async (rawCode: string) => {
      setMpError('');
      setMpBusy(true);
      try {
        const res = await joinOnlineRoom(rawCode);
        attachRoomSession(res.code, res.color, res.room);
        setMpStatus(
          `Joined ${getStageMeta(res.room.stage).label} Room ${res.code} as ${res.color === 'w' ? 'White' : 'Black'}!`
        );
        setMpModalOpen(false);
      } catch (err) {
        setMpError(err instanceof Error ? err.message : 'Could not join room.');
      } finally {
        setMpBusy(false);
      }
    },
    [attachRoomSession]
  );

  // Auto-join invited ?room=XXXX once signed in
  useEffect(() => {
    if (!authLoading && user && pendingInviteCodeRef.current && !activeRoom && !mpBusy) {
      const codeToJoin = pendingInviteCodeRef.current;
      pendingInviteCodeRef.current = null;
      handleJoinRoom(codeToJoin);
    }
  }, [authLoading, user, activeRoom, mpBusy, handleJoinRoom]);

  const handleCreateRoom = async (preferredColor: 'w' | 'b', stage: StageId) => {
    setMpError('');
    setMpBusy(true);
    try {
      const res = await createOnlineRoom(preferredColor, stage);
      attachRoomSession(res.code, res.color, res.room);
      setMpStatus(
        `${getStageMeta(stage).label} Room ${res.code} created! Share the code or invite link.`
      );
    } catch (err) {
      setMpError(err instanceof Error ? err.message : 'Could not create room.');
    } finally {
      setMpBusy(false);
    }
  };

  const handleSendMessage = async (kind: 'text' | 'emoji', text: string) => {
    if (!activeRoom) return;
    try {
      await sendRoomMessage(activeRoom.code, {
        senderColor: activeColor,
        kind,
        text,
      });
    } catch (err) {
      setMpError(err instanceof Error ? err.message : 'Failed to send message.');
    }
  };

  const handleSignIn = async () => {
    setMpError('');
    setMpBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setMpError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.'
      );
    } finally {
      setMpBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (activeRoom) {
      await performExitRoom(activeRoom.status === 'playing');
    }
    await signOutUser();
  };

  const handleExportSingleHtml = async () => {
    setExportingHtml(true);
    setMpError('');
    try {
      for (const endpoint of ['/wizard-chess-single.html', '/api/export-single-html']) {
        try {
          const res = await fetch(endpoint);
          if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
            const htmlText = await res.text();
            if (htmlText.includes('__EMBEDDED_GLB_B64__')) {
              const blob = new Blob([htmlText], { type: 'text/html;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'wizard-chess-online-single.html';
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
              setMpStatus('Downloaded standalone single-file HTML (wizard-chess-online-single.html).');
              return;
            }
          }
        } catch {
          // Try next endpoint or client-side fallback
        }
      }

      const cache =
        (window as unknown as { __WIZARD_CHESS_B64_CACHE__?: Record<string, string> })
          .__WIZARD_CHESS_B64_CACHE__ || {};
      const clone = document.documentElement.cloneNode(true) as HTMLElement;
      const rootDiv = clone.querySelector('#root');
      if (rootDiv) rootDiv.innerHTML = '';
      const headEl = clone.querySelector('head');
      if (headEl && Object.keys(cache).length > 0) {
        const script = document.createElement('script');
        script.textContent = `window.__EMBEDDED_GLB_B64__=${JSON.stringify(cache)};`;
        headEl.insertBefore(script, headEl.firstChild);
      }
      const htmlStr = '<!DOCTYPE html>\n' + clone.outerHTML;
      const blob = new Blob([htmlStr], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'wizard-chess-online-single.html';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMpStatus('Downloaded single-file HTML copy!');
    } catch (err) {
      setMpError(err instanceof Error ? err.message : 'Failed to export single HTML.');
    } finally {
      setExportingHtml(false);
    }
  };

  const handleRestoreUI = () => {
    const engine = getEngine();
    if (engine?.toggleUI) {
      engine.toggleUI(false);
    } else {
      document.body.classList.remove('cinematic-ui-hidden');
      const btnHide = document.getElementById('btn-hide-ui');
      if (btnHide) btnHide.textContent = 'Hide UI [H]';
    }
  };

  const bothConnected = Boolean(activeRoom?.whiteUid && activeRoom?.blackUid);
  const activeStage = getStageMeta(activeRoom?.stage);

  return (
    <>
      <div id="loading-overlay">
        <div className="loader-title">Wizard Chess</div>
        <div className="loader-bar-wrap">
          <div className="loader-bar" id="loader-bar"></div>
        </div>
        <div id="loader-text">Summoning Sanctum Architecture &amp; Sculpted Pieces...</div>
      </div>

      <div id="canvas-container"></div>

      {/* Floating Emoji Reaction Popup */}
      {floatingReaction && (
        <div
          key={floatingReaction.id}
          className="floating-emoji-toast"
          role="status"
          aria-live="polite"
        >
          <span className="floating-emoji-icon">{floatingReaction.emoji}</span>
          <span className="floating-emoji-sender">
            {floatingReaction.senderColor === 'w' ? '♔' : '♚'} {floatingReaction.senderName}
          </span>
        </div>
      )}

      <button
        type="button"
        className="hud-btn mobile-only-restore-ui"
        id="btn-mobile-show-ui"
        onClick={handleRestoreUI}
        title="Show HUD Controls"
      >
        Show UI
      </button>

      <div id="hud-top">
        <div className="hud-group" id="hud-left">
          <div className="brand-pill">
            <span className="brand-title">Wizard Chess</span>
          </div>
          <div className="status-pill" id="status-pill">
            <span className="turn-dot" id="turn-dot"></span>
            <span id="turn-text">White to Move</span>
            <span className="mode-badge" id="mode-badge">Playing as White</span>
          </div>
          {activeRoom && (
            <button
              type="button"
              className="hud-btn active mp-room-badge"
              id="mp-room-badge"
              onClick={() => setRoomDrawerOpen((prev) => !prev)}
              title="Toggle Player Details, Live Moves & Chat"
            >
              {activeStage.badge} {activeStage.label} • {activeRoom.code} ({bothConnected ? 'Live' : 'Waiting'})
            </button>
          )}
        </div>

        <button
          type="button"
          className={`hud-btn mobile-controls-trigger ${mobileSheetOpen ? 'active' : ''}`}
          id="btn-mobile-controls"
          aria-expanded={mobileSheetOpen}
          aria-controls="hud-right"
          onClick={() => setMobileSheetOpen((prev) => !prev)}
        >
          {mobileSheetOpen ? 'Close' : 'Controls'}
        </button>

        <div
          className={`mobile-sheet-backdrop ${mobileSheetOpen ? 'open' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            setMobileSheetOpen(false);
          }}
          aria-hidden="true"
        ></div>

        <div
          className={`hud-group ${mobileSheetOpen ? 'mobile-sheet-open' : ''}`}
          id="hud-right"
        >
          <div
            className="mobile-sheet-handle-wrap"
            onClick={(e) => {
              e.stopPropagation();
              setMobileSheetOpen(false);
            }}
            aria-hidden="true"
          >
            <div className="mobile-sheet-handle"></div>
          </div>

          <div className="mobile-sheet-header">
            <span className="mobile-sheet-title">Controls</span>
            <button
              type="button"
              className="mobile-sheet-close"
              id="btn-mobile-sheet-close"
              onClick={(e) => {
                e.stopPropagation();
                setMobileSheetOpen(false);
              }}
              aria-label="Close Controls"
            >
              Close ✕
            </button>
          </div>

          <div className="mobile-sheet-section-label">Game Actions</div>

          <button
            type="button"
            className={`hud-btn ${activeRoom ? 'active' : 'primary'}`}
            id="btn-online-room"
            title="Create or join an online multiplayer opponent room"
            onClick={() => {
              setMobileSheetOpen(false);
              setMpModalOpen(true);
            }}
          >
            {activeRoom ? `Room: ${activeRoom.code}` : 'Online Room'}
          </button>

          {activeRoom && (
            <>
              <button
                type="button"
                className={`hud-btn ${roomDrawerOpen ? 'active' : ''}`}
                id="btn-room-panel"
                title="Show player stats, move feed, chat, and emojis"
                onClick={() => {
                  setMobileSheetOpen(false);
                  setRoomDrawerOpen((prev) => !prev);
                }}
              >
                {roomDrawerOpen
                  ? 'Hide Chat'
                  : unreadChatCount > 0
                    ? `Chat (${unreadChatCount})`
                    : 'Players & Chat'}
              </button>
              <button
                type="button"
                className="hud-btn danger"
                id="btn-exit-room"
                title="Exit this online room and return to single-player"
                onClick={() => {
                  setMobileSheetOpen(false);
                  handleRequestExitRoom();
                }}
              >
                Exit Room
              </button>
            </>
          )}

          <button
            className="hud-btn"
            id="btn-side-toggle"
            title="Switch between Playing as White and Playing as Black"
            onClick={() => setMobileSheetOpen(false)}
          >
            Play as Black
          </button>
          <button
            className="hud-btn"
            id="btn-ai-move"
            title="Let the AI make the next move immediately"
            onClick={() => setMobileSheetOpen(false)}
          >
            AI Move
          </button>
          <button
            className="hud-btn"
            id="btn-reset"
            title="Start a fresh game on the altar"
            style={{ display: activeRoom ? 'none' : undefined }}
            onClick={() => setMobileSheetOpen(false)}
          >
            New Game
          </button>

          <div className="hud-divider" aria-hidden="true"></div>
          <div className="mobile-sheet-section-label">
            <span>Camera Views</span>
            <span className="mobile-sheet-section-sub">Tap active view to flip</span>
          </div>

          <button
            className="hud-btn active"
            id="btn-cam-player"
            title="Player Camera (Click again to flip White / Black view)"
          >
            Player Cam
          </button>
          <button
            className="hud-btn"
            id="btn-cam-top"
            title="Overhead Board View (Click again to flip White / Black orientation)"
          >
            Overhead
          </button>
          <button
            className="hud-btn"
            id="btn-cam-side"
            title="Side Profile View (Click again to switch East / West side)"
          >
            Side
          </button>
          <button
            className="hud-btn"
            id="btn-cam-wide"
            title="Wide Cathedral View (Click again to switch North Rose / South Narthex)"
          >
            Cathedral
          </button>

          <div className="hud-divider" aria-hidden="true"></div>
          <div className="mobile-sheet-section-label">Display &amp; Gestures</div>

          <button
            className="hud-btn"
            id="btn-hide-ui"
            title="Toggle HUD visibility (Shortcut: H)"
            onClick={() => setMobileSheetOpen(false)}
          >
            Hide UI [H]
          </button>

          <div className="mobile-sheet-hint">
            <strong>Touch:</strong> Tap Piece to Move &nbsp;•&nbsp; 1-Finger Drag: Orbit &nbsp;•&nbsp; 2-Finger Drag: Pan &nbsp;•&nbsp; Pinch: Zoom
          </div>
        </div>
      </div>

      {/* Live Room Details, Move Feed, Win Stats & Chat Drawer */}
      {activeRoom && (
        <RoomLiveDrawer
          room={activeRoom}
          myColor={activeColor}
          whiteProfile={whiteProfile}
          blackProfile={blackProfile}
          moves={roomMoves}
          messages={roomMessages}
          open={roomDrawerOpen}
          onToggleOpen={() => setRoomDrawerOpen((prev) => !prev)}
          onSendMessage={handleSendMessage}
          onRequestExit={handleRequestExitRoom}
          unreadCount={unreadChatCount}
        />
      )}

      <div id="hud-bottom">
        <div className="hint-pill" id="controls-hint">
          <strong>Controls:</strong> Click Piece to Move &nbsp;•&nbsp; Left-Drag: Orbit &nbsp;•&nbsp; Right-Drag: Pan &nbsp;•&nbsp; Scroll: Zoom &nbsp;•&nbsp; WASD + R/F: Fly Cam &nbsp;•&nbsp; H: Hide UI
        </div>
        <div className="captured-pill" id="captured-tray"></div>
      </div>

      <div id="checkmate-overlay" role="status" aria-live="polite">
        <div className="checkmate-banner">
          <div className="checkmate-ornament">✦ &nbsp; Sanctum Judgment &nbsp; ✦</div>
          <div className="checkmate-crown" id="checkmate-crown">♔</div>
          <div className="checkmate-title" id="checkmate-title">Checkmate</div>
          <div className="checkmate-rule"></div>
          <div className="checkmate-subtitle" id="checkmate-subtitle">
            White Triumphs • The Black King Has Fallen
          </div>
          <div className="checkmate-actions">
            <button className="checkmate-btn" id="btn-checkmate-replay">
              Replay King Fall
            </button>
            <button className="checkmate-btn" id="btn-checkmate-newgame">
              {activeRoom ? 'Exit Room' : 'New Game'}
            </button>
            <button className="checkmate-btn secondary" id="btn-checkmate-dismiss">
              Dismiss
            </button>
          </div>
        </div>
      </div>

      {/* In-App Forfeit Confirmation Dialog */}
      {exitConfirmOpen && activeRoom && (
        <div
          className="mp-modal-backdrop open"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-confirm-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setExitConfirmOpen(false);
          }}
        >
          <div className="mp-confirm-card">
            <div className="mp-modal-kicker">✦ &nbsp; Fair Play Warning &nbsp; ✦</div>
            <h3 id="exit-confirm-title" className="mp-confirm-title">
              Forfeit &amp; Exit Room {activeRoom.code}?
            </h3>
            <p className="mp-confirm-text">
              This match is currently in progress. Exiting now will count as a forfeit—your opponent will be awarded the win and a loss will be added to your record.
            </p>
            <div className="mp-room-footer-actions">
              <button
                type="button"
                className="mp-secondary-btn"
                onClick={() => setExitConfirmOpen(false)}
              >
                Keep Playing
              </button>
              <button
                type="button"
                className="mp-danger-btn"
                id="btn-confirm-forfeit-exit"
                onClick={() => void performExitRoom(true)}
              >
                Forfeit &amp; Exit
              </button>
            </div>
          </div>
        </div>
      )}

      <MultiplayerModal
        open={mpModalOpen}
        onClose={() => setMpModalOpen(false)}
        user={user}
        myProfile={myProfile}
        whiteProfile={whiteProfile}
        blackProfile={blackProfile}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        activeRoom={activeRoom}
        activeColor={activeColor}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onRequestExitRoom={handleRequestExitRoom}
        onExportSingleHtml={handleExportSingleHtml}
        exportingHtml={exportingHtml}
        busy={mpBusy}
        statusMsg={mpStatus}
        errorMsg={mpError}
      />
    </>
  );
}
