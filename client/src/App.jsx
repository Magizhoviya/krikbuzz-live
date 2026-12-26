import { Route, Routes } from 'react-router-dom';
import { HomePage } from './pages/HomePage.jsx';
import { MatchCentrePage } from './pages/MatchCentrePage.jsx';
import { PredictionsPage } from './pages/PredictionsPage.jsx';
import { LeaderboardPage } from './pages/LeaderboardPage.jsx';
import { ChatPage } from './pages/ChatPage.jsx';
import { AskPage } from './pages/AskPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { SignupPage } from './pages/SignupPage.jsx';
import { ProfilePage } from './pages/ProfilePage.jsx';
import { AdminPage } from './pages/AdminPage.jsx';
import { AdminLoginPage } from './pages/AdminLoginPage.jsx';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/match/:id" element={<MatchCentrePage />} />
      <Route path="/predictions" element={<PredictionsPage />} />
      <Route path="/leaderboard" element={<LeaderboardPage />} />
      <Route path="/chat" element={<ChatPage />} />
      <Route path="/ask" element={<AskPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/admin/login" element={<AdminLoginPage />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="*" element={<HomePage />} />
    </Routes>
  );
}
