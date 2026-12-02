# SkillBeacon FINAL — start here

This ZIP is an **update for your existing project**. It does not contain your `.env` or `node_modules`, so copying it over your project will not touch your Supabase keys or installed packages.

Read this file top to bottom once. Then follow Part 1, 2, 3 in order.

---

## What was checked and what was NOT

| Part | How it was checked | Status |
|---|---|---|
| Backend (`server.js`) | Ran the real server code against a simulated database with 30 automated checks (login, wrong passwords, rate limit, matching, phone heartbeat, expiry, live push, CORS, error handling) | All 30 passed |
| Website (`skillbeacon-app`) | Syntax check of every `.jsx` / `.js` file | Passed. **Not opened in a browser by me.** |
| Android app (`.kt` files) | Read line by line, brace/bracket check | **Not compiled by me** (no Android tools available here). You must build it. A backup of your working originals is in `_ROLLBACK-ORIGINALS` |
| Real Supabase, real ESP32, real phone Bluetooth | Not possible for me | **Only you can confirm these** |

Do not tell anyone a feature "works" until you have seen it work yourself.

---

## What changed (short list)

**Phone sign-in problem**
- The backend window now prints your laptop's current address: `📱 Phone app URL: http://…:5000`. Your laptop's address can change, so always copy it from there.
- New `ALLOW-PHONE-ACCESS.bat` opens Windows Firewall for port 5000. A blocked port is the most likely reason the phone said "failed to connect" (I have not confirmed this on your laptop; the Chrome test in Part 2 will tell us).
- The phone app has a new **Test connection to laptop** button and explains in plain words why a connection failed.

**Real bugs fixed**
- Typing a wrong password on the website used to reload the page and erase the error message. Fixed.
- Closing the website tab used to wipe a student who was placed in a zone by the phone. Fixed.
- A phone that dies or leaves Wi-Fi used to leave a "ghost" student in the zone forever. Now the phone sends a heartbeat every 25 seconds and the server removes it after about 75 seconds of silence.
- The phone now also notices when a new compatible student arrives while it is already in a zone, and shows a notification (checked every ~25 seconds).
- Declining the notification permission no longer stops Bluetooth scanning from starting.
- The phone app now shows live signal strength ("Seeing the Library beacon (-62 dBm)") so you can see why a zone is or is not confirmed.
- Matches now show department and year. Skills like `JS`/`JavaScript`, `ML`/`Machine learning`, `UI design`/`UI/UX design` now match each other.
- Login is limited after 10 wrong attempts in 5 minutes. Broken requests now return a clean error instead of a web page of code.
- Only students who are in a zone can ask the server who else is in it (before, any signed-in student could list any zone).
- The website works when opened from another device on your Wi-Fi, and the greeting now follows the time of day.

**Not changed on purpose:** Gradle files, firmware, database setup. Your Android build works, so I did not touch the build setup. Your three ESP32 boards do not need re-flashing.

---

## PART 1 — Install the update (10 minutes)

**1.** In VS Code, click in each terminal (backend and frontend) and press `Ctrl + C` to stop them.

**2.** Unzip `SkillBeacon-FINAL.zip` on your Desktop (right-click → Extract All). You get a folder `SkillBeacon-FINAL`.

**3.** Open it. Inside you will see a folder called `SkillBeacon`. Open that folder too. Press `Ctrl + A` (select all), then `Ctrl + C` (copy).

**4.** Open this folder in File Explorer:

```text
C:\Users\gowthamm\Desktop\SkillBeacon-Fixed\SkillBeacon
```

Press `Ctrl + V`. When Windows asks about files with the same name, choose **Replace the files in the destination**.

**5.** Start the backend. In VS Code, open a terminal and paste:

```text
cd "$env:USERPROFILE\Desktop\SkillBeacon-Fixed\SkillBeacon\skillbeacon-server"
npm.cmd run dev
```

**6.** Look at the output. You must see `SKILLBEACON SERVER READY` and a line like:

```text
📱 Phone app URL: http://192.168.1.6:5000   (Wi-Fi)
```

Write that address on paper. If there are two lines, use the one that starts with the same numbers as the Wi-Fi your phone is on (usually `192.168.…`).

**7.** Open a second terminal and start the website:

```text
cd "$env:USERPROFILE\Desktop\SkillBeacon-Fixed\SkillBeacon\skillbeacon-app"
npm.cmd run dev
```

**8.** Open `http://localhost:3000` in Chrome. Sign in. If the dashboard appears, the website update is installed.

---

## PART 2 — Fix the phone sign-in (one step at a time)

**Step A — The Chrome test.**
On your phone: turn **mobile data OFF**. Make sure the phone is on the same Wi-Fi as the laptop. Open **Chrome** (not the SkillBeacon app) and type your address from Part 1 step 6 followed by `/api/health`, for example:

```text
http://192.168.1.6:5000/api/health
```

- **You see text containing `"success":true`** → the network is fine. Go to Step C.
- **It keeps loading and then fails / "site can't be reached"** → go to Step B.
- **"Connection refused"** → the backend is not running, or the port is wrong. Check the backend terminal.

**Step B — Open the Windows Firewall.**
1. On the laptop, open the project folder in File Explorer.
2. **Right-click** `ALLOW-PHONE-ACCESS.bat` → **Run as administrator** → Yes.
3. Wait for `DONE`. Then repeat Step A on the phone.

If Step A still fails:
- Check the phone and laptop are on the **same** Wi-Fi name. Guest Wi-Fi and college Wi-Fi often block devices from talking to each other ("client isolation"). That cannot be fixed from our code.
- **Plan B (use this if the college Wi-Fi blocks devices from talking to each other):** turn on the **hotspot of a different phone** (leave its mobile data ON, because the laptop still needs internet to reach Supabase). Connect **both** the laptop and the scanner phone to that hotspot. Stop the backend (`Ctrl + C`), run `npm.cmd run dev` again, and use the **new** `📱 Phone app URL` printed in the backend window. Then repeat Step A.

**Step C — Rebuild the Android app.**
1. Open Android Studio with the `android-scanner` project.
2. Plug in the phone, choose it at the top, and press the green **Run** button.
3. **If you see a red build error:** do not fix anything. Copy the first red error line and send it to me. To go back instantly, copy `_ROLLBACK-ORIGINALS\MainActivity.kt.original` over `android-scanner\app\src\main\java\com\skillbeacon\scanner\MainActivity.kt`, and the same for `BeaconScanService.kt.original`, deleting the `.original` ending.

**Step D — Use the new app screen.**
1. Type the address (for example `http://192.168.1.6:5000`).
2. Tap **Test connection to laptop**. You should see "Connected." If not, the message tells you which cause is likely.
3. Type your USN and password, tap **Sign in to SkillBeacon**.
4. Tap **Start wireless zone scanning**. Allow **Nearby devices** (and notifications if asked).

---

## PART 3 — Test in this order (stop at the first thing that fails)

1. **Website only.** Make two accounts with opposite skills: Student A teaches `Python`, wants `SQL`. Student B teaches `SQL`, wants `Python`. Open the website for A in a normal Chrome window and B in an **Incognito** window. Put both in the same zone (click the zone card). Each should show the other as a **TWO-WAY SKILL SWAP**.
2. **Library beacon from the website.** Click **Connect a physical beacon**, choose `SkillBeacon-Library`. (You already did this once.)
3. **Library beacon from the phone app.** Keep the Library ESP32 on the wall charger. Stand near it with the app scanning. Watch the status text on the phone. You should see "Seeing the Library beacon (… dBm)", then a notification "Library".
4. **Phone + website together.** Sign in as Student A on the phone and Student B on the laptop website. When A's phone detects the Library beacon, put B in Library on the website. B should see A as a match. If the phone is already in the zone, it should show a "New learning partner nearby" notification within about 30 seconds.
5. **Leave and return.** Walk away with the phone until the app says the range was lost (about 14 seconds), then come back.
6. **Only after 1–5 work:** power the other two boards and test the Lab and Cafeteria.

Write down what you actually saw (even a screenshot). That is your evidence for the review.

### Realme phone setting that matters
Realme phones stop background apps aggressively. Before the demo: Settings → Apps → SkillBeacon Scanner → Battery → allow background activity / **Don't optimize**. Open the recent-apps screen and lock the app. Keep the phone screen on during the demo if you can.

### Tuning the distance
Everything is in `BeaconScanService.kt`: `MIN_RSSI = -78`. If the phone says "weak signal" in the right room, use `-85`. If it detects a beacon from the wrong room, use `-68`. Change one thing at a time and rebuild.

---

## PART 4 — The demo (5–7 minutes)

1. **Say the problem (30 s):** "Students who could help each other sit a few metres apart and never know."
2. **Show the website (1 min):** sign in, open **Edit profile**, show that skills are not limited to eight.
3. **Show a beacon (1 min):** point at the ESP32 on a wall charger. "No laptop cable. It only broadcasts its name and zone."
4. **Two students match (2 min):** two accounts, same zone, show the match card and the reason (shared skills).
5. **Phone scanner (1–2 min):** phone detects the zone and notifies. Say clearly: "Browsers cannot scan silently, so the Android app does the background part."
6. **Limits slide (1 min):** read the limits yourself before anyone asks. See `REVIEW-QA-AND-LIMITATIONS.md`.

Never press **Preview demo** and present those people as real users. The screen already marks them as simulated.

### If something fails on the day
- **Phone cannot sign in** → show the website flow with the Library beacon, and play your screen recording of the phone scanning.
- **Beacon not found** → click a zone manually on the website ("zone simulation") and say so honestly.
- **Backend crashed** → press `Ctrl + C`, run `npm.cmd run dev` again. Presence is held in memory, so students need to re-enter their zone.
- **Record a 60-second screen recording tonight** of every part working. That is your safety net.

---

## PART 5 — After the review (not tonight)

Your uploaded ZIP contained `skillbeacon-server\.env`, which holds your Supabase secret key and JWT secret. That ZIP was uploaded to this chat. After the review:
1. In the Supabase dashboard, create a new secret key and delete the old one.
2. Generate a new JWT secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and put it in `.env`.
3. Restart the backend. Everyone will have to sign in again; that is expected.

Do this **after** the review so nothing changes the night before.

---

## Files in this ZIP worth knowing

| File | Why |
|---|---|
| `00-START-HERE-FINAL.md` | This file |
| `REVIEW-QA-AND-LIMITATIONS.md` | Questions you may be asked, honest answers, and your limits/future-work slide |
| `ALLOW-PHONE-ACCESS.bat` / `REMOVE-PHONE-ACCESS.bat` | Open / close the Windows Firewall port (run as administrator) |
| `ANDROID-SCANNER-SETUP.md` | Updated phone-app instructions |
| `_ROLLBACK-ORIGINALS/` | Your previous working versions of the 5 files I changed |

Files I changed: `skillbeacon-server/server.js`, `skillbeacon-app/src/services/api.js`, `skillbeacon-app/src/services/socket.js`, `skillbeacon-app/src/pages/DashboardPage.jsx`, and the two Android files `MainActivity.kt` and `BeaconScanService.kt`.
