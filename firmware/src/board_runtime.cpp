#include <Arduino.h>

#include "hardware/board_runtime.h"

namespace {
// Pinout and panel details: LILYGO T-Display-S3 README/pin_config.h and its
// current LilyGo-display-library LovyanGFX profile (ST7789V, I8080 parallel).
constexpr uint8_t kDisplayPowerPin = 15;
constexpr uint8_t kButton1Pin = 0;
constexpr uint8_t kButton2Pin = 14;
constexpr uint8_t kButtonActiveLevel = LOW;
constexpr uint16_t kDisplayWidth = hardware::TDisplayS3Display::kLandscapeWidth;
constexpr uint16_t kDisplayHeight = hardware::TDisplayS3Display::kLandscapeHeight;
constexpr uint32_t kDebounceMs = 30;
}  // namespace

namespace hardware {

void BoardRuntime::begin() {
  // GPIO15 enables the peripheral rail; this is required for LiPo operation.
  pinMode(kDisplayPowerPin, OUTPUT);
  digitalWrite(kDisplayPowerPin, HIGH);

  pinMode(kButton1Pin, INPUT_PULLUP);
  pinMode(kButton2Pin, INPUT_PULLUP);
  const uint32_t now = millis();
  button1_ = {kButton1Pin, digitalRead(kButton1Pin) == kButtonActiveLevel,
              digitalRead(kButton1Pin) == kButtonActiveLevel, now, 0};
  button2_ = {kButton2Pin, digitalRead(kButton2Pin) == kButtonActiveLevel,
              digitalRead(kButton2Pin) == kButtonActiveLevel, now, 0};

  displayReady_ = display_.beginLandscape(255);
  if (displayReady_ && display_.width() == kDisplayWidth &&
      display_.height() == kDisplayHeight) {
    Serial.printf("Display initialized: %u x %u\n", kDisplayWidth, kDisplayHeight);
  } else if (displayReady_) {
    Serial.printf("Display initialized with unexpected dimensions: %u x %u\n",
                  display_.width(), display_.height());
  } else {
    Serial.println("Display initialization failed");
  }
}

void BoardRuntime::poll() {
  pollButton(button1_, input::InputEvent::Button1Pressed,
             input::InputEvent::Button1Released);
  pollButton(button2_, input::InputEvent::Button2Pressed,
             input::InputEvent::Button2Released);
}

input::InputEvent BoardRuntime::consumeEvent() {
  const input::InputEvent event = pendingEvent_;
  pendingEvent_ = input::InputEvent::None;
  return event;
}

uint32_t BoardRuntime::pressCount(input::InputEvent buttonEvent) const {
  switch (buttonEvent) {
    case input::InputEvent::Button1Pressed:
    case input::InputEvent::Button1Released:
      return button1_.pressCount;
    case input::InputEvent::Button2Pressed:
    case input::InputEvent::Button2Released:
      return button2_.pressCount;
    default:
      return 0;
  }
}

void BoardRuntime::render(const device::DeviceConfig &config) {
  if (!displayReady_) {
    return;
  }

  display_.setBrightness(brightnessToPwm(config.brightness));
  display_.fillScreen(TFT_BLACK);
  display_.drawRect(0, 0, kDisplayWidth, kDisplayHeight, TFT_CYAN);
  display_.setTextColor(TFT_WHITE, TFT_BLACK);
  display_.setFont(&fonts::Font4);
  display_.drawString("HAIRCLIP", 12, 12);
  display_.setFont(&fonts::Font2);
  display_.setTextColor(TFT_CYAN, TFT_BLACK);
  display_.drawString("320 x 170", 12, 49);
  display_.setTextColor(TFT_GREEN, TFT_BLACK);
  display_.drawString("Hardware OK", 12, 72);
  display_.setTextColor(TFT_WHITE, TFT_BLACK);
  display_.drawString("Button 1: " + String(button1_.stablePressed ? "PRESSED" : "released") +
                          "  #" + String(button1_.pressCount),
                      12, 99);
  display_.drawString("Button 2: " + String(button2_.stablePressed ? "PRESSED" : "released") +
                          "  #" + String(button2_.pressCount),
                      12, 121);
  display_.setTextColor(TFT_YELLOW, TFT_BLACK);
  display_.drawString("Brightness: " + String(config.brightness) + "%", 12, 145);
}

void BoardRuntime::pollButton(Button &button, input::InputEvent pressedEvent,
                              input::InputEvent releasedEvent) {
  const bool rawPressed = digitalRead(button.pin) == kButtonActiveLevel;
  const uint32_t now = millis();
  if (rawPressed != button.rawPressed) {
    button.rawPressed = rawPressed;
    button.changedAtMs = now;
  }

  if (button.rawPressed == button.stablePressed || now - button.changedAtMs < kDebounceMs) {
    return;
  }

  button.stablePressed = button.rawPressed;
  if (button.stablePressed) {
    ++button.pressCount;
    pendingEvent_ = pressedEvent;
  } else {
    pendingEvent_ = releasedEvent;
  }
}

uint8_t BoardRuntime::brightnessToPwm(uint8_t percent) {
  const uint8_t bounded = constrain(percent, device::kMinimumBrightness,
                                    device::kMaximumBrightness);
  return static_cast<uint8_t>((static_cast<uint16_t>(bounded) * 255 + 50) / 100);
}

}  // namespace hardware
