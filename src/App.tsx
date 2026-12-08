import { Route, Routes } from 'react-router-dom';
import Landing from './pages/Landing';
import { JoinAudience, JoinModerator, JoinScreen, JoinTeam } from './pages/Join';
import { AudienceRoom, TeamRoom } from './pages/Player';
import { ModeratorRoom } from './pages/Moderator';
import { ScreenLobby } from './pages/Screen';
import Admin from './pages/Admin';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/join/team" element={<JoinTeam mode="zones" />} />
      <Route path="/join/participant" element={<JoinTeam mode="participants" />} />
      <Route path="/join/moderator" element={<JoinModerator />} />
      <Route path="/join/audience" element={<JoinAudience />} />
      <Route path="/join/screen" element={<JoinScreen />} />
      <Route path="/play/team" element={<TeamRoom />} />
      <Route path="/play/moderator" element={<ModeratorRoom />} />
      <Route path="/play/audience" element={<AudienceRoom />} />
      <Route path="/play/screen" element={<ScreenLobby />} />
      <Route path="/admin" element={<Admin />} />
    </Routes>
  );
}
