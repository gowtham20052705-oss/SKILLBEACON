# SkillBeacon — Review Edition

SkillBeacon is a proximity-aware peer-learning prototype for a college campus. Students choose skills they can teach and skills they want to learn. When two students share a configured zone, the matching engine looks for complementary skills and the dashboard surfaces learning partners.

## What's improved in this edition

- **Full visual redesign:** responsive workspace, campus-zone cards, status indicators, match cards, progress summaries, mobile navigation, and a dedicated profile editor.
- **No arbitrary eight-skill cap:** each student can add any practical skill, including custom skills and hobbies. The backend profile-update route no longer rejects lists over eight.
- **Editable student profile:** name, department, year, teaching skills, and learning interests can be updated after registration.
- **More useful matching UI:** reciprocal swaps, “they can teach you,” and “you can teach them” are clearly distinguished. Empty states explain the next step.
- **Safer public leaderboard:** only public profile fields are returned; private email and password fields are not included.
- **REST-to-web presence updates:** a student detected by the native scanner can update the API and notify web-connected peers in the same zone.
- **BLE hardware:** existing ESP32 firmware advertises a zone-specific service and is powered separately from the laptop after flashing.
- **Optional Android scanner source:** an Android foreground service scans for the BLE service, adds a dwell threshold to reduce one-off signal detections, issues a local zone-arrival notification, and posts presence to the existing backend.

## Tech stack

- React + Vite frontend
- Node.js + Express API
- Supabase PostgreSQL through the Supabase Data API
- JWT authentication and bcrypt password hashing
- Socket.IO for live web-client events
- ESP32 BLE service advertisement and GATT zone characteristic
- Android companion source using the native Bluetooth LE scanner and foreground service

## Start the already-configured Windows project

Preserve your existing `skillbeacon-server\.env` file. It contains your project's own Supabase URL and secret key and is intentionally not included in this package.

Backend terminal:

```powershell
cd "$env:USERPROFILE\Desktop\SkillBeacon-Fixed\SkillBeacon\skillbeacon-server"
npm.cmd run dev
```

Frontend terminal:

```powershell
cd "$env:USERPROFILE\Desktop\SkillBeacon-Fixed\SkillBeacon\skillbeacon-app"
npm.cmd run dev
```

Open `http://localhost:3000`. Keep both terminals open. The server should report `SKILLBEACON SERVER READY` and `Supabase: CONNECTED`.

## Important BLE distinction

The web dashboard's **Connect a physical beacon** action uses Web Bluetooth. The user must initiate the action and choose a beacon in the browser chooser. This does **not** silently scan while the browser is closed or reliably produce background phone notifications.

For automatic arrival alerts on a phone, build and test the `android-scanner` companion app. Its source is included, but this package does not include a prebuilt APK. Background scan behavior, phone permissions, signal thresholds, and local-network connectivity must be tested on the actual Android phone and ESP32 boards before being claimed as verified.

See `DEMO-RUNBOOK.md`, `ANDROID-SCANNER-SETUP.md`, and `BLE-AND-PROXIMITY-LIMITS.md` before the review.
