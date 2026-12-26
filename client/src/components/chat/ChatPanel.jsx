import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertTriangle, Ban, Clock, EyeOff, Flag, Send, ShieldAlert, X } from 'lucide-react';
import { apiClient } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState, ErrorBanner } from '../common/Feedback.jsx';

const MUTE_OPTIONS = [
  { value: '10m', label: '10 minutes' },
  { value: '1h', label: '1 hour' },
  { value: '24h', label: '24 hours' },
  { value: '7d', label: '7 days' },
];

export function ChatPanel({ matchId = 'demo', incomingMessage = null, hiddenEvent = null }) {
  const { user, refreshUser } = useAuth();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  // Active inline modal state: { kind: 'report'|'hide'|'warn'|'mute'|'ban', msg }
  const [pendingAction, setPendingAction] = useState(null);
  const [actionReason, setActionReason] = useState('');
  const [muteDuration, setMuteDuration] = useState('1h');
  const [actionBusy, setActionBusy] = useState(false);

  const listEndRef = useRef(null);
  const isAdmin = user?.role === 'admin';
  const moderation = user?.moderation || { status: 'active', restricted: false };

  const loadHistory = useCallback(async () => {
    setError(null);
    try {
      const { data } = await apiClient.get(`/matches/${encodeURIComponent(matchId)}/chat`, {
        params: { limit: 60 },
      });
      setMessages(data.messages || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!incomingMessage?.id || incomingMessage.hidden) return;
    setMessages((prev) =>
      prev.some((m) => m.id === incomingMessage.id) ? prev : [...prev, incomingMessage]
    );
  }, [incomingMessage]);

  useEffect(() => {
    if (!hiddenEvent?.messageId) return;
    setMessages((prev) => prev.filter((m) => m.id !== hiddenEvent.messageId));
  }, [hiddenEvent]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const { data } = await apiClient.post(`/matches/${encodeURIComponent(matchId)}/chat`, {
        text: trimmed,
      });
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      setText('');
    } catch (err) {
      setError(err.message);
      if (err.code === 'USER_MUTED' || err.code === 'USER_BANNED') {
        void refreshUser();
      }
    } finally {
      setSending(false);
    }
  }

  function openAction(kind, msg) {
    setPendingAction({ kind, msg });
    setActionReason('');
    setMuteDuration('1h');
    setError(null);
    setNotice(null);
  }

  async function confirmPendingAction(e) {
    e.preventDefault();
    if (!pendingAction) return;
    const reason = actionReason.trim();
    if (reason.length < 3) {
      setError('Please enter a reason (at least 3 characters).');
      return;
    }
    setActionBusy(true);
    setError(null);
    setNotice(null);

    const { kind, msg } = pendingAction;
    try {
      if (kind === 'report') {
        await apiClient.post(`/messages/${encodeURIComponent(msg.id)}/report`, { reason });
        setNotice('Report submitted to moderators.');
      } else if (kind === 'hide') {
        await apiClient.post(`/admin/messages/${encodeURIComponent(msg.id)}/hide`, { reason });
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        setNotice('Message hidden from all views.');
      } else if (kind === 'warn') {
        await apiClient.post(`/admin/users/${encodeURIComponent(msg.userId)}/warn`, { reason });
        setNotice(`Warning issued to ${msg.userName}.`);
      } else if (kind === 'mute') {
        await apiClient.post(`/admin/users/${encodeURIComponent(msg.userId)}/mute`, {
          reason,
          duration: muteDuration,
        });
        setNotice(`${msg.userName} muted for ${muteDuration}.`);
      } else if (kind === 'ban') {
        await apiClient.post(`/admin/users/${encodeURIComponent(msg.userId)}/ban`, { reason });
        setNotice(`${msg.userName} permanently blocked from chat.`);
      }
      setPendingAction(null);
      setActionReason('');
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  const isRestricted = Boolean(moderation.restricted);

  return (
    <div className="flex flex-col gap-3">
      {isRestricted ? (
        <div
          role="alert"
          className="rounded border border-wicket/50 bg-wicket/10 px-4 py-3 text-sm text-ink"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-wicket" aria-hidden="true" />
            <div>
              <p className="font-semibold text-wicket">
                {moderation.status === 'banned'
                  ? 'You are blocked from fan chat'
                  : `You are muted until ${
                      moderation.mutedUntil
                        ? new Date(moderation.mutedUntil).toLocaleString()
                        : 'further notice'
                    }`}
              </p>
              <p className="t-secondary mt-0.5 text-muted">
                Reason: {moderation.reason || 'Moderator action.'} This applies across all matches
                and devices.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="max-h-[420px] min-h-[220px] overflow-y-auto border-y border-rule py-3">
        {loading ? (
          <p className="t-secondary text-muted">Loading chat room...</p>
        ) : messages.length === 0 ? (
          <EmptyState
            title="No messages yet"
            description="Keep it respectful. Automatic and admin moderation protect the room."
          />
        ) : (
          <ul className="space-y-3">
            {messages.map((msg) => {
              const isOwn = user && msg.userId === user.id;
              const canAdminModerate = isAdmin && !isOwn && msg.userRole !== 'admin';
              const canReport = Boolean(user && !isOwn && !isAdmin);

              return (
                <motion.li
                  key={msg.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className="border-b border-rule/60 pb-2.5 last:border-b-0"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <span className="t-secondary font-semibold text-ink">{msg.userName}</span>
                      {msg.userRole === 'admin' ? (
                        <span className="rounded-sm border border-accent/40 px-1.5 py-px text-[13px] font-medium uppercase leading-none text-accent">
                          Admin
                        </span>
                      ) : null}
                      <span className="t-label tabular text-muted">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {canReport ? (
                        <button
                          type="button"
                          onClick={() => openAction('report', msg)}
                          aria-label={`Report message by ${msg.userName}`}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-sm border border-rule px-2.5 text-[13px] text-muted hover:border-boundary/60 hover:text-boundary"
                        >
                          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Report</span>
                        </button>
                      ) : null}

                      {isAdmin ? (
                        <button
                          type="button"
                          onClick={() => openAction('hide', msg)}
                          aria-label={`Hide message by ${msg.userName}`}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-sm border border-rule px-2.5 text-[13px] text-muted hover:border-wicket/60 hover:text-wicket"
                        >
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Hide</span>
                        </button>
                      ) : null}

                      {canAdminModerate ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openAction('warn', msg)}
                            aria-label={`Warn ${msg.userName}`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-sm border border-rule px-2.5 text-[13px] text-muted hover:border-boundary/60 hover:text-boundary"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Warn</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openAction('mute', msg)}
                            aria-label={`Mute ${msg.userName}`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-sm border border-rule px-2.5 text-[13px] text-muted hover:border-boundary/60 hover:text-boundary"
                          >
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Mute</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openAction('ban', msg)}
                            aria-label={`Ban ${msg.userName}`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-sm border border-rule px-2.5 text-[13px] text-muted hover:border-wicket/60 hover:text-wicket"
                          >
                            <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Ban</span>
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <p className="t-body mt-1 leading-snug text-ink/95">{msg.text}</p>
                </motion.li>
              );
            })}
            <div ref={listEndRef} />
          </ul>
        )}
      </div>

      {pendingAction ? (
        <form
          onSubmit={confirmPendingAction}
          className="space-y-3 rounded border border-boundary/50 bg-surface p-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="t-card font-semibold text-ink">
                Confirm{' '}
                {pendingAction.kind === 'hide'
                  ? 'hide message'
                  : pendingAction.kind === 'report'
                    ? 'report message'
                    : `${pendingAction.kind} user`}
              </p>
              <p className="t-label mt-0.5 text-muted">
                Target: {pendingAction.msg.userName} — &ldquo;{pendingAction.msg.text}&rdquo;
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              aria-label="Cancel action"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm border border-rule text-muted hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {pendingAction.kind === 'mute' ? (
            <div>
              <label htmlFor="mute-duration" className="t-label block text-muted">
                Mute duration
              </label>
              <select
                id="mute-duration"
                value={muteDuration}
                onChange={(e) => setMuteDuration(e.target.value)}
                className="t-control mt-1 min-h-[44px] w-full rounded-sm border border-rule bg-secondary px-3 text-ink"
              >
                {MUTE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div>
            <label htmlFor="mod-reason" className="t-label block text-muted">
              Reason (required, recorded in audit log)
            </label>
            <input
              id="mod-reason"
              type="text"
              required
              minLength={3}
              maxLength={300}
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Explain why this action is being taken"
              className="t-body mt-1 min-h-[44px] w-full rounded-sm border border-rule bg-secondary px-3 text-ink placeholder:text-muted focus:border-accent"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="t-control min-h-[44px] rounded-sm border border-rule bg-secondary px-4 font-medium text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionBusy}
              className={`t-control min-h-[44px] rounded-sm px-4 font-semibold disabled:opacity-40 ${
                pendingAction.kind === 'ban' || pendingAction.kind === 'hide'
                  ? 'bg-wicket text-canvas'
                  : 'bg-accent text-canvas'
              }`}
            >
              {actionBusy ? 'Applying...' : 'Confirm'}
            </button>
          </div>
        </form>
      ) : null}

      {notice ? (
        <p role="status" className="t-secondary font-medium text-success">
          {notice}
        </p>
      ) : null}
      {error ? <ErrorBanner message={error} /> : null}

      {user ? (
        <form onSubmit={handleSubmit} className="flex items-stretch gap-2">
          <label htmlFor="chat-input" className="sr-only">
            Message
          </label>
          <input
            id="chat-input"
            type="text"
            value={text}
            disabled={isRestricted}
            onChange={(e) => setText(e.target.value)}
            maxLength={300}
            placeholder={
              isRestricted ? 'Chat is currently restricted' : 'Write a message (max 5 in 10s)'
            }
            className="t-body min-h-[44px] min-w-0 flex-1 rounded-sm border border-rule bg-secondary px-3 py-2 text-ink placeholder:text-muted focus:border-accent disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending || isRestricted}
            className="t-control inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-sm bg-accent px-4 py-2 font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>Send</span>
          </button>
        </form>
      ) : (
        <div className="t-secondary flex items-center justify-between gap-2 text-muted">
          <span>Sign in to join the match room.</span>
          <Link
            to="/login"
            className="t-control inline-flex min-h-[44px] items-center rounded-sm bg-accent px-4 font-semibold text-canvas hover:opacity-90"
          >
            Sign in
          </Link>
        </div>
      )}
    </div>
  );
}
