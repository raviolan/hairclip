#include <Arduino.h>
#include <NimBLEDevice.h>
#include "communication/ble_config_service.h"

namespace {
constexpr char kServiceUuid[] = "7d6f0001-9c32-4eb6-a5c4-76d3ec4a0001";
constexpr char kControlUuid[] = "7d6f0002-9c32-4eb6-a5c4-76d3ec4a0001";
constexpr char kStateUuid[] = "7d6f0003-9c32-4eb6-a5c4-76d3ec4a0001";
NimBLECharacteristic *stateCharacteristic = nullptr;
}
namespace communication {
void BleConfigService::begin() {
  const uint64_t mac = ESP.getEfuseMac();
  snprintf(deviceName_, sizeof(deviceName_), "Hairclip-%04X", static_cast<unsigned>(mac & 0xffff));
  NimBLEDevice::init(deviceName_);
  NimBLEServer *server = NimBLEDevice::createServer();
  NimBLEService *service = server->createService(kServiceUuid);
  service->createCharacteristic(kControlUuid, NIMBLE_PROPERTY::WRITE);
  stateCharacteristic = service->createCharacteristic(kStateUuid, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY);
  service->start();
  NimBLEAdvertising *advertising = NimBLEDevice::getAdvertising();
  advertising->addServiceUUID(kServiceUuid); advertising->start();
  Serial.printf("BLE advertising: %s\n", deviceName_);
}
void BleConfigService::publish(const device::DeviceConfig &) { if (stateCharacteristic) stateCharacteristic->notify(); }
const char *BleConfigService::deviceName() const { return deviceName_; }
}  // namespace communication
