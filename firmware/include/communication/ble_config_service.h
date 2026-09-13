#pragma once

#include "device/device_config.h"

namespace communication {

// Hairclip local BLE protocol: service 7d6f0001-9c32-4eb6-a5c4-76d3ec4a0001,
// control 7d6f0002-9c32-4eb6-a5c4-76d3ec4a0001, state 7d6f0003-9c32-4eb6-a5c4-76d3ec4a0001.
class BleConfigService final {
 public:
  void begin();
  void publish(const device::DeviceConfig &config);
  const char *deviceName() const;
 private:
  char deviceName_[18] = "Hairclip-0000";
};
}  // namespace communication
