#pragma once

#include <Arduino.h>

namespace device {

constexpr size_t kMaxMessageLength = 80;
constexpr uint8_t kMinimumBrightness = 10;
constexpr uint8_t kMaximumBrightness = 100;

struct DeviceConfig {
  String message;
  String theme;
  uint8_t brightness;
};

DeviceConfig defaultConfig();
bool isValid(const DeviceConfig &config);

}  // namespace device
