import { useEffect, useRef, useState } from 'react';
import {
  getPieceIcon,
  getPieceLabel,
  getStageMeta,
  QUICK_EMOJIS,
  type OnlineMoveData,
  type OnlineRoomData,
  type PlayerProfileData,
  type RoomMessageData,
} from '../firebaseMultiplayer';

interface RoomLiveDrawerProps {
  room: OnlineRoomData;
  myColor: 'w' | 'b';
  whiteProfile: PlayerProfileData | null;
  blackProfile: PlayerProfileData | null;
  moves: OnlineMoveData[];
  messages: RoomMessageData[];
  open: boolean;
  onToggleOpen: () => void;
  onSendMessage: (kind: 'text' | 'emoji', text: string) => Promise<void>;
  onRequestExit: () => void;
  unreadCount: number;
}

function formatRecord(profile: PlayerProfileData | null): string {
  if (!profile) return '0W • 0L • 0D';
  return `${profile.wins || 0}W • ${profile.losses || 0}L • ${profile.draws || 0}D`;
}

function getWinRate(profile: PlayerProfileData | null): string {
  if (!profile || !profile.gamesPlayed) return 'New';
  const pct = Math.round(((profile.wins || 0) / profile.gamesPlayed) * 100);
  return `${pct}% WR`;
}

export function RoomLiveDrawer({
  room,
  myColor,
  whiteProfile,
  blackProfile,
  moves,
  messages,
  open,
  onToggleOpen,
  onSendMessage,
  onRequestExit,
  unreadCount,
}: RoomLiveDrawerProps) {
  const [activeTab, setActiveTab] = useState<'chat' | 'moves'>('chat');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const movesEndRef = useRef<HTMLDivElement | null>(null);

  const stage = getStageMeta(room.stage);
  const latestMove = moves.length > 0 ? moves[moves.length - 1] : null;
  const bothConnected = Boolean(room.whiteUid && room.blackUid);

  useEffect(() => {
    if (open && activeTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, open, activeTab]);

  useEffect(() => {
    if (open && activeTab === 'moves') {
      movesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [moves.length, open, activeTab]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSubmitChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await onSendMessage('text', text);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  const handleSendEmoji = async (emoji: string) => {
    if (sending) return;
    setSending(true);
    try {
      await onSendMessage('emoji', emoji);
    } finally {
      setSending(false);
    }
  };

  const statusLabel =
    room.status === 'finished'
      ? room.winner === 'draw'
        ? 'Finished • Draw'
        : `Finished • ${room.winner === 'w' ? 'White' : 'Black'} Won`
      : bothConnected
        ? '2/2 Live Match'
        : 'Waiting for Opponent';

  return (
    <aside
      id="room-live-drawer"
      className={`room-drawer ${open ? 'open' : 'collapsed'}`}
      aria-label="Room Details, Moves, and Chat"
    >
      {!open ? (
        <button
          type="button"
          className="room-drawer-tab-btn"
          id="btn-room-drawer-open"
          onClick={onToggleOpen}
          title="Open Player Details, Live Moves & Chat"
        >
          <span>{stage.badge}</span>
          <span>Room {room.code}</span>
          {unreadCount > 0 && <span className="room-unread-badge">{unreadCount}</span>}
        </button>
      ) : (
        <div className="room-drawer-panel">
          {/* Header: Stage, Room Code & Collapse */}
          <div className="room-drawer-header">
            <div className="room-stage-meta">
              <div className="room-stage-pill">
                <span>{stage.badge}</span>
                <span>{stage.label}</span>
              </div>
              <div className="room-code-mini">
                <button
                  type="button"
                  className="room-code-copy"
                  onClick={handleCopyCode}
                  title="Copy Room Code"
                >
                  {copiedCode ? 'Copied!' : `Code: ${room.code}`}
                </button>
                <span className={`room-live-status ${room.status}`}>{statusLabel}</span>
              </div>
            </div>
            <button
              type="button"
              className="room-collapse-btn"
              onClick={onToggleOpen}
              aria-label="Collapse Room Panel"
              title="Minimize Panel"
            >
              ✕
            </button>
          </div>

          {/* Player Details & Win Records */}
          <div className="room-players-grid">
            <div
              className={`room-player-card ${room.turn === 'w' && room.status !== 'finished' ? 'active-turn' : ''} ${myColor === 'w' ? 'is-me' : ''}`}
            >
              <div className="room-player-top">
                <span className="room-player-piece">♔</span>
                <span className="room-player-name">
                  {room.whiteUid
                    ? `${room.whiteName || 'White'}${myColor === 'w' ? ' (You)' : ''}`
                    : 'Waiting...'}
                </span>
              </div>
              <div className="room-player-stats">
                <span>🏆 {formatRecord(whiteProfile)}</span>
                <span className="room-winrate">{getWinRate(whiteProfile)}</span>
              </div>
            </div>

            <div
              className={`room-player-card ${room.turn === 'b' && room.status !== 'finished' ? 'active-turn' : ''} ${myColor === 'b' ? 'is-me' : ''}`}
            >
              <div className="room-player-top">
                <span className="room-player-piece">♚</span>
                <span className="room-player-name">
                  {room.blackUid
                    ? `${room.blackName || 'Black'}${myColor === 'b' ? ' (You)' : ''}`
                    : 'Waiting...'}
                </span>
              </div>
              <div className="room-player-stats">
                <span>🏆 {formatRecord(blackProfile)}</span>
                <span className="room-winrate">{getWinRate(blackProfile)}</span>
              </div>
            </div>
          </div>

          {/* Live "What Player is Moving" Strip */}
          <div className="room-last-move-banner" id="room-last-move-banner">
            <span className="room-last-move-label">Latest Move</span>
            <span className="room-last-move-text">
              {latestMove ? (
                <>
                  <strong>
                    {getPieceIcon(latestMove.color, latestMove.pieceType)}{' '}
                    {latestMove.color === 'w'
                      ? room.whiteName || 'White'
                      : room.blackName || 'Black'}
                  </strong>{' '}
                  moved {getPieceLabel(latestMove.pieceType)}{' '}
                  <span className="room-move-coords">{latestMove.notation}</span>
                  {latestMove.capturedType
                    ? ` (captured ${getPieceLabel(latestMove.capturedType)})`
                    : ''}
                </>
              ) : room.lastMoveText ? (
                room.lastMoveText
              ) : (
                'No moves played yet — White moves first'
              )}
            </span>
          </div>

          {/* Tabs: Chat vs Move Feed */}
          <div className="room-tabs">
            <button
              type="button"
              className={`room-tab ${activeTab === 'chat' ? 'active' : ''}`}
              onClick={() => setActiveTab('chat')}
            >
              Chat &amp; Emoji ({messages.length})
            </button>
            <button
              type="button"
              className={`room-tab ${activeTab === 'moves' ? 'active' : ''}`}
              onClick={() => setActiveTab('moves')}
            >
              Move Log ({moves.length})
            </button>
          </div>

          {activeTab === 'chat' ? (
            <div className="room-chat-wrap">
              <div className="room-chat-list" id="room-chat-list">
                {messages.length === 0 ? (
                  <div className="room-empty-note">
                    Say hello or send a quick emoji reaction to your opponent!
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.senderColor === myColor;
                    return (
                      <div
                        key={msg.id}
                        className={`room-chat-item ${isMine ? 'mine' : 'theirs'} ${msg.kind === 'emoji' ? 'emoji-only' : ''}`}
                      >
                        <div className="room-chat-meta">
                          <span>{msg.senderColor === 'w' ? '♔' : '♚'}</span>
                          <span>{msg.senderName}</span>
                        </div>
                        <div className="room-chat-bubble">{msg.text}</div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Quick Emoji Bar */}
              <div className="room-emoji-bar" aria-label="Quick Emoji Reactions">
                {QUICK_EMOJIS.map((item) => (
                  <button
                    key={item.emoji}
                    type="button"
                    className="room-emoji-btn"
                    onClick={() => handleSendEmoji(item.emoji)}
                    disabled={sending}
                    title={item.label}
                  >
                    {item.emoji}
                  </button>
                ))}
              </div>

              {/* Chat Input */}
              <form className="room-chat-form" onSubmit={handleSubmitChat}>
                <input
                  type="text"
                  id="room-chat-input"
                  className="room-chat-input"
                  placeholder="Type a message..."
                  maxLength={200}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={sending}
                  autoComplete="off"
                />
                <button
                  type="submit"
                  id="btn-room-chat-send"
                  className="room-chat-send"
                  disabled={sending || !draft.trim()}
                >
                  Send
                </button>
              </form>
            </div>
          ) : (
            <div className="room-moves-list" id="room-moves-list">
              {moves.length === 0 ? (
                <div className="room-empty-note">
                  Moves will appear here live as each player moves their pieces.
                </div>
              ) : (
                moves.map((m) => (
                  <div key={`${m.epoch}_${m.seq}`} className="room-move-row">
                    <span className="room-move-num">#{m.seq}</span>
                    <span className="room-move-icon">
                      {getPieceIcon(m.color, m.pieceType)}
                    </span>
                    <span className="room-move-who">
                      {m.color === 'w' ? 'White' : 'Black'} {getPieceLabel(m.pieceType)}
                    </span>
                    <span className="room-move-coords">{m.notation}</span>
                    {m.capturedType && (
                      <span className="room-move-cap">
                        × {getPieceLabel(m.capturedType)}
                      </span>
                    )}
                  </div>
                ))
              )}
              <div ref={movesEndRef} />
            </div>
          )}

          {/* Anti-Cheat Footer: Exit Room Only (No Reset) */}
          <div className="room-drawer-footer">
            <span className="room-anticheat-note">
              Fair Play: Match reset disabled
            </span>
            <button
              type="button"
              className="room-exit-btn"
              onClick={onRequestExit}
            >
              Exit Room
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
