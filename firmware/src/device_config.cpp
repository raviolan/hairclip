#include "device/device_config.h"

namespace device {

DeviceConfig defaultConfig() {
  DeviceConfig config{};
  config.messages[0] = "Hello from Hairclip";
  config.messageCount = 1;
  config.activeMessageIndex = 0;
  config.theme = "GASLIGHT";
  config.quickThemeRotation[0] = "GASLIGHT";
  config.quickThemeRotation[1] = "BADDIE";
  config.quickThemeRotation[2] = "BEST FRIENDS 4EVER";
  config.quickThemeCount = 3;
  config.brightness = 80;
  config.orientation = Orientation::PlugFacingRight;
  config.displayMode = DisplayMode::Ticker;
  config.fontSize = FontSize::Pt30;
  config.tickerSpeed = 50;
  config.swipeFontSize = FontSize::Pt30;
  config.flashFontSize = FontSize::Pt30;
  config.flashSpeed = 50;
  config.flashType = FlashType::Text;
  config.textFlashMode = TextFlashMode::FullFrontal;
  config.flashColorA = "BOOBZ";
  config.flashColorB = "BEST FRIENDS 4EVER";
  config.contentMode = ContentMode::Text;
  config.activeVisualTheme = visual_themes::kVisualThemeIds[0];
  config.visualThemeRotation[0] = visual_themes::kVisualThemeIds[0];
  config.visualThemeCount = 1;
  return config;
}

bool isValid(const DeviceConfig &config) {
  if (config.messageCount == 0 || config.messageCount > kMaxMessages ||
      config.activeMessageIndex >= config.messageCount || config.quickThemeCount == 0 ||
      config.quickThemeCount > kQuickThemeRotationCapacity || !isValidTheme(config.theme) ||
      config.tickerSpeed > 200 ||
      config.flashSpeed > 100 ||
      (config.displayMode != DisplayMode::Ticker && config.displayMode != DisplayMode::Blink) ||
      (config.flashType != FlashType::Text && config.flashType != FlashType::Color) ||
      (config.textFlashMode != TextFlashMode::FullFrontal && config.textFlashMode != TextFlashMode::Brainwash) ||
      !isValidTheme(config.flashColorA) || !isValidTheme(config.flashColorB) ||
      config.flashColorA == config.flashColorB ||
      (config.contentMode != ContentMode::Text && config.contentMode != ContentMode::VisualTheme) ||
      config.visualThemeCount == 0 || config.visualThemeCount > kVisualThemeCount ||
      !isValidVisualTheme(config.activeVisualTheme) ||
      (config.fontSize != FontSize::Pt20 && config.fontSize != FontSize::Pt30 && config.fontSize != FontSize::Pt40 && config.fontSize != FontSize::Pt50 && config.fontSize != FontSize::Pt60) ||
      (config.swipeFontSize != FontSize::Pt20 && config.swipeFontSize != FontSize::Pt30 && config.swipeFontSize != FontSize::Pt40 && config.swipeFontSize != FontSize::Pt50 && config.swipeFontSize != FontSize::Pt60) ||
      (config.flashFontSize != FontSize::Pt20 && config.flashFontSize != FontSize::Pt30 && config.flashFontSize != FontSize::Pt40 && config.flashFontSize != FontSize::Pt50 && config.flashFontSize != FontSize::Pt60)) return false;
  for (uint8_t i = 0; i < config.messageCount; ++i) if (config.messages[i].length() > kMaxMessageLength) return false;
  bool activeThemeSelected = false;
  for (uint8_t i = 0; i < config.quickThemeCount; ++i) {
    if (!isValidTheme(config.quickThemeRotation[i])) return false;
    if (config.quickThemeRotation[i] == config.theme) activeThemeSelected = true;
    for (uint8_t j = 0; j < i; ++j) if (config.quickThemeRotation[i] == config.quickThemeRotation[j]) return false;
  }
  if (!activeThemeSelected) return false;
  bool activeVisualThemeSelected = false;
  for (uint8_t i = 0; i < config.visualThemeCount; ++i) {
    if (!isValidVisualTheme(config.visualThemeRotation[i])) return false;
    if (config.visualThemeRotation[i] == config.activeVisualTheme) activeVisualThemeSelected = true;
    for (uint8_t j = 0; j < i; ++j) if (config.visualThemeRotation[i] == config.visualThemeRotation[j]) return false;
  }
  if (!activeVisualThemeSelected) return false;
  return
         config.brightness >= kMinimumBrightness && config.brightness <= kMaximumBrightness &&
         (config.orientation == Orientation::PlugFacingRight ||
          config.orientation == Orientation::PlugFacingLeft);
}

const String &activeMessage(const DeviceConfig &config) { return config.messages[config.activeMessageIndex]; }

bool isValidTheme(const String &theme) {
  for (const char *supported : kSupportedThemes) if (theme == supported) return true;
  return false;
}

bool isValidVisualTheme(const String &theme) {
  for (uint8_t i = 0; i < kVisualThemeCount; ++i) if (theme == visual_themes::kVisualThemeIds[i]) return true;
  return false;
}

}  // namespace device
