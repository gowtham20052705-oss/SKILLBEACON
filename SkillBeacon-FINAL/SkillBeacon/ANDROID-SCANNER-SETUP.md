# Android BLE scanner companion (updated)

The scanner is a small native Android app. It runs a foreground service that listens for the three ESP32 beacons, shows a notification when you arrive in a zone, and tells the SkillBeacon backend where you are.

The ESP32 boards only need power. They do not need a laptop connection.

## 1. Backend on the laptop

Start the backend (`npm.cmd run dev` inside `skillbeacon-server`). It prints one or more lines like:

```text
📱 Phone app URL: http://192.168.1.6:5000   (Wi-Fi)
```

Use that address in the phone app. Do **not** use `localhost`; on a phone, `localhost` means the phone itself. The address can change when the laptop reconnects to Wi-Fi, so copy it again if sign-in stops working.

The phone and the laptop must be on the **same Wi-Fi** (not guest Wi-Fi, not mobile data).

If the phone cannot reach the laptop, right-click `ALLOW-PHONE-ACCESS.bat` → **Run as administrator** once. It opens Windows Firewall for port 5000. To undo it later, run `REMOVE-PHONE-ACCESS.bat` the same way.

Quick network check, on the phone in Chrome: open `http://YOUR-ADDRESS:5000/api/health`. You should see text containing `"success":true`.

## 2. Build and run

1. Open Android Studio → **Open** → choose the `android-scanner` folder.
2. The project already contains the Gradle wrapper. **Do not change Gradle versions** if the build works (your build uses Gradle 8.9 and Android Gradle Plugin 8.7.3).
3. Plug in the phone (USB debugging on), pick it at the top, press the green **Run** button.

## 3. Use the app

1. Type the backend address.
2. Tap **Test connection to laptop**. "Connected" means the phone can reach the backend. If it fails, the message explains the likely cause.
3. Enter your USN and password → **Sign in to SkillBeacon**.
4. Tap **Start wireless zone scanning** and allow **Nearby devices**. Allow notifications if asked (scanning still works without them, but you will not see arrival alerts).
5. Look for the ongoing **SkillBeacon is scanning** notification.
6. Stand near a powered beacon. The status box shows what the phone hears, for example `Seeing the Library beacon (-62 dBm). Confirming…`, then the zone is confirmed.

While you stay in the zone, the phone checks in every 25 seconds. If a new compatible student arrives, you get a "New learning partner nearby" notification. If the phone is switched off or leaves Wi-Fi, the server drops it from the zone after about 75 seconds.

## 4. Tune for your room

Open `app/src/main/java/com/skillbeacon/scanner/BeaconScanService.kt` and look at the constants at the bottom:

| Constant | Default | Meaning |
|---|---|---|
| `MIN_RSSI` | -78 | Weakest signal accepted. Use `-85` if the right room is not detected, `-68` if a neighbouring room is detected by mistake |
| `REQUIRED_HITS` | 3 | Sightings needed to confirm a zone |
| `SIGHTING_WINDOW_MS` | 3500 | Time window for those sightings |
| `EXIT_AFTER_MS` | 14000 | Silence before the phone decides you left |
| `SWITCH_COOLDOWN_MS` | 7000 | Minimum time before switching to a different beacon |
| `HEARTBEAT_EVERY_MS` | 25000 | How often the phone checks in with the server |

Change one value at a time, rebuild, and test with your real boards. These are starting points, not measured room accuracy.

## Troubleshooting

- **"Timed out" on Test connection** → firewall (run `ALLOW-PHONE-ACCESS.bat` as administrator), wrong/old address, or the phone is not on the same Wi-Fi.
- **"Connection refused"** → the backend is not running, or the port is not 5000.
- **Test passes but sign-in says "Invalid USN or password"** → the network is fine; check the USN/password you registered on the website.
- **"Too many failed sign-in attempts"** → wait 5 minutes.
- **Scan finds nothing** → Bluetooth on, permission granted, board powered and flashed with the matching sketch, stand nearer.
- **"Signal is weak"** → move closer, or lower `MIN_RSSI` (for example `-85`).
- **Works, then stops after a few minutes** → Realme/Oppo battery management. Settings → Apps → SkillBeacon Scanner → Battery → allow background activity / **Don't optimize**, and lock the app in the recent-apps screen.
- **Build error after updating** → copy the first red error line to your helper. To go back, copy `_ROLLBACK-ORIGINALS\MainActivity.kt.original` and `BeaconScanService.kt.original` over the two files (removing `.original`).
