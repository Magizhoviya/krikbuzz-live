import { useCallback, useState } from 'react';
import { AppShell } from '../components/layout/AppShell.jsx';
import { ConnectionBanner } from '../components/common/Feedback.jsx';
import { ChatPanel } from '../components/chat/ChatPanel.jsx';
import { useMatchStream } from '../hooks/useMatchStream.js';

export function ChatPage() {
  const [incoming, setIncoming] = useState(null);
  const onChatMessage = useCallback((msg) => setIncoming(msg), []);
  const { scoreboard, connectionStatus } = useMatchStream('demo', { onChatMessage });

  return (
    <AppShell>
      <ConnectionBanner status={connectionStatus} />
      <div className="mx-auto max-w-3xl px-4 py-6">
        <header className="mb-5 border-b border-rule pb-3">
          <h1 className="font-score text-3xl font-bold uppercase tracking-wide text-ink">
            Fan Chat
          </h1>
          <p className="mt-1 text-xs text-muted">
            {scoreboard
              ? `${scoreboard.teams.home.code} vs ${scoreboard.teams.away.code} room · Moderated before delivery`
              : 'One room per match · Max 5 messages per 10 seconds'}
          </p>
        </header>
        <ChatPanel matchId="demo" incomingMessage={incoming} />
      </div>
    </AppShell>
  );
}
