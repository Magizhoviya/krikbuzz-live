import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { apiClient } from '../../api/client.js';
import { ErrorBanner } from '../common/Feedback.jsx';

export function AskPanel({ matchId = 'demo' }) {
  const [suggestions, setSuggestions] = useState([]);
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function loadSuggestions() {
      try {
        const { data } = await apiClient.get(
          `/matches/${encodeURIComponent(matchId)}/ask/suggestions`
        );
        if (!cancelled) setSuggestions(data.questions || []);
      } catch {
        // Optional suggestions fail silently.
      }
    }
    void loadSuggestions();
    return () => {
      cancelled = true;
    };
  }, [matchId]);

  async function askQuestion(promptText) {
    const cleaned = String(promptText || '').trim();
    if (!cleaned || loading) return;
    setLoading(true);
    setError(null);
    setQuestion('');
    try {
      const { data } = await apiClient.post(`/matches/${encodeURIComponent(matchId)}/ask`, {
        question: cleaned,
      });
      setHistory((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${prev.length}`,
          question: cleaned,
          answer: data.answer,
          intent: data.intent,
          supported: data.supported,
        },
      ]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-xs text-muted">
          Every figure is read directly from the match database. Unsupported questions are refused.
        </p>
      </div>

      {suggestions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.slice(0, 6).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => void askQuestion(item)}
              className="rounded-sm border border-rule bg-secondary px-2.5 py-1 text-[11px] text-muted hover:border-accent/60 hover:text-ink"
            >
              {item}
            </button>
          ))}
        </div>
      ) : null}

      <div className="max-h-[340px] space-y-3 overflow-y-auto border-y border-rule py-3">
        {history.length === 0 ? (
          <p className="text-xs text-muted">
            Ask about the current score, run rate, target, top scorer, wickets, last over, last
            bowler, last five balls, extras, or boundaries.
          </p>
        ) : (
          history.map((item) => (
            <div key={item.id} className="space-y-1.5 border-b border-rule pb-3 last:border-b-0">
              <p className="text-xs font-medium text-accent">{item.question}</p>
              <p className="text-sm leading-snug text-ink">{item.answer}</p>
              <p className="text-[10px] uppercase tracking-wider text-muted">
                {item.supported ? `Verified intent: ${item.intent}` : 'Unsupported question'}
              </p>
            </div>
          ))
        )}
      </div>

      {error ? <ErrorBanner message={error} /> : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askQuestion(question);
        }}
        className="flex items-center gap-2"
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a match question
        </label>
        <input
          id="ask-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={240}
          placeholder="Who is the top scorer?"
          className="flex-1 rounded-sm border border-rule bg-secondary px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-accent"
        />
        <button
          type="submit"
          disabled={!question.trim() || loading}
          className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-3 py-2 text-xs font-semibold text-canvas hover:opacity-90 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          {loading ? 'Checking' : 'Ask'}
        </button>
      </form>
    </div>
  );
}
