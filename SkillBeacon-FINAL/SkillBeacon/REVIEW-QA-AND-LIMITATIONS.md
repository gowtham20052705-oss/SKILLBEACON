# SkillBeacon — questions you may be asked, and honest answers

Rule for tomorrow: **say what it does, say what it does not do yet, and never claim something you have not seen working.** Reviewers respect a clear limit far more than a claim that collapses when they ask for proof.

Answers below match the code in this project. Where a number appears (for example −78 dBm), it comes from the code and can be shown on screen.

---

## The idea

**What problem does it solve?**
Students who could teach each other are often in the same room and never find out. SkillBeacon detects which campus zone you are in and shows the people in the same zone whose skills fit yours (you can teach what they want; they can teach what you want).

**Why proximity at all? Why not just a search page?**
A search page needs you to go looking and then arrange a meeting. Proximity answers "who is here right now", which turns a match into a conversation that can happen in the next five minutes.

**Why Bluetooth beacons, not GPS or Wi-Fi?**
GPS is unreliable indoors and cannot tell a library from the next room. Wi-Fi positioning needs access-point configuration on campus networks. A BLE beacon is one small ESP32 board per room, powered from a USB adapter, needing no campus network setup. Phones already have Bluetooth.

---

## How it works

**Walk me through what happens end to end.**
1. Each ESP32 advertises a name (`SkillBeacon-Library`, `-Lab`, `-Canteen`) and a shared SkillBeacon Bluetooth service.
2. The student's phone (Android app) scans in a foreground service, recognises a beacon, requires three sightings in 3.5 seconds above −78 dBm, and then calls the backend to say "this student is in the Library".
3. The backend keeps a live list of who is in each zone and runs the matching function against the other students there.
4. Students on the website receive the result instantly through Socket.IO; the phone gets a notification.

**How does matching work?**
For two students it checks both directions: (a) skills one *wants to learn* that the other *can teach*, and (b) the reverse. Both directions = **Two-way skill swap** (highest score); one direction = "They can teach you" or "You can teach them". Skill names are compared after lowercasing and tidying spaces, with a small alias list (so `JS` = `JavaScript`, `ML` = `Machine learning`). Score is based on the number of shared skills plus the other student's rating.

**Why is there no limit of eight skills?**
The limit was arbitrary. The profile accepts any number (the server caps a list at 100 only as a safety limit). The dashboard shows the first eight and offers "Show all skills".

**Why does the website need a button click to find a beacon, but the phone app does not?**
Browsers only allow Web Bluetooth after a user action and cannot scan silently in the background. That is why a native Android app exists for background scanning and notifications.

---

## Accuracy and reliability (the questions most likely to be hard)

**How accurate is the room detection?**
It is approximate, not room-exact. Bluetooth signal strength (RSSI) changes with walls, people, phone model and how the phone is held. The app uses a threshold (−78 dBm), three sightings in 3.5 seconds to confirm, 14 seconds without hearing the beacon to decide you left, and a 7-second cooldown before switching zones. I have **not** measured room-level accuracy; the next step would be recording signal values in each room and its neighbour and tuning the thresholds from data.

**What if two beacons are heard at once?**
The first beacon that becomes stable wins, and the cooldown stops the app flipping back and forth. Choosing the strongest signal is a planned improvement.

**What if a phone dies or leaves Wi-Fi?**
The phone sends a heartbeat every 25 seconds. If the server hears nothing for about 75 seconds, it removes the student from the zone, so nobody stays "present" forever.

**What if the server restarts?**
Live presence is held in memory, so it is cleared. The phone's next heartbeat gets a "not in zone" answer and it re-enters automatically. Profiles and accounts are in the database and are not lost.

**Does it work on iPhone?**
Not yet. The website's Bluetooth feature works in Chrome/Edge, not in Safari on iPhone, and the scanner app is Android only. An iOS app would use CoreBluetooth.

**Does it drain the battery?**
Scanning in the "low latency" mode used for the demo uses noticeably more battery than normal. A production version would scan in balanced mode and in short bursts.

---

## Security and privacy

**How are passwords and sessions protected?**
Passwords are hashed with bcrypt (never stored in plain text). After login the server issues a signed token (JWT, valid for 7 days) that must accompany every request. The real-time connection (Socket.IO) uses the same token, and the server checks that you can only change **your own** zone. Sign-in is limited after 10 wrong attempts in 5 minutes. The database is Supabase PostgreSQL with Row Level Security on, and only the backend holds the server key.

**What are the weaknesses you know about?**
- The local demo runs over plain HTTP; production needs HTTPS.
- The token is kept in the browser's local storage, which is exposed if the site had a script-injection bug. Production would use secure cookies.
- No email verification and no password reset yet; passwords need only 6 characters.
- Beacons are **not authenticated**: anyone with an ESP32 could broadcast `SkillBeacon-Library`. A production system would use beacon identifiers that rotate and are verified by the server.
- On the website a student can pick a zone manually (this exists for demos). In production that button would be removed or protected.

**What about location privacy?**
The app only reports a zone after the student signs in and starts scanning. The server stores only the **current zone and last-seen time**, not a movement history. The server only tells a student who is in a zone if that student is in the zone too. Be aware that the leaderboard page shows every student's name, USN and skills to any signed-in student, which a real rollout would restrict. A real rollout would add opt-in/opt-out controls, retention limits and a campus privacy policy.

---

## Scale and engineering

**How many users can it handle?**
I have not load-tested it, so I will not quote a number. It is designed for a single campus pilot: one Node server, in-memory presence per zone, and matching that only compares people in the same zone. To grow, move presence to Redis, run several server instances, and add load testing.

**Why these technologies?**
React + Vite for a fast web interface; Node/Express and Socket.IO for the API and live updates; Supabase (PostgreSQL) as a managed database; ESP32 because it is cheap and has built-in Bluetooth LE; native Kotlin on Android because background Bluetooth scanning needs a real Android service.

**How did you test it?**
Be exact. Say what you have actually done: for example, "two accounts matched on the website", "the Library beacon was detected by nRF Connect, by the website, and by the phone app" — only if you saw each one. Backend logic was also checked with an automated test script (30 checks) against a simulated database during development of this version.

---

## Features that are NOT finished — say so first

- **SkillCoins, session counts and ratings** are fields in the database and are shown on the dashboard and leaderboard, but nothing yet earns or changes them. Verified sessions and peer ratings are the next phase.
- **Chat / contact / session booking** is not built. Today the match tells you *who* to talk to; you walk over and talk.
- **Preview demo** profiles are simulated and labelled as such. They are not students.
- **Only Android** has automatic background scanning.

---

## Limitations and future work (copy to one slide)

**Today (prototype)**
- Works for three campus zones with ESP32 BLE beacons; matches students by complementary skills
- Website uses user-initiated Web Bluetooth; Android app scans in the background
- Live presence is in server memory; heartbeat expires stale phones

**Known limits**
- Room accuracy is approximate (signal strength), not measured room-level
- Beacons are not authenticated; HTTP only; Android only
- Ratings, coins and sessions are not yet functional

**Next**
1. Measure RSSI per room and tune thresholds from data
2. Authenticated rotating beacon IDs; HTTPS; secure cookies
3. Verified session completion, peer ratings, in-app chat
4. Opt-in/out controls and data retention policy
5. Redis-backed presence and load testing; iOS app

---

## Know your own code (be ready to open these)

| Question | Where to look |
|---|---|
| "Show me the matching logic" | `skillbeacon-server/server.js` → `calculateMatchScore` |
| "How does the server know who is in a zone?" | `server.js` → `zonePresence`, `/api/zones/enter`, `/api/zones/heartbeat` |
| "How do ghost users disappear?" | `server.js` → `sweepExpiredScanners` |
| "How is the password protected?" | `server.js` → `/api/auth/login` (bcrypt, rate limit) |
| "How does the phone decide it is in a zone?" | `android-scanner/.../BeaconScanService.kt` → `inspect()`, constants at the bottom |
| "What does the beacon broadcast?" | `beacon-firmware/LibraryBeacon/LibraryBeacon.ino` |
| "Where do the 3 zones come from?" | `supabase-setup.sql` and `zonePresence` in `server.js` |
