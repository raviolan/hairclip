#pragma once

#include <Arduino.h>

namespace device {

constexpr size_t kMaxMessageLength = 80;
constexpr uint8_t kMaxMessages = 8;
constexpr const char *kSupportedThemes[] = {
    "GASLIGHT", "BADDIE", "BEST FRIENDS 4EVER", "CASH$FLOW", "BOOBZ", "IDK IT WAS JUST CUTE"};
constexpr uint8_t kSupportedThemeCount = sizeof(kSupportedThemes) / sizeof(kSupportedThemes[0]);
constexpr uint8_t kQuickThemeRotationCapacity = kSupportedThemeCount;
constexpr uint8_t kMinimumBrightness = 10;
constexpr uint8_t kMaximumBrightness = 100;

enum class Orientation : uint8_t { PlugFacingRight, PlugFacingLeft };
enum class DisplayMode : uint8_t { Ticker, Blink };
enum class FontSize : uint8_t { Pt20 = 20, Pt30 = 30, Pt40 = 40, Pt50 = 50, Pt60 = 60 };

struct DeviceConfig {
  String messages[kMaxMessages];
  uint8_t messageCount;
  uint8_t activeMessageIndex;
  String theme;
  String quickThemeRotation[kQuickThemeRotationCapacity];
  uint8_t quickThemeCount;
  uint8_t brightness;
  Orientation orientation;
  DisplayMode displayMode;
  // Legacy fields remain on the wire for compatibility and represent Swipe settings.
  FontSize fontSize;
  uint8_t tickerSpeed;
  FontSize swipeFontSize;
  FontSize flashFontSize;
  uint8_t flashSpeed;
};

DeviceConfig defaultConfig();
bool isValid(const DeviceConfig &config);
bool isValidTheme(const String &theme);
const String &activeMessage(const DeviceConfig &config);

}  // namespace device
