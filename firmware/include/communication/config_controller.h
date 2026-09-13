#pragma once

#include "device/device_config.h"

namespace communication {

class ConfigController {
 public:
  virtual ~ConfigController() = default;
  virtual bool apply(const device::DeviceConfig &config) = 0;
};

// Transport/provisioning implementations are intentionally deferred.

}  // namespace communication
