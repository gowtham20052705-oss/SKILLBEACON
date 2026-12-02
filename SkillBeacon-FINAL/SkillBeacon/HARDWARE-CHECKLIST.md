# SkillBeacon hardware checklist — wireless demo

## Hardware you already have

- Three ESP32 development boards: Library, Computer Lab, and Cafeteria.
- One suitable USB **data** cable to upload firmware to each board. Match the port on your board: many CP2102 boards use Micro-USB; some use USB-C.
- A USB power bank or wall USB adapter for each board when they are deployed. The ESP32 does not need to remain plugged into the laptop after firmware upload.
- A laptop with Bluetooth for the website Web Bluetooth demonstration.
- For phone-side automatic arrival alerts, an Android phone and the optional `android-scanner` app source. The native app must be built and tested; no APK is included.

## You do not need to buy

No GPS module, LCD, breadboard, jumper wires, separate Bluetooth module, or distance sensor is required for the BLE-zone prototype. Reuse safe power banks/chargers and cables you already own.

## Bring-up order

1. Connect one ESP32 to the computer using a data cable.
2. Upload `beacon-firmware/LibraryBeacon/LibraryBeacon.ino` to the first board, `LabBeacon/LabBeacon.ino` to the second, and `CanteenBeacon/CanteenBeacon.ino` to the third.
3. Check each board at 115200 baud in Arduino Serial Monitor after upload. The names should be `SkillBeacon-Library`, `SkillBeacon-Lab`, and `SkillBeacon-Canteen` respectively.
4. **Disconnect the programming cable.** Power each board from its own phone power bank or wall USB adapter. Do not keep the boards connected to the laptop during the wireless range demo.
5. For a website test, open `http://localhost:3000` in Chrome or Edge on the Bluetooth-enabled laptop, log in, click **Connect a physical beacon**, and choose the nearby `SkillBeacon-...` device. The website should read that beacon's zone ID over Bluetooth.
6. For a phone notification test, follow `ANDROID-SCANNER-SETUP.md`. The phone must have Bluetooth enabled, the required permissions granted, and Wi-Fi access to the laptop backend.
7. Before the review, place the labelled beacons in nearby rooms or separate ends of a corridor. Run a range test and tune the Android scanner's RSSI threshold if one room's beacon leaks into another.

## Important limitation

The website's browser chooser is user-initiated and is not a silent background scanner. The Android foreground service is the intended path for phone-side arrival alerts. Test it on the real phone before saying it works in the background. BLE range varies by room and hardware; a beacon signal is not an exact physical wall boundary.
