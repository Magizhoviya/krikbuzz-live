import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Send } from 'lucide-react';
import { apiClient } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState, ErrorBanner } from '../common/Feedback.jsx';

export function ChatPanel({ matchId = 'demo', incomingMessage = null }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const listEndRef = useRef(null);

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
    if (!incomingMessage?.id) return;
    setMessages((prev) =>
      prev.some((m) => m.id === incomingMessage.id) ? prev : [...prev, incomingMessage]
    );
  }, [incomingMessage]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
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
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="max-h-[380px] min-h-[220px] overflow-y-auto border-y border-rule py-3">
        {loading ? (
          <p className="text-xs text-muted">Loading chat room...</p>
        ) : messages.length === 0 ? (
          <EmptyState
            title="No messages yet"
            description="Keep it respectful. Moderation runs before any message posts."
          />
        ) : (
          <ul className="space-y-2.5">
            {messages.map((msg) => (
              <motion.li
                key={msg.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="text-xs"
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-semibold text-ink">{msg.userName}</span>
                  {msg.userRole === 'admin' ? (
                    <span className="rounded-sm border border-accent/40 px-1 py-px text-[10px] uppercase text-accent">
                      Admin
                    </span>
                  ) : null}
                  <span className="tabular text-[10px] text-muted">
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-0.5 leading-snug text-ink/90">{msg.text}</p>
              </motion.li>
            ))}
            <div ref={listEndRef} />
          </ul>
        )}
      </div>

      {error ? <ErrorBanner message={error} /> : null}

      {user ? (
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <label htmlFor="chat-input" className="sr-only">
            Message
          </label>
          <input
            id="chat-input"
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={300}
            placeholder="Write a message (max 5 in 10s)"
            className="flex-1 rounded-sm border border-rule bg-secondary px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-accent"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-3 py-2 text-xs font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            Send
          </button>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span>Sign in to join the match room.</span>
          <Link
            to="/login"
            className="rounded-sm bg-accent px-3 py-1 font-semibold text-canvas hover:opacity-90"
          >
            Sign in
          </Link>
        </div>
      )}
    </div>
  );
}
