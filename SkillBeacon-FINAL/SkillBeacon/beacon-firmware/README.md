# SkillBeacon ESP32 BLE firmware

Upload exactly one matching sketch to each ESP32 board.

| Physical zone | Sketch | Advertised name | GATT zone ID |
|---|---|---|---|
| Library | `LibraryBeacon/LibraryBeacon.ino` | `SkillBeacon-Library` | `LIBRARY_ZONE` |
| Computer Lab | `LabBeacon/LabBeacon.ino` | `SkillBeacon-Lab` | `LAB_ZONE` |
| Cafeteria | `CanteenBeacon/CanteenBeacon.ino` | `SkillBeacon-Canteen` | `CANTEEN_ZONE` |

## Upload once; deploy wirelessly

1. Install Arduino IDE and the ESP32 board package from Espressif.
2. Connect one ESP32 with a data-capable cable, select the matching port and a suitable board (often `ESP32 Dev Module`), then upload the intended `.ino` sketch.
3. Open Serial Monitor at 115200 baud and confirm the advertised name and zone ID.
4. Repeat for the other boards, each with its own zone sketch.
5. Disconnect the USB data cable. Use a phone power bank or wall USB adapter to keep the board powered in its demo room. **The ESP32 advertises over Bluetooth and does not need a live USB data connection to the laptop.**

`BLEDevice.h` is supplied with the Espressif ESP32 Arduino board package. These sketches advertise one shared 128-bit service UUID and expose a read-only characteristic containing the zone ID. The website uses a user-triggered Web Bluetooth GATT connection. The optional Android scanner filters advertisements by that service UUID and maps the advertised device name to a zone.

## Web Bluetooth limitation

The website must ask the user to choose a beacon. Standard Web Bluetooth in a browser cannot guarantee passive/background scanning and arrival alerts while the page is closed. Use `android-scanner` for the native scanning experiment, and verify it on the actual target phone before claiming it as complete.
