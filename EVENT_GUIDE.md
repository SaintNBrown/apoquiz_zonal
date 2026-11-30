# Running the Zonal Bible Quiz

## One-time setup
1. `npm install`, then `npm run build`, then `npm start` (set `ADMIN_KEY` and `PORT` first, for example `ADMIN_KEY=myKey PORT=4000 npm start`).
2. Put it behind your domain (a reverse proxy that forwards WebSockets), or open it on the venue network by IP.
3. Open `/admin` and sign in with the admin key.

## Before the event (Admin)
- **Zones:** add or rename the zones taking part. Colours are assigned for you.
- **Questions:** fill Round 2 (multiple choice), Round 3 (one question per tile, optional tile points) and Round 4 (spoken questions with their answers).
- **Settings:** check timers, number of questions and points for each round.
- **New session:** pick the zones and enter each zone's Round 1 score as its starting points. Write down the session code, the moderator PIN and each team's join code, and hand the join codes to the teams.

## Devices
- **Projector or TV:** open the site, choose Big screen, enter the session code, then press F11 for fullscreen.
- **Moderator:** a phone or tablet, choose Moderator, enter the code and PIN.
- **Teams:** one phone per zone (or more), choose Team member and enter the team join code.
- **Audience:** scan the QR code on the screen, or open the site and choose Audience.

## Run of show
1. **Lobby:** wait until the teams show Connected and the audience has joined.
2. **Round 2:** Start Round 2, optionally Open audience prediction, Close voting, then Show first question and step through reveals. The answer also reveals itself when time runs out or every team has answered. After the last question, show results, then the audience leaderboard if you want it.
3. **Round 3:** Start Round 3, go to the wheel, Spin the wheel, then Start Tile Blitz. Teams pick tiles on their phones (or use Pick a random tile). Reveal and move to the next turn until the tiles are done.
4. **Round 4:** Start Round 4, Choose a team, pick one. Mark each spoken answer Correct or Skip. Use Stop the clock if needed, then Next team until all teams have played.
5. **Finish:** from results, Show the champion.

## Tips
- Any round can be replayed from the moderator's results screen. A replayed round replaces its old points.
- Reset session returns everyone to their starting points. Use it only to rehearse again.
- Do a full rehearsal with a few phones before the event.
- Data (zones, questions, settings) is saved in `data/db.json`. Live sessions are kept in memory, so avoid restarting the server during an event.
