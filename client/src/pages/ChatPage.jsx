import { useCallback, useState } from 'react';
import { AppShell } from '../components/layout/AppShell.jsx';
import { ConnectionBanner } from '../components/common/Feedback.jsx';
import { ChatPanel } from '../components/chat/ChatPanel.jsx';
import { useMatchStream } from '../hooks/useMatchStream.js';
import { useAuth } from '../context/AuthContext.jsx';

export function ChatPage() {
  const { applyModerationUpdate } = useAuth();
  const [incoming, setIncoming] = useState(null);
  const [hiddenEvent, setHiddenEvent] = useState(null);

  const onChatMessage = useCallback((msg) => setIncoming(msg), []);
  const onChatMessageHidden = useCallback(
    (event) => setHiddenEvent({ ...event, at: Date.now() }),
    []
  );
  const onUserModerationUpdated = useCallback(
    (event) => {
      if (event?.userId && event?.moderation) {
        applyModerationUpdate(event.userId, event.moderation);
      }
    },
    [applyModerationUpdate]
  );

  const { scoreboard, connectionStatus } = useMatchStream('demo', {
    onChatMessage,
    onChatMessageHidden,
    onUserModerationUpdated,
  });

  return (
    <AppShell>
      <ConnectionBanner status={connectionStatus} />
      <div className="mx-auto max-w-3xl px-4 py-6">
        <header className="mb-5 border-b border-rule pb-3">
          <h1 className="t-page font-score font-bold uppercase tracking-wide text-ink">Fan Chat</h1>
          <p className="t-secondary mt-1 text-muted">
            {scoreboard
              ? `${scoreboard.teams.home.code} vs ${scoreboard.teams.away.code} room · AI & manual moderation`
              : 'One room per match · Max 5 messages per 10 seconds'}
          </p>
        </header>
        <ChatPanel matchId="demo" incomingMessage={incoming} hiddenEvent={hiddenEvent} />
      </div>
    </AppShell>
  );
}
