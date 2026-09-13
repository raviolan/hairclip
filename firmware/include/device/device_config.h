#pragma once

#include <Arduino.h>
#include "generated/visual_theme_assets.h"

namespace device {

using visual_themes::kVisualThemeIds;

constexpr uint8_t kVisualThemeCount = visual_themes::kAssetCount;

constexpr size_t kMaxMessageLength = 80;
constexpr uint8_t kMaxMessages = 8;
constexpr const char *kSupportedThemes[] = {
    "GASLIGHT", "BADDIE", "BEST FRIENDS 4EVER", "CASH$FLOW", "BOOBZ", "IDK IT WAS JUST CUTE", "PRINCESS TOADSTOOL", "PEACH"};
constexpr uint8_t kSupportedThemeCount = sizeof(kSupportedThemes) / sizeof(kSupportedThemes[0]);
constexpr uint8_t kQuickThemeRotationCapacity = kSupportedThemeCount;
constexpr uint8_t kMinimumBrightness = 10;
constexpr uint8_t kMaximumBrightness = 100;

enum class Orientation : uint8_t { PlugFacingRight, PlugFacingLeft };
enum class DisplayMode : uint8_t { Ticker, Blink };
enum class ContentMode : uint8_t { Text, VisualTheme };
enum class FlashType : uint8_t { Text, Color };
enum class TextFlashMode : uint8_t { FullFrontal, Brainwash };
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
  FlashType flashType;
  TextFlashMode textFlashMode;
  String flashColorA;
  String flashColorB;
  ContentMode contentMode;
  String activeVisualTheme;
  String visualThemeRotation[kVisualThemeCount];
  uint8_t visualThemeCount;
};

DeviceConfig defaultConfig();
bool isValid(const DeviceConfig &config);
bool isValidTheme(const String &theme);
bool isValidVisualTheme(const String &theme);
const String &activeMessage(const DeviceConfig &config);

}  // namespace device
