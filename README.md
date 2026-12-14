# Zonal Bible Quiz

Three rounds: 1 Rapid Fire, 2 Tile Blitz, 3 Ultimate Challenge, with optional tie-breaking questions after Round 2.

**Local:** `npm install && npm run dev`, then open http://localhost:5173/admin (key `admin`). Without Supabase settings, data is kept in `data/db.json`.

**Online (one address for everything):** `npm install && npm run build`, then `npm start`. Set `ADMIN_KEY`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (see `.env.example`). Run `supabase/schema.sql` once in Supabase first.

See EVENT_GUIDE.md for Supabase setup, Render hosting and running the event.
