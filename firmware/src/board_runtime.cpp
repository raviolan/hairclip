#include <Arduino.h>

#include "fonts/press_start_2p_30.h"
#include "hardware/board_runtime.h"

namespace {
constexpr uint8_t kDisplayPowerPin = 15;
// Verified physical layout with USB-C facing right: GPIO14 is upper, GPIO0 is lower.
constexpr uint8_t kLowerButtonGpio = 0;
constexpr uint8_t kUpperButtonGpio = 14;
constexpr uint8_t kButtonActiveLevel = LOW;
constexpr uint16_t kDisplayWidth = hardware::TDisplayS3Display::kLandscapeWidth;
constexpr uint16_t kDisplayHeight = hardware::TDisplayS3Display::kLandscapeHeight;
constexpr uint32_t kDebounceMs = 30;
constexpr uint32_t kFrameIntervalMs = 33;
constexpr int32_t kTickerPixelsPerSecond = 42;
constexpr char kEmptyMessage[] = "-";
}  // namespace

namespace hardware {

BoardRuntime::BoardRuntime() : sprite_(&display_) {}

void BoardRuntime::begin() {
  pinMode(kDisplayPowerPin, OUTPUT);
  digitalWrite(kDisplayPowerPin, HIGH);
  pinMode(kLowerButtonGpio, INPUT_PULLUP);
  pinMode(kUpperButtonGpio, INPUT_PULLUP);
  const uint32_t now = millis();
  lowerButton_ = {RawButton::LowerGpio0, kLowerButtonGpio, digitalRead(kLowerButtonGpio) == kButtonActiveLevel,
              digitalRead(kLowerButtonGpio) == kButtonActiveLevel, now, 0};
  upperButton_ = {RawButton::UpperGpio14, kUpperButtonGpio, digitalRead(kUpperButtonGpio) == kButtonActiveLevel,
              digitalRead(kUpperButtonGpio) == kButtonActiveLevel, now, 0};
  displayReady_ = display_.beginLandscape(255);
  if (!displayReady_) { Serial.println("Display initialization failed"); return; }
  Serial.printf("Display initialized: %u x %u\n", display_.width(), display_.height());
  sprite_.setColorDepth(16);
  spriteReady_ = sprite_.createSprite(kDisplayWidth, kDisplayHeight) != nullptr;
  if (!spriteReady_) Serial.println("Ticker sprite allocation failed");
  resetTicker(now);
}

void BoardRuntime::poll() { pollButton(lowerButton_); pollButton(upperButton_); }

input::InputEvent BoardRuntime::consumeEvent() {
  const input::InputEvent event = pendingEvent_;
  pendingEvent_ = input::InputEvent::None;
  return event;
}

uint32_t BoardRuntime::pressCount(input::InputEvent event) const {
  const bool right = config_.orientation == device::Orientation::PlugFacingRight;
  if (event == input::InputEvent::Button1Pressed || event == input::InputEvent::Button1Released)
    return right ? upperButton_.pressCount : lowerButton_.pressCount;
  if (event == input::InputEvent::Button2Pressed || event == input::InputEvent::Button2Released)
    return right ? lowerButton_.pressCount : upperButton_.pressCount;
  return 0;
}

void BoardRuntime::render(const device::DeviceConfig &config) {
  if (!displayReady_) return;
  const bool orientationChanged = config.orientation != config_.orientation;
  const bool layoutChanged = orientationChanged || config.message != config_.message || config.theme != config_.theme;
  config_ = config;
  display_.setBrightness(brightnessToPwm(config_.brightness));
  if (orientationChanged) display_.setRotation(config_.orientation == device::Orientation::PlugFacingRight ? 1 : 3);
  if (layoutChanged) resetTicker(millis());
  drawTickerFrame();
}

void BoardRuntime::tick(uint32_t nowMs) {
  if (!displayReady_ || !spriteReady_ || nowMs - lastFrameMs_ < kFrameIntervalMs) return;
  const uint32_t elapsed = nowMs - lastFrameMs_;
  lastFrameMs_ = nowMs;
  tickerX_ -= max<int32_t>(1, (kTickerPixelsPerSecond * elapsed) / 1000);
  if (tickerX_ + tickerTextWidth_ < 0) tickerX_ = kDisplayWidth;
  drawTickerFrame();
}

void BoardRuntime::pollButton(Button &button) {
  const bool rawPressed = digitalRead(button.pin) == kButtonActiveLevel;
  const uint32_t now = millis();
  if (rawPressed != button.rawPressed) { button.rawPressed = rawPressed; button.changedAtMs = now; }
  if (button.rawPressed == button.stablePressed || now - button.changedAtMs < kDebounceMs) return;
  button.stablePressed = button.rawPressed;
  if (button.stablePressed) ++button.pressCount;
  pendingEvent_ = logicalEvent(button.raw, button.stablePressed);
}

input::InputEvent BoardRuntime::logicalEvent(RawButton raw, bool pressed) const {
  const bool logicalButton1 = config_.orientation == device::Orientation::PlugFacingRight
                                  ? raw == RawButton::UpperGpio14 : raw == RawButton::LowerGpio0;
  if (logicalButton1) return pressed ? input::InputEvent::Button1Pressed : input::InputEvent::Button1Released;
  return pressed ? input::InputEvent::Button2Pressed : input::InputEvent::Button2Released;
}

void BoardRuntime::resetTicker(uint32_t nowMs) {
  const String message = config_.message.isEmpty() ? String(kEmptyMessage) : config_.message;
  if (spriteReady_) { sprite_.setFont(&hairclip::fonts::PressStart2P30); tickerTextWidth_ = sprite_.textWidth(message); }
  else { display_.setFont(&hairclip::fonts::PressStart2P30); tickerTextWidth_ = display_.textWidth(message); }
  tickerX_ = kDisplayWidth;
  lastFrameMs_ = nowMs;
}

void BoardRuntime::drawTickerFrame() {
  if (!spriteReady_) return;
  const String message = config_.message.isEmpty() ? String(kEmptyMessage) : config_.message;
  const uint32_t color = themeColor(config_.theme);
  sprite_.fillScreen(color);
  sprite_.setFont(&hairclip::fonts::PressStart2P30);
  sprite_.setTextColor(TFT_BLACK, color);
  sprite_.setTextDatum(lgfx::top_left);
  sprite_.drawString(message, tickerX_, (kDisplayHeight - sprite_.fontHeight()) / 2);
  sprite_.pushSprite(0, 0);
}

uint32_t BoardRuntime::themeColor(const String &theme) const {
  if (theme == "BADDIE") return 0xB4DD13;
  if (theme == "BEST FRIENDS 4EVER") return 0xBFF4E0;
  if (theme == "CASH$FLOW") return 0xBA66ED;
  if (theme == "BOOBZ") return 0xB00B50;
  if (theme == "IDK IT WAS JUST CUTE") return 0x39D4FC;
  return 0xDECE11;
}

uint8_t BoardRuntime::brightnessToPwm(uint8_t percent) {
  const uint8_t bounded = constrain(percent, device::kMinimumBrightness, device::kMaximumBrightness);
  return static_cast<uint8_t>((static_cast<uint16_t>(bounded) * 255 + 50) / 100);
}

}  // namespace hardware
