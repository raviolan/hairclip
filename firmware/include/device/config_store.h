#pragma once

#include "device_config.h"

namespace device {

class ConfigStore {
 public:
  ConfigStore();

  const DeviceConfig &current() const;
  bool update(const DeviceConfig &next);

 private:
  DeviceConfig config_;
};

}  // namespace device
