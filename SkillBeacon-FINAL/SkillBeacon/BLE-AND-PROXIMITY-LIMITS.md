# BLE proximity: what this prototype can and cannot claim

## ESP32 beacon operation

Each ESP32 advertises a unique name and a shared SkillBeacon BLE service. The GATT characteristic returns its configured zone ID. Once firmware is uploaded, the board can be disconnected from the laptop and powered independently from a USB power bank or wall adapter. USB is power only during the demonstration; Bluetooth is the wireless link.

## Website / browser mode

The React website calls `navigator.bluetooth.requestDevice()` from a button click, filters for `SkillBeacon-` devices, connects to one selected ESP32, and reads the zone characteristic. The user must initiate selection. This is a useful, genuine BLE demonstration but is not passive scanning, does not continuously compare all beacons, and cannot reliably deliver notifications while the browser is closed or suspended.

## Phone arrival alerts

The `android-scanner` module uses Android's native `BluetoothLeScanner` in a foreground service. It filters on the BLE service UUID, maps beacon names to zone IDs, requires repeated sightings above an RSSI threshold, notifies on a stable zone entry, and sends an authenticated request to `POST /api/zones/enter`. The foreground service shows a persistent notification while scanning. Android version, manufacturer battery restrictions, granted permissions, and Wi-Fi reachability all affect results.

This Android module is source code, not a prebuilt APK. Build it in Android Studio and test with the exact ESP32 boards and phone before claiming the native flow is complete.

## False detections / room boundaries

BLE signal strength is noisy. A wall does not create a clean boundary, and adjacent rooms may hear the same beacon. The scanner starts at `MIN_RSSI = -78 dBm`, requires three sightings in a 3.5-second window, and waits 14 seconds without sightings before considering the current beacon lost. These are initial values, not universal truths. During venue setup, record RSSI in the target room and next room, then tune `MIN_RSSI`, `REQUIRED_HITS`, `SIGHTING_WINDOW_MS`, `EXIT_AFTER_MS`, and the switch cooldown. Do not claim room-level accuracy until you have measured it.

## Privacy / consent

The current prototype updates zone presence after a user signs in and starts the scanner or chooses a beacon. Explain this in the demo. A production rollout would need clear opt-in/out controls, expiry of stale presence, retention limits, and a formal campus privacy policy.
