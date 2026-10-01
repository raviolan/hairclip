#pragma once

#include <stdint.h>

#include "device/device_config.h"
namespace device { class ConfigStore; }

namespace communication {

// Hairclip local BLE protocol: service 7d6f0001-9c32-4eb6-a5c4-76d3ec4a0001,
// control 7d6f0002-9c32-4eb6-a5c4-76d3ec4a0001, state 7d6f0003-9c32-4eb6-a5c4-76d3ec4a0001.
class BleConfigService final {
 public:
  void begin(device::ConfigStore &store);
  // Releases NimBLE before deep sleep. begin() recreates the service after wake.
  void end();
  bool process();
  uint32_t nextWorkDelayMs(uint32_t nowMs) const;
  void ingest(const String &frame);
  void publish(const device::DeviceConfig &config, bool deferFirstChunk = false);
  const char *deviceName() const;
 private:
  void publishResult(uint8_t transferId, bool accepted, const char *reason = nullptr);
  char deviceName_[18] = "Hairclip-0000";
  device::ConfigStore *store_ = nullptr;
  String inbound_;
  uint8_t expectedChunk_ = 0, totalChunks_ = 0, transferId_ = 0;
  uint32_t receivedAtMs_ = 0;
  bool pending_ = false;
  String outboundSnapshot_;
  uint8_t outboundTotalChunks_ = 0;
  uint8_t outboundNextChunk_ = 0;
  uint32_t outboundLastSentAtMs_ = 0;
  bool outboundHasSentChunk_ = false;
  bool outboundFirstChunkDeferred_ = false;
  bool outboundActive_ = false;
};
}  // namespace communication
