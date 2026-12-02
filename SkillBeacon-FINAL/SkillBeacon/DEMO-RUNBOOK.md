# SkillBeacon college-review demo runbook

## What the prototype should demonstrate

1. A student has a profile with any number of teaching and learning skills, including a custom skill.
2. The profile can be edited after registration.
3. A room's ESP32 identifies the zone through its advertised BLE service / characteristic.
4. Two authenticated students in the same zone receive complementary-skill matches.
5. A separately powered Android phone can scan for beacons using the optional native scanner source and display a local zone-arrival notification after it is built and tested.

## Before the review

- Start the backend and website. Confirm `http://localhost:5000/api/health` returns success and the dashboard loads at `http://localhost:3000`.
- Make two different student accounts. Give them **complementary** skills: for example, Student A teaches `Python` and wants to learn `SQL`; Student B teaches `SQL` and wants to learn `Python`.
- Log in as Student A and Student B on separate browser profiles or separate devices. They must have different USNs.
- Upload the Library, Computer Lab, and Cafeteria firmware sketches to three boards and label the boards.
- Try each physical beacon from the web dashboard once. The browser's chooser should show a `SkillBeacon-...` device and the dashboard should display the matching zone.

## How to show all zones without travelling across campus

Put each labelled ESP32 in a nearby room, corridor, or separate end of the review space. **After uploading firmware, disconnect each board's data cable and power it from a phone power bank or wall USB adapter.** Keep the laptop running the website in the main demo room. All three beacons advertise independently.

For the website-only test, click **Connect a physical beacon**, choose a nearby board, and show the zone being read wirelessly. You still have to click and choose the beacon because that's the browser permission model; the website is not passively scanning in the background.

For background phone arrival alerts, build/install `android-scanner` and run its foreground scanner service as described in `ANDROID-SCANNER-SETUP.md`. Place that phone in your pocket and walk between the nearby rooms. It must be on the same Wi-Fi network as the laptop backend to update server presence. Real RSSI range varies by ESP32 antenna, phone, walls, and room layout; tune `MIN_RSSI` in `BeaconScanService.kt` after measuring in the actual venue.

## Reliable two-user demonstration sequence

1. Start both web sessions and make sure the Socket.IO status is connected.
2. Put both accounts in the same zone (use the BLE chooser or the manual zone fallback).
3. On the second account, refresh the matches if the arrival event hasn't appeared yet.
4. Show the match reason and shared skills, not only the visual card.
5. Edit one account's skills, save, and refresh matches to demonstrate the profile-to-matching loop.
6. If the physical environment interferes, click **Preview demo**. The screen marks sample users as simulated. Do not present those sample profiles as live database matches.

## What to say in the viva

“Each ESP32 is a BLE zone beacon; it only needs its own USB power source after firmware upload. The web app uses a user-triggered Web Bluetooth connection for browser demonstrations. The companion Android module is the path for foreground/background phone scanning and local arrival notifications. The backend validates the student's token, records zone presence, and computes skill compatibility. The demo preview is explicitly simulated.”

## Do not claim without testing

- Silent/background BLE scanning in Chrome.
- Guaranteed detection through any wall or at a fixed distance.
- End-to-end messaging, session booking, or verified attendance; those are not implemented in this prototype.
- Android notification reliability until the companion app has been built, permissions accepted, and tested on the target phone.
