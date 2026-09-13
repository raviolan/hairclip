#include <Arduino.h>
#include <NimBLEDevice.h>
#include "communication/ble_config_service.h"
#include "device/config_store.h"

namespace {
constexpr char kServiceUuid[] = "7d6f0001-9c32-4eb6-a5c4-76d3ec4a0001";
constexpr char kControlUuid[] = "7d6f0002-9c32-4eb6-a5c4-76d3ec4a0001";
constexpr char kStateUuid[] = "7d6f0003-9c32-4eb6-a5c4-76d3ec4a0001";
NimBLECharacteristic *stateCharacteristic = nullptr;
communication::BleConfigService *serviceInstance = nullptr;
class ControlCallbacks final : public NimBLECharacteristicCallbacks { void onWrite(NimBLECharacteristic *c, NimBLEConnInfo &) override { if (serviceInstance) { const std::string value=c->getValue(); serviceInstance->ingest(String(value.c_str())); } } };
}
namespace communication {
void BleConfigService::begin(device::ConfigStore &store) {
  store_ = &store; serviceInstance = this;
  const uint64_t mac = ESP.getEfuseMac();
  snprintf(deviceName_, sizeof(deviceName_), "Hairclip-%04X", static_cast<unsigned>(mac & 0xffff));
  NimBLEDevice::init(deviceName_);
  NimBLEServer *server = NimBLEDevice::createServer();
  NimBLEService *service = server->createService(kServiceUuid);
  NimBLECharacteristic *control=service->createCharacteristic(kControlUuid, NIMBLE_PROPERTY::WRITE); control->setCallbacks(new ControlCallbacks());
  stateCharacteristic = service->createCharacteristic(kStateUuid, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY);
  service->start();
  NimBLEAdvertising *advertising = NimBLEDevice::getAdvertising();
  advertising->addServiceUUID(kServiceUuid); advertising->start();
  Serial.printf("BLE advertising: %s\n", deviceName_);
}
void BleConfigService::publish(const device::DeviceConfig &) { if (!stateCharacteristic || !store_) return; String json; if(!store_->serialize(json))return; const uint8_t count=(json.length()+119)/120; for(uint8_t i=0;i<count;i++){ String frame="1,S,1,"+String(i)+","+String(count)+","+json.substring(i*120,min<size_t>(json.length(),(i+1)*120)); stateCharacteristic->setValue(frame.c_str()); stateCharacteristic->notify(); } }
void BleConfigService::ingest(const String &frame) { if(frame=="1,R") { if(store_)publish(store_->current()); return; } int a=frame.indexOf(','),b=frame.indexOf(',',a+1),c=frame.indexOf(',',b+1),d=frame.indexOf(',',c+1),e=frame.indexOf(',',d+1); if(a<0||b<0||c<0||d<0||e<0||frame.substring(0,a)!="1"||frame.substring(a+1,b)!="C")return; uint8_t id=frame.substring(b+1,c).toInt(), index=frame.substring(c+1,d).toInt(), total=frame.substring(d+1,e).toInt(); if(total==0||total>10||index>=total)return; if(index==0){inbound_="";expectedChunk_=0;totalChunks_=total;transferId_=id;} if(id!=transferId_||total!=totalChunks_||index!=expectedChunk_||inbound_.length()+frame.length()-e-1>1200){inbound_="";return;} inbound_+=frame.substring(e+1); expectedChunk_++;receivedAtMs_=millis(); if(expectedChunk_==totalChunks_)pending_=true; }
bool BleConfigService::process() { if(!pending_){if(!inbound_.isEmpty()&&millis()-receivedAtMs_>5000)inbound_="";return false;} pending_=false; device::DeviceConfig next; if(!device::ConfigStore::deserialize(inbound_.c_str(),next)||!store_->update(next)){inbound_="";return false;} inbound_=""; publish(store_->current()); return true; }
const char *BleConfigService::deviceName() const { return deviceName_; }
}  // namespace communication
