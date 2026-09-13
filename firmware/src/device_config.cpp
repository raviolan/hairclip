#include "device/device_config.h"

namespace device {

DeviceConfig defaultConfig() {
  return {"Hello from Hairclip", "ocean", 80};
}

bool isValid(const DeviceConfig &config) {
  return config.message.length() <= kMaxMessageLength && !config.theme.isEmpty() &&
         config.brightness >= kMinimumBrightness && config.brightness <= kMaximumBrightness;
}

}  // namespace device
