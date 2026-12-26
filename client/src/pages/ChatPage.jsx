import { useCallback, useState } from 'react';
import { AppShell } from '../components/layout/AppShell.jsx';
import { ConnectionBanner } from '../components/common/Feedback.jsx';
import { ChatPanel } from '../components/chat/ChatPanel.jsx';
import { useMatchStream } from '../hooks/useMatchStream.js';
import { useAuth } from '../context/AuthContext.jsx';

export function ChatPage() {
  const { token, applyModerationUpdate } = useAuth();
  const [chatEvents, setChatEvents] = useState([]);

  const onChatMessage = useCallback((message) => {
    if (!message?.id) return;
    setChatEvents((prev) => [...prev.slice(-199), { kind: 'message', payload: message }]);
  }, []);

  const onChatMessageHidden = useCallback((event) => {
    if (!event?.messageId) return;
    setChatEvents((prev) => [...prev.slice(-199), { kind: 'hidden', payload: event }]);
  }, []);

  const onUserModerationUpdated = useCallback(
    (event) => {
      if (event?.userId && event?.moderation) {
        applyModerationUpdate(event.userId, event.moderation);
      }
    },
    [applyModerationUpdate]
  );

  const { scoreboard, connectionStatus, reconnectCount } = useMatchStream('demo', {
    onChatMessage,
    onChatMessageHidden,
    onUserModerationUpdated,
    authToken: token,
  });

  const handleEventsConsumed = useCallback(() => {
    setChatEvents([]);
  }, []);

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
        <ChatPanel
          matchId="demo"
          events={chatEvents}
          onEventsConsumed={handleEventsConsumed}
          reconnectCount={reconnectCount}
        />
      </div>
    </AppShell>
  );
}
