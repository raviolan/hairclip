#include "device/config_store.h"

namespace device {

ConfigStore::ConfigStore() : config_(defaultConfig()) {}

const DeviceConfig &ConfigStore::current() const { return config_; }

bool ConfigStore::update(const DeviceConfig &next) {
  if (!isValid(next)) {
    return false;
  }
  config_ = next;
  return true;
}

}  // namespace device
