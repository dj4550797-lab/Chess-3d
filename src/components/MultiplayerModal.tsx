import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  getStageMeta,
  normalizeRoomCode,
  STAGE_OPTIONS,
  type OnlineRoomData,
  type PlayerProfileData,
  type StageId,
} from '../firebaseMultiplayer';

interface MultiplayerModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  myProfile: PlayerProfileData | null;
  whiteProfile: PlayerProfileData | null;
  blackProfile: PlayerProfileData | null;
  authLoading: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  activeRoom: OnlineRoomData | null;
  activeColor: 'w' | 'b';
  onCreateRoom: (preferredColor: 'w' | 'b', stage: StageId) => Promise<void>;
  onJoinRoom: (code: string) => Promise<void>;
  onRequestExitRoom: () => void;
  onExportSingleHtml: () => Promise<void>;
  exportingHtml: boolean;
  busy: boolean;
  statusMsg: string;
  errorMsg: string;
}

function formatStats(profile: PlayerProfileData | null): string {
  if (!profile) return '0W • 0L • 0D';
  return `${profile.wins || 0}W • ${profile.losses || 0}L • ${profile.draws || 0}D`;
}

export function MultiplayerModal({
  open,
  onClose,
  user,
  myProfile,
  whiteProfile,
  blackProfile,
  authLoading,
  onSignIn,
  onSignOut,
  activeRoom,
  activeColor,
  onCreateRoom,
  onJoinRoom,
  onRequestExitRoom,
  onExportSingleHtml,
  exportingHtml,
  busy,
  statusMsg,
  errorMsg,
}: MultiplayerModalProps) {
  const [preferredColor, setPreferredColor] = useState<'w' | 'b'>('w');
  const [selectedStage, setSelectedStage] = useState<StageId>('india_championship');
  const [joinCode, setJoinCode] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  if (!open) return null;

  const bothConnected = Boolean(activeRoom?.whiteUid && activeRoom?.blackUid);
  const activeStage = getStageMeta(activeRoom?.stage);

  const handleCopyCode = async () => {
    if (!activeRoom?.code) return;
    try {
      await navigator.clipboard.writeText(activeRoom.code);
      setCopiedType('code');
      setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleCopyLink = async () => {
    if (!activeRoom?.code) return;
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${activeRoom.code}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedType('link');
      setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onJoinRoom(joinCode);
  };

  return (
    <div
      id="mp-lobby-modal"
      className="mp-modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mp-modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mp-modal-card">
        <div className="mp-modal-header">
          <div>
            <div className="mp-modal-kicker">✦ &nbsp; Online Tournament Sanctum &nbsp; ✦</div>
            <h2 id="mp-modal-heading" className="mp-modal-title">
              Multiplayer Room
            </h2>
          </div>
          <button
            type="button"
            className="mp-close-btn"
            onClick={onClose}
            aria-label="Close Multiplayer Room"
          >
            ✕
          </button>
        </div>

        {/* Account Strip + Career Wins */}
        <div className="mp-auth-bar">
          {authLoading ? (
            <span className="mp-muted">Checking player session...</span>
          ) : user ? (
            <>
              <div className="mp-user-info">
                <span className="mp-online-dot"></span>
                <div className="mp-user-col">
                  <span className="mp-user-name">
                    {user.displayName || user.email || 'Signed In'}
                  </span>
                  <span className="mp-user-stats-badge">
                    🏆 {formatStats(myProfile)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="mp-link-btn"
                onClick={onSignOut}
                disabled={busy}
              >
                Sign Out
              </button>
            </>
          ) : (
            <div className="mp-signin-prompt">
              <span className="mp-muted">
                Sign in with Google to track wins, pick tournament stages, and duel online.
              </span>
              <button
                type="button"
                className="mp-primary-btn"
                id="btn-mp-signin"
                onClick={onSignIn}
                disabled={busy}
              >
                Sign in with Google
              </button>
            </div>
          )}
        </div>

        {/* Active Room View */}
        {activeRoom ? (
          <div className="mp-active-room">
            <div className="mp-stage-banner">
              <span className="mp-stage-banner-icon">{activeStage.badge}</span>
              <div>
                <div className="mp-stage-banner-title">{activeStage.label}</div>
                <div className="mp-stage-banner-sub">{activeStage.subtitle}</div>
              </div>
            </div>

            <div className="mp-code-display">
              <span className="mp-code-label">Room Code</span>
              <div className="mp-code-value" id="mp-active-room-code">
                {activeRoom.code}
              </div>
              <div className="mp-code-actions">
                <button
                  type="button"
                  className="mp-secondary-btn"
                  onClick={handleCopyCode}
                >
                  {copiedType === 'code' ? 'Copied Code!' : 'Copy Code'}
                </button>
                <button
                  type="button"
                  className="mp-secondary-btn"
                  onClick={handleCopyLink}
                >
                  {copiedType === 'link' ? 'Copied Link!' : 'Copy Invite Link'}
                </button>
              </div>
            </div>

            <div className="mp-seats-grid">
              <div className={`mp-seat-card ${activeColor === 'w' ? 'mine' : ''}`}>
                <span className="mp-seat-icon">♔</span>
                <div className="mp-seat-meta">
                  <span className="mp-seat-side">White</span>
                  <span className="mp-seat-player">
                    {activeRoom.whiteUid
                      ? `${activeRoom.whiteName || 'Player 1'}${activeColor === 'w' ? ' (You)' : ''}`
                      : 'Waiting for opponent...'}
                  </span>
                  <span className="mp-seat-record">
                    🏆 {formatStats(whiteProfile)}
                  </span>
                </div>
              </div>

              <div className={`mp-seat-card ${activeColor === 'b' ? 'mine' : ''}`}>
                <span className="mp-seat-icon">♚</span>
                <div className="mp-seat-meta">
                  <span className="mp-seat-side">Black</span>
                  <span className="mp-seat-player">
                    {activeRoom.blackUid
                      ? `${activeRoom.blackName || 'Player 2'}${activeColor === 'b' ? ' (You)' : ''}`
                      : 'Waiting for opponent...'}
                  </span>
                  <span className="mp-seat-record">
                    🏆 {formatStats(blackProfile)}
                  </span>
                </div>
              </div>
            </div>

            <div className="mp-anticheat-banner">
              🛡️ Fair Play Enabled: Match reset is disabled in online rooms. Exiting an active match awards victory to your opponent.
            </div>

            <div className="mp-room-footer-actions">
              <button
                type="button"
                className="mp-primary-btn"
                onClick={onClose}
              >
                {bothConnected ? 'Return to Match' : 'Wait on Board'}
              </button>
              <button
                type="button"
                className="mp-danger-btn"
                onClick={onRequestExitRoom}
              >
                {activeRoom.status === 'playing' ? 'Forfeit & Exit Room' : 'Exit Room'}
              </button>
            </div>
          </div>
        ) : (
          /* Create or Join Room Forms */
          <div className="mp-sections">
            <div className="mp-section-box">
              <div className="mp-section-title">1. Select Tournament Stage</div>
              <div className="mp-stage-grid" role="radiogroup" aria-label="Tournament Stage">
                {STAGE_OPTIONS.map((stage) => (
                  <button
                    key={stage.id}
                    type="button"
                    className={`mp-stage-card ${selectedStage === stage.id ? 'selected' : ''}`}
                    onClick={() => setSelectedStage(stage.id)}
                    disabled={busy}
                  >
                    <span className="mp-stage-emoji">{stage.badge}</span>
                    <div className="mp-stage-text">
                      <span className="mp-stage-name">{stage.label}</span>
                      <span className="mp-stage-sub">{stage.subtitle}</span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="mp-section-title mp-sub-title">2. Choose Side &amp; Create Room</div>
              <div className="mp-color-picker">
                <button
                  type="button"
                  className={`mp-color-option ${preferredColor === 'w' ? 'selected' : ''}`}
                  onClick={() => setPreferredColor('w')}
                  disabled={busy}
                >
                  <span>♔</span> Play White
                </button>
                <button
                  type="button"
                  className={`mp-color-option ${preferredColor === 'b' ? 'selected' : ''}`}
                  onClick={() => setPreferredColor('b')}
                  disabled={busy}
                >
                  <span>♚</span> Play Black
                </button>
              </div>
              <button
                type="button"
                id="btn-mp-create-room"
                className="mp-primary-btn mp-full-width"
                onClick={() => onCreateRoom(preferredColor, selectedStage)}
                disabled={busy || !user}
              >
                {busy
                  ? 'Creating Room...'
                  : `Create ${getStageMeta(selectedStage).label} Room`}
              </button>
            </div>

            <div className="mp-or-divider">
              <span>OR</span>
            </div>

            <form className="mp-section-box" onSubmit={handleJoinSubmit}>
              <label htmlFor="mp-join-code-input" className="mp-section-title">
                Join Opponent Room
              </label>
              <div className="mp-join-row">
                <input
                  id="mp-join-code-input"
                  type="text"
                  className="mp-code-input"
                  placeholder="Enter 4-char code (e.g. K7M2)"
                  value={joinCode}
                  maxLength={8}
                  onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                  disabled={busy}
                  autoComplete="off"
                />
                <button
                  type="submit"
                  id="btn-mp-join-room"
                  className="mp-primary-btn"
                  disabled={busy || !user || joinCode.length < 4}
                >
                  {busy ? 'Joining...' : 'Join Room'}
                </button>
              </div>
            </form>
          </div>
        )}

        {errorMsg && <div className="mp-feedback error">{errorMsg}</div>}
        {!errorMsg && statusMsg && <div className="mp-feedback">{statusMsg}</div>}

        {/* Single-File HTML Export Footer */}
        <div className="mp-export-bar">
          <span className="mp-muted">Need a portable single-file HTML copy?</span>
          <button
            type="button"
            id="btn-export-single-html"
            className="mp-secondary-btn"
            onClick={onExportSingleHtml}
            disabled={exportingHtml}
          >
            {exportingHtml ? 'Packaging Single HTML...' : 'Download Single .HTML'}
          </button>
        </div>
      </div>
    </div>
  );
}
