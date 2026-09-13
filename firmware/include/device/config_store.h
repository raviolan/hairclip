#pragma once

#include "device_config.h"

namespace device {

class ConfigStore {
 public:
  ConfigStore();
  void begin();

  const DeviceConfig &current() const;
  bool update(const DeviceConfig &next);
  bool serialize(String &json) const;
  static bool deserialize(const char *json, DeviceConfig &config);

 private:
  DeviceConfig config_;
};

}  // namespace device
