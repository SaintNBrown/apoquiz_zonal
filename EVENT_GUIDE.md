# Running the Zonal Bible Quiz

## The game: three rounds
1. **Round 1 · Rapid Fire:** timed multiple choice. Faster correct answers score more.
2. **Round 2 · Tile Blitz:** a wheel sets the order, then each team (or participant) picks a tile that holds a question.
3. *(optional)* **Tie-breaker:** after Round 2 the moderator is asked whether to add tie-breaking questions.
4. **Round 3 · Ultimate Challenge:** one team at a time answers spoken questions against the clock.

## One-time setup
1. `npm install`, then `npm run build`, then `npm start` (set `ADMIN_KEY` and `PORT` first, for example `ADMIN_KEY=myKey PORT=4000 npm start`).
2. Put it behind your domain (a reverse proxy that forwards WebSockets), or open it on the venue network by IP.
3. Open `/admin` and sign in with the admin key.

## Before the event (Admin)
- **Zones** (or **Participants** for individual sessions): add who can take part. Colours are assigned for you.
- **Questions:** fill Round 1 (multiple choice), Round 2 (one question per tile, optional tile points), Round 3 (spoken questions with their answers) and Tie-break (multiple choice, used one at a time).
- **Settings:** check timers, number of questions and points for each round and for the tie-breaker.
- **Sessions → New session:** choose Zones or Participants, pick who takes part, and write down the session code, the moderator PIN and each join code.

## Devices
- **Projector or TV:** open the site, choose Big screen, enter the session code, then press F11 for fullscreen. Press the **Sound** button once so the countdown sounds are enabled.
- **Moderator:** a phone or tablet, choose Moderator, enter the code and PIN.
- **Teams or participants:** one phone per team (or per participant). On the home page choose Join as a team, then As a zone team or As a participant.
- **Audience:** scan the QR code on the screen, or open the site and choose Audience.

## Run of show
1. **Lobby:** wait until everyone shows Connected.
2. **Round 1:** Start Round 1, optionally Open audience prediction, then Show first question and step through the reveals. The answer also reveals itself when time runs out or everyone has answered. After the last question, show results (and the audience leaderboard if you like).
3. **Round 2:** Start Round 2, go to the wheel, Spin the wheel, then Start Tile Blitz. Teams pick tiles on their phones (or use Pick a random tile).
4. **Tie-breaker (optional):** after Round 2's results the moderator sees **Tie-breaker?**. Choose a group that is level, or everyone, to ask one extra question to just those entries; the fastest correct answer wins the tie. Add another or tap **No tie-breaker, continue**. Tie-break points never change the totals, they only order entries that are level.
5. **Round 3:** Start Round 3, choose a team, mark each spoken answer Correct or Skip, use Stop the clock if needed, then Next team until everyone has played.
6. **Finish:** from results, Show overall standings and/or Show the champion.

## Countdown sounds
The Big screen plays a gentle tick when time is getting short, a sharper rising beep in the last seconds, and a buzzer at zero. Use the **Sound** button to switch it on or off (browsers sometimes need one tap first). Phones have the same button, off by default.

## Sessions, participants and results (Admin)
- **Session type:** Zones (each zone is a team) or Participants (each person competes alone, with their own code from the Participants list).
- **Results:** open a session under Sessions, Results for the accumulated results of everyone across Rounds 1 to 3 (plus tie-break points) and the full audience results, with CSV downloads. The moderator can also show Overall standings on the Big screen.
- **Ending a session:** Sessions, End session disconnects everyone and closes it. The final results stay in Admin.

## Saving your data in Supabase (so it survives every deploy)
Your zones, participants, questions, settings and the final results of ended sessions are stored in Supabase. Live sessions (a quiz that is running right now) stay in the server's memory, so don't redeploy during an event.

**One-time setup**
1. In Supabase, create a project (any region near your players).
2. Open **SQL Editor, New query**, paste the contents of `supabase/schema.sql`, and press **Run**. This creates two tables and locks them so only your server can use them.
3. Open **Project Settings, API** and copy two things: the **Project URL**, and the **service_role** secret key.
4. In Render, open your service, **Environment**, and add: `SUPABASE_URL` (the Project URL), `SUPABASE_SERVICE_ROLE_KEY` (the service_role key) and `ADMIN_KEY` (your admin password). Save, and Render redeploys.
5. Open `/admin`, go to **Settings**: the green note says your data is saved in Supabase. The first start fills it with sample questions you can edit or delete.

**Rules for the key:** the service_role key is a master key. Keep it only in Render's environment settings. Never put it in the repo, in Netlify, or in anything that starts with `VITE_`. If it ever leaks, reset it in Supabase and update Render.

**Putting your own questions in** (optional): make a `db.json` with your zones and questions, then run it against Supabase from your computer:
1. Copy `.env.example` to `.env` and fill in the two Supabase values.
2. Run `npm install`, then `npm run db:import -- path/to/db.json`.
This replaces the zones, participants, questions and settings stored in Supabase with the file's contents. You can also just type or edit questions in Admin at any time.

**If saving fails** (for example Supabase is paused or the key is wrong), Admin shows an error and the change is not applied, so what you see always matches what is stored. Ending a session also won't go through unless its final results were saved.

**Running locally** without Supabase still works: with no Supabase values set, data is kept in `data/db.json` on your own computer.

## Tips
- Any round can be replayed from the moderator's results screen. A replayed round replaces its old points.
- Reset session returns everyone to zero. Use it only to rehearse again.
- Do a full rehearsal with a few phones before the event.
- Live sessions are kept in memory, so avoid restarting the server during an event. Everything else is saved (see the Supabase section above).
- Data from the earlier four-round version is converted automatically on first start: the old multiple-choice questions become Round 1, Tile Blitz becomes Round 2 and the Ultimate Challenge becomes Round 3.

## Hosting the website and the server separately (Netlify + a Node host)
Netlify only serves static files, so the quiz server must run on a Node host (Render, Railway, Fly.io or a VPS).
1. Deploy this repo to the Node host. Build `npm install && npm run build`, start `npm start`. Set `ADMIN_KEY` and `ALLOWED_ORIGIN` (your Netlify address). `render.yaml` does this on Render.
2. In Netlify, add the environment variable `VITE_API_URL` = your server address (no trailing slash), then redeploy the site.
3. Free plans that sleep (such as Render free) will make the first join slow. Use an always-on plan on event day.
4. Zones and questions live in `data/db.json`. Most hosts wipe local files on redeploy unless you attach a persistent disk and point `DATA_FILE` at it.

## Sessions, participants and results (Admin)
- **Session type:** when you create a session, choose **Zones** (each zone is a team) or **Participants** (each person competes alone). Participant sessions use the roster in the **Participants** tab and give each person their own participant code. Everything on the phones and the Big screen then says "participant" and never shows zones.
- **Joining:** on the home page, "Join as a team" lets people choose **As a zone team** or **As a participant**. A code only works with its own type, and the error message says which one to choose.
- **Results:** open a session under **Sessions, Results** for the accumulated results of every zone or participant (Round 1 offline plus Rounds 2 to 4), plus the full audience results, with CSV downloads. The moderator can also put **Overall standings** on the Big screen from the round results.
- **Ending a session:** **Sessions, End session** disconnects everyone and closes it. The final results stay in Admin under that session.
