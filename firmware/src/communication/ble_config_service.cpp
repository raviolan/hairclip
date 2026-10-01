#include <Arduino.h>
#include <NimBLEDevice.h>
#include "communication/ble_config_service.h"
#include "device/config_store.h"

namespace {
constexpr char kServiceUuid[] = "7d6f0001-9c32-4eb6-a5c4-76d3ec4a0001";
constexpr char kControlUuid[] = "7d6f0002-9c32-4eb6-a5c4-76d3ec4a0001";
constexpr char kStateUuid[] = "7d6f0003-9c32-4eb6-a5c4-76d3ec4a0001";
constexpr uint32_t kStateChunkPacingMs = 30;
constexpr size_t kStateChunkPayloadBytes = 120;
NimBLECharacteristic *stateCharacteristic = nullptr;
communication::BleConfigService *serviceInstance = nullptr;
class ControlCallbacks final : public NimBLECharacteristicCallbacks { void onWrite(NimBLECharacteristic *c, NimBLEConnInfo &) override { if (serviceInstance) { const std::string value=c->getValue(); serviceInstance->ingest(String(value.c_str())); } } };
class ServerCallbacks final : public NimBLEServerCallbacks { void onConnect(NimBLEServer *, NimBLEConnInfo &) override { Serial.println("BLE client connected"); } void onDisconnect(NimBLEServer *, NimBLEConnInfo &, int reason) override { Serial.printf("BLE client disconnected: %d\n", reason); Serial.println("BLE advertising resumed"); } };
}
namespace communication {
void BleConfigService::begin(device::ConfigStore &store) {
  store_ = &store; serviceInstance = this;
  const uint64_t mac = ESP.getEfuseMac();
  snprintf(deviceName_, sizeof(deviceName_), "Hairclip-%04X", static_cast<unsigned>(mac & 0xffff));
  NimBLEDevice::init(deviceName_);
  NimBLEServer *server = NimBLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());
  server->advertiseOnDisconnect(true);
  NimBLEService *service = server->createService(kServiceUuid);
  NimBLECharacteristic *control=service->createCharacteristic(kControlUuid, NIMBLE_PROPERTY::WRITE); control->setCallbacks(new ControlCallbacks());
  stateCharacteristic = service->createCharacteristic(kStateUuid, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY);
  service->start();
  NimBLEAdvertising *advertising = NimBLEDevice::getAdvertising();
  if (!advertising->setName(deviceName_)) Serial.println("BLE advertising name setup failed");
  advertising->enableScanResponse(true);
  if (!advertising->addServiceUUID(kServiceUuid)) Serial.println("BLE service UUID setup failed");
  Serial.println("BLE initialized");
  Serial.printf("BLE advertising name: %s\n", deviceName_);
  if (!advertising->start()) Serial.println("BLE advertising start failed");
  else Serial.println("BLE advertising started");
}
void BleConfigService::end() {
  if (!store_) return;
  NimBLEDevice::deinit(true);
  stateCharacteristic = nullptr;
  serviceInstance = nullptr;
  store_ = nullptr;
  inbound_ = "";
  outboundSnapshot_ = "";
  pending_ = false;
  outboundActive_ = false;
  Serial.println("BLE deinitialized for deep sleep");
}
void BleConfigService::publishResult(uint8_t transferId, bool accepted, const char *reason) {
  if (!stateCharacteristic) return;
  String frame = "1,A," + String(transferId);
  if (accepted) frame += ",OK";
  else { frame += ",REJECTED,"; frame += reason ? reason : "unknown"; }
  stateCharacteristic->setValue(frame.c_str());
  if (!stateCharacteristic->notify()) Serial.println("BLE result notification failure");
}
void BleConfigService::publish(const device::DeviceConfig &, bool deferFirstChunk) { if (!stateCharacteristic || !store_) return; String json; if(!store_->serialize(json))return; const uint8_t count=(json.length()+kStateChunkPayloadBytes-1)/kStateChunkPayloadBytes; if(!count || count>10)return; outboundSnapshot_=json; outboundTotalChunks_=count; outboundNextChunk_=0; outboundLastSentAtMs_=millis(); outboundHasSentChunk_=false; outboundFirstChunkDeferred_=deferFirstChunk; outboundActive_=true; Serial.printf("BLE state snapshot queued: %u chunks\n", count); }
void BleConfigService::ingest(const String &frame) { if(frame=="1,R") { Serial.println("BLE state request received"); if(store_)publish(store_->current()); return; } int a=frame.indexOf(','),b=frame.indexOf(',',a+1),c=frame.indexOf(',',b+1),d=frame.indexOf(',',c+1),e=frame.indexOf(',',d+1); if(a<0||b<0||c<0||d<0||e<0||frame.substring(0,a)!="1"||frame.substring(a+1,b)!="C"){Serial.println("BLE config malformed frame");return;} uint8_t id=frame.substring(b+1,c).toInt(), index=frame.substring(c+1,d).toInt(), total=frame.substring(d+1,e).toInt(); if(!id||total==0||total>10||index>=total){Serial.println("BLE config malformed frame");return;} if(index==0){inbound_="";expectedChunk_=0;totalChunks_=total;transferId_=id;} if(id!=transferId_||total!=totalChunks_||index!=expectedChunk_){Serial.println("BLE config transfer mismatch");inbound_="";publishResult(id,false,"transfer-mismatch");return;} if(inbound_.length()+frame.length()-e-1>1200){Serial.println("BLE config payload too large");inbound_="";publishResult(id,false,"payload-too-large");return;} inbound_+=frame.substring(e+1); expectedChunk_++;receivedAtMs_=millis(); Serial.printf("BLE config chunk received: %u/%u\n", index+1,total); if(expectedChunk_==totalChunks_){pending_=true;Serial.println("BLE config assembled");} }
bool BleConfigService::process() { bool applied=false; if(!pending_){if(!inbound_.isEmpty()&&millis()-receivedAtMs_>5000){Serial.println("BLE config incomplete transfer timeout");publishResult(transferId_,false,"incomplete-transfer");inbound_="";}} else { pending_=false; device::DeviceConfig next; if(!device::ConfigStore::deserialize(inbound_.c_str(),next)){Serial.println("BLE config rejected: JSON parse or invalid config");publishResult(transferId_,false,"invalid-config");inbound_="";} else {Serial.println("BLE config decoded");Serial.println("BLE config validation passed");if(!store_->update(next)){Serial.println("BLE config rejected: persistence failure");publishResult(transferId_,false,"persistence-failure");inbound_="";} else {inbound_="";Serial.println("BLE config persisted");Serial.println("BLE config applied");publishResult(transferId_,true);publish(store_->current(),true);applied=true;}} } const uint32_t now=millis(); const bool firstChunkReady=!outboundHasSentChunk_&&!outboundFirstChunkDeferred_; const bool pacedChunkReady=(outboundHasSentChunk_||outboundFirstChunkDeferred_)&&now-outboundLastSentAtMs_>=kStateChunkPacingMs; if(outboundActive_ && (firstChunkReady || pacedChunkReady)){ const size_t start=outboundNextChunk_*kStateChunkPayloadBytes; String frame="1,S,1,"+String(outboundNextChunk_)+","+String(outboundTotalChunks_)+","+outboundSnapshot_.substring(start,min<size_t>(outboundSnapshot_.length(),start+kStateChunkPayloadBytes)); stateCharacteristic->setValue(frame.c_str()); if(!stateCharacteristic->notify())Serial.println("BLE notification failure"); Serial.printf("BLE state chunk sent: %u/%u\n", outboundNextChunk_+1,outboundTotalChunks_); outboundLastSentAtMs_=now; outboundHasSentChunk_=true; outboundFirstChunkDeferred_=false; if(++outboundNextChunk_==outboundTotalChunks_){outboundActive_=false;outboundSnapshot_="";Serial.println("BLE state snapshot complete");} } return applied; }
uint32_t BleConfigService::nextWorkDelayMs(uint32_t now) const {
  if (pending_ || (outboundActive_ && !outboundHasSentChunk_ && !outboundFirstChunkDeferred_)) return 0;
  uint32_t delayMs = UINT32_MAX;
  if (!inbound_.isEmpty()) delayMs = min(delayMs, static_cast<uint32_t>(5000 - min<uint32_t>(5000, now - receivedAtMs_)));
  if (outboundActive_) delayMs = min(delayMs, static_cast<uint32_t>(kStateChunkPacingMs - min<uint32_t>(kStateChunkPacingMs, now - outboundLastSentAtMs_)));
  return delayMs;
}
const char *BleConfigService::deviceName() const { return deviceName_; }
}  // namespace communication
