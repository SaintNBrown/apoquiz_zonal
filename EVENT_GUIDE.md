# Running the Zonal Bible Quiz

## One-time setup
1. `npm install`, then `npm run build`, then `npm start` (set `ADMIN_KEY` and `PORT` first, for example `ADMIN_KEY=myKey PORT=4000 npm start`).
2. Put it behind your domain (a reverse proxy that forwards WebSockets), or open it on the venue network by IP.
3. Open `/admin` and sign in with the admin key.

## What's new: Round 1, tie-breakers and sounds
- **Rounds:** the system now runs **Rounds 1 to 4**. Round 1 and Round 2 are both timed multiple choice (add their questions under Questions, Round 1 and Round 2). There are no offline starting points any more.
- **Tie-breaker:** after Round 2 results, the moderator sees a **Tie-breaker?** step. Choose a group that is level, or everyone, and one extra question is asked of just those entries (the fastest correct answer scores most). After it, the moderator can add another or choose **No tie-breaker, continue**. Tie-break points never change the totals; they only order entries that are level. Write these questions under Questions, Tie-break, and set their timer in Settings.
- **Countdown sounds:** the Big screen plays a gentle tick when time is getting short, a sharper, rising double or triple beep in the last seconds, and a buzzer at zero. Use the **Sound** button on the Big screen to switch it off, or to enable it if the browser asks for a tap first (do this once before the event). Phones have the same button, off by default.

## Before the event (Admin)
- **Zones:** add or rename the zones taking part. Colours are assigned for you.
- **Questions:** fill Round 2 (multiple choice), Round 3 (one question per tile, optional tile points) and Round 4 (spoken questions with their answers).
- **Settings:** check timers, number of questions and points for each round.
- **New session:** pick the zones or participants taking part. Write down the session code, the moderator PIN and each team's join code, and hand the join codes to the teams.

## Devices
- **Projector or TV:** open the site, choose Big screen, enter the session code, then press F11 for fullscreen.
- **Moderator:** a phone or tablet, choose Moderator, enter the code and PIN.
- **Teams:** one phone per zone (or more), choose Team member and enter the team join code.
- **Audience:** scan the QR code on the screen, or open the site and choose Audience.

## Run of show
1. **Lobby:** wait until the teams show Connected and the audience has joined.
2. **Rounds 1 and 2:** Start Round 1 (then Round 2 the same way), optionally Open audience prediction, Close voting, then Show first question and step through reveals. The answer also reveals itself when time runs out or every team has answered. After the last question, show results, then the audience leaderboard if you want it. After Round 2, the tie-breaker step appears.
3. **Round 3:** Start Round 3, go to the wheel, Spin the wheel, then Start Tile Blitz. Teams pick tiles on their phones (or use Pick a random tile). Reveal and move to the next turn until the tiles are done.
4. **Round 4:** Start Round 4, Choose a team, pick one. Mark each spoken answer Correct or Skip. Use Stop the clock if needed, then Next team until all teams have played.
5. **Finish:** from results, Show the champion.

## Tips
- Any round can be replayed from the moderator's results screen. A replayed round replaces its old points.
- Reset session returns everyone to their starting points. Use it only to rehearse again.
- Do a full rehearsal with a few phones before the event.
- Data (zones, questions, settings) is saved in `data/db.json`. Live sessions are kept in memory, so avoid restarting the server during an event.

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
