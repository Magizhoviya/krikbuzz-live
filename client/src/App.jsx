import { Route, Routes } from 'react-router-dom';

function ShellHome() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <header className="border-b border-rule pb-4">
        <p className="font-score text-2xl font-bold uppercase tracking-wide text-ink">
          Krikbuzz Live
        </p>
        <p className="mt-1 text-sm text-muted">
          Match centre shell online. Live simulation and screens follow in Phases 3 to 7.
        </p>
      </header>
    </main>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="*" element={<ShellHome />} />
    </Routes>
  );
}
