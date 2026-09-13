#pragma once

#include <Arduino.h>

namespace device {

constexpr size_t kMaxMessageLength = 80;
constexpr uint8_t kMinimumBrightness = 10;
constexpr uint8_t kMaximumBrightness = 100;

enum class Orientation : uint8_t { PlugFacingRight, PlugFacingLeft };

struct DeviceConfig {
  String message;
  String theme;
  uint8_t brightness;
  Orientation orientation;
};

DeviceConfig defaultConfig();
bool isValid(const DeviceConfig &config);
bool isValidTheme(const String &theme);

}  // namespace device
