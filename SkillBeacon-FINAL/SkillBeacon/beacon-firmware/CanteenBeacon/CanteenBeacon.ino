// SkillBeacon ESP32 BLE Zone Beacon — Cafeteria
// Upload this sketch to the ESP32 assigned to the Cafeteria zone.
// Uses the BLE library included with the Espressif ESP32 Arduino board package.

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>

static const char* DEVICE_NAME = "SkillBeacon-Canteen";
static const char* ZONE_ID = "CANTEEN_ZONE";
static const char* SERVICE_UUID = "8c6f0001-8b7a-4c6d-9e1a-5b2d7f0a0001";
static const char* ZONE_CHARACTERISTIC_UUID = "8c6f0002-8b7a-4c6d-9e1a-5b2d7f0a0002";

// Restart advertising after a browser/device disconnects so this beacon can be reused.
class BeaconServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server) override {
    Serial.println("Bluetooth client connected");
  }

  void onDisconnect(BLEServer* server) override {
    delay(250);
    BLEDevice::startAdvertising();
    Serial.println("Bluetooth client disconnected; advertising restarted");
  }
};

void setup() {
  Serial.begin(115200);
  delay(500);

  BLEDevice::init(DEVICE_NAME);
  BLEServer* server = BLEDevice::createServer();
  server->setCallbacks(new BeaconServerCallbacks());
  BLEService* service = server->createService(SERVICE_UUID);

  BLECharacteristic* zoneCharacteristic = service->createCharacteristic(
    ZONE_CHARACTERISTIC_UUID,
    BLECharacteristic::PROPERTY_READ
  );
  zoneCharacteristic->setValue(ZONE_ID);

  service->start();

  BLEAdvertising* advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  advertising->start();

  Serial.println();
  Serial.println("====================================");
  Serial.println("SkillBeacon physical BLE beacon ready");
  Serial.print("Device name: ");
  Serial.println(DEVICE_NAME);
  Serial.print("Zone ID: ");
  Serial.println(ZONE_ID);
  Serial.println("Power this ESP32 continuously.");
  Serial.println("====================================");
}

void loop() {
  // The ESP32 keeps advertising while powered. The web app reads ZONE_ID
  // after the user chooses this beacon in the browser's Bluetooth prompt.
  delay(1000);
}
