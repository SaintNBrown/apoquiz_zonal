# Zonal Bible Quiz (Phase 4)

Run: `npm install && npm run dev`, then open http://localhost:5173/admin (admin key `admin`, or set ADMIN_KEY).
- Round 1 is played offline. The system runs Rounds 2 (Quick Fire), 3 (Tile Blitz) and 4 (Ultimate Challenge).
- Zones, questions and settings are managed in Admin and saved to `data/db.json`. Zone colours are assigned automatically.
- Audience: team ranking prediction, emoji reactions and the top-N leaderboard. Moderator opens each from the panel.
- The logo (a stylised question mark) is `src/ui.tsx` (Logo) and `public/favicon.svg`.
