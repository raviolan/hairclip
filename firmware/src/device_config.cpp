#include "device/device_config.h"

namespace device {

DeviceConfig defaultConfig() {
  return {"Hello from Hairclip", "GASLIGHT", 80, Orientation::PlugFacingRight};
}

bool isValid(const DeviceConfig &config) {
  return config.message.length() <= kMaxMessageLength && isValidTheme(config.theme) &&
         config.brightness >= kMinimumBrightness && config.brightness <= kMaximumBrightness &&
         (config.orientation == Orientation::PlugFacingRight ||
          config.orientation == Orientation::PlugFacingLeft);
}

bool isValidTheme(const String &theme) {
  return theme == "GASLIGHT" || theme == "BADDIE" || theme == "BEST FRIENDS 4EVER" ||
         theme == "CASH$FLOW" || theme == "BOOBZ" || theme == "IDK IT WAS JUST CUTE";
}

}  // namespace device
