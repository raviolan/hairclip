#include <Arduino.h>
#include <esp_adc_cal.h>
#include <esp_sleep.h>
#include <Preferences.h>

#include "device/firmware_version.h"
#include "fonts/press_start_2p_30.h"
#include "fonts/press_start_2p_20.h"
#include "fonts/press_start_2p_40.h"
#include "fonts/press_start_2p_50.h"
#include "fonts/press_start_2p_60.h"
#include "hardware/board_runtime.h"

namespace {
constexpr uint8_t kDisplayPowerPin = 15;
constexpr uint8_t kBatteryAdcPin = 4;
// Verified physical layout with USB-C facing right: GPIO14 is upper, GPIO0 is lower.
constexpr uint8_t kLowerButtonGpio = 0;
constexpr uint8_t kUpperButtonGpio = 14;
constexpr uint8_t kButtonActiveLevel = LOW;
constexpr uint16_t kDisplayWidth = hardware::TDisplayS3Display::kLandscapeWidth;
constexpr uint16_t kDisplayHeight = hardware::TDisplayS3Display::kLandscapeHeight;
constexpr uint32_t kDebounceMs = 30;
constexpr uint32_t kButtonLongPressMs = 800;
// Two debounced physical presses must begin this close together to be a chord.
constexpr uint32_t kButtonChordWindowMs = 250;
constexpr uint32_t kBatteryStatusOverlayMs = 2000;
constexpr uint8_t kBatterySamples = 4;
constexpr uint16_t kBatteryPresentMaximumMv = 4300;
constexpr uint16_t kBatteryEmptyMv = 3300;
constexpr uint16_t kBatteryFullMv = 4200;
constexpr char kBatteryPreferencesNamespace[] = "hairclip";
constexpr char kLastBatteryPercentageKey[] = "batteryPct";
constexpr uint32_t kFrameIntervalMs = 33;
// Physical LCD calibration. The companion mirrors this integer mapping so a
// logical 320px trajectory has the same elapsed-time displacement everywhere.
constexpr uint16_t kPhysicalSwipeMinPixelsPerSecond = 36;
constexpr uint16_t kPhysicalSwipeMidPixelsPerSecond = 198;
constexpr uint16_t kPhysicalSwipeMaxPixelsPerSecond = 360;
constexpr uint16_t kSwipeSpeedMaximum = 200;
constexpr uint32_t kBlinkIntervalMs = 600;
constexpr char kEmptyMessage[] = "-";

bool buttonsAreReleased() {
  return digitalRead(kLowerButtonGpio) != kButtonActiveLevel &&
         digitalRead(kUpperButtonGpio) != kButtonActiveLevel;
}

struct WakeButton {
  uint8_t pin;
  bool rawPressed;
  bool stablePressed;
  uint32_t changedAtMs;
};

void updateWakeButton(WakeButton &button, uint32_t now) {
  const bool rawPressed = digitalRead(button.pin) == kButtonActiveLevel;
  if (rawPressed != button.rawPressed) {
    button.rawPressed = rawPressed;
    button.changedAtMs = now;
  }
  if (button.rawPressed != button.stablePressed && now - button.changedAtMs >= kDebounceMs)
    button.stablePressed = button.rawPressed;
}

void waitForReleasedButtons() {
  Serial.println("Sleep: waiting for both buttons to be released");
  uint32_t releasedSinceMs = 0;
  while (true) {
    const uint32_t now = millis();
    if (!buttonsAreReleased()) {
      releasedSinceMs = 0;
    } else if (!releasedSinceMs) {
      releasedSinceMs = now;
    } else if (now - releasedSinceMs >= kDebounceMs) {
      Serial.println("Sleep: both buttons released and debounced");
      return;
    }
    delay(5);
  }
}

bool loadLastBatteryPercentage(uint8_t &percentage) {
  Preferences preferences;
  if (!preferences.begin(kBatteryPreferencesNamespace, true)) return false;
  const bool hasValue = preferences.isKey(kLastBatteryPercentageKey);
  const uint8_t storedValue = hasValue ? preferences.getUChar(kLastBatteryPercentageKey, 255) : 255;
  preferences.end();
  if (!hasValue || storedValue > 100) return false;
  percentage = storedValue;
  return true;
}

bool storeLastBatteryPercentage(uint8_t percentage) {
  Preferences preferences;
  if (!preferences.begin(kBatteryPreferencesNamespace, false)) return false;
  const bool stored = preferences.putUChar(kLastBatteryPercentageKey, percentage) == sizeof(uint8_t);
  preferences.end();
  return stored;
}

#if defined(HAIRCLIP_TEXT_DIAGNOSTICS)
void logTextBytes(const char *label, const String &text) {
  Serial.printf("TEXT DIAG %s bytes:", label);
  for (size_t index = 0; index < text.length(); ++index)
    Serial.printf(" %02X", static_cast<uint8_t>(text[index]));
  Serial.println();
}

void logApostropheGlyph(const lgfx::GFXfont *font) {
  constexpr uint16_t codepoint = 0x27;
  const uint16_t first = pgm_read_word(&font->first);
  const uint16_t last = pgm_read_word(&font->last);
  if (codepoint < first || codepoint > last) {
    Serial.printf("TEXT DIAG U+0027 outside range U+%04X..U+%04X\n", first, last);
    return;
  }
  const uint16_t index = codepoint - first;
  const lgfx::GFXglyph *glyphs = reinterpret_cast<const lgfx::GFXglyph *>(pgm_read_ptr(&font->glyph));
  const lgfx::GFXglyph *glyph = &glyphs[index];
  const uint32_t offset = pgm_read_dword(&glyph->bitmapOffset);
  const uint8_t width = pgm_read_byte(&glyph->width);
  const uint8_t height = pgm_read_byte(&glyph->height);
  const uint8_t advance = pgm_read_byte(&glyph->xAdvance);
  const int8_t xOffset = static_cast<int8_t>(pgm_read_byte(&glyph->xOffset));
  const int8_t yOffset = static_cast<int8_t>(pgm_read_byte(&glyph->yOffset));
  const uint8_t *bitmap = reinterpret_cast<const uint8_t *>(pgm_read_ptr(&font->bitmap)) + offset;
  const size_t byteCount = (static_cast<size_t>(width) * height + 7) / 8;
  size_t setBits = 0;
  for (size_t byteIndex = 0; byteIndex < byteCount; ++byteIndex) {
    uint8_t value = pgm_read_byte(bitmap + byteIndex);
    while (value) { setBits += value & 1; value >>= 1; }
  }
  Serial.printf("TEXT DIAG U+0027 index=%u offset=%lu size=%ux%u xy=%d,%d advance=%u setBits=%u\n",
                index, static_cast<unsigned long>(offset), width, height, xOffset, yOffset,
                advance, static_cast<unsigned>(setBits));
}
#endif
}  // namespace

namespace hardware {

BoardRuntime::BoardRuntime() : sprite_(&display_), tickerBand_(&display_) {}

void BoardRuntime::begin() {
  pinMode(kLowerButtonGpio, INPUT_PULLUP);
  pinMode(kUpperButtonGpio, INPUT_PULLUP);
  hasLastBatteryPercentage_ = loadLastBatteryPercentage(lastBatteryPercentage_);
  const bool wokeFromButton = esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_EXT1;
  // ESP32-S3 EXT1 can only use ANY_LOW, so validate the second button before
  // starting display/BLE work. A lone button wake waits for release and sleeps.
  if (wokeFromButton && !validateWakeChord()) {
    Serial.println("Returning to deep sleep after wake rejection");
    enterLowPowerSleep();
  }
  pinMode(kDisplayPowerPin, OUTPUT);
  digitalWrite(kDisplayPowerPin, HIGH);
  const uint32_t now = millis();
  lowerButton_ = {RawButton::LowerGpio0, kLowerButtonGpio, digitalRead(kLowerButtonGpio) == kButtonActiveLevel,
              digitalRead(kLowerButtonGpio) == kButtonActiveLevel, now, now, 0, false, false, false, false, input::InputEvent::None};
  upperButton_ = {RawButton::UpperGpio14, kUpperButtonGpio, digitalRead(kUpperButtonGpio) == kButtonActiveLevel,
              digitalRead(kUpperButtonGpio) == kButtonActiveLevel, now, now, 0, false, false, false, false, input::InputEvent::None};
  // Make the first regular loop poll immediately after initialization.
  lastButtonPollAtMs_ = now - kInputPollingIntervalMs;
  // A valid wake is a fresh boot with the chord still held. Do not make that
  // hold eligible to immediately send the device back to sleep.
  requireReleaseAfterWake_ = wokeFromButton;
  if (requireReleaseAfterWake_) chordState_ = ChordState::ReleaseReset;
  displayReady_ = display_.beginLandscape(255);
  if (!displayReady_) { Serial.println("Display initialization failed"); return; }
  Serial.printf("Display initialized: %u x %u\n", display_.width(), display_.height());
  sprite_.setColorDepth(16);
  spriteReady_ = sprite_.createSprite(kDisplayWidth, kDisplayHeight) != nullptr;
  if (!spriteReady_) Serial.println("Ticker sprite allocation failed");
#if defined(HAIRCLIP_TEXT_DIAGNOSTICS)
  if (spriteReady_) {
    const String firstTest = "DON'T";
    const String secondTest = "'TEST'";
    logTextBytes("hardcoded-1", firstTest);
    logTextBytes("hardcoded-2", secondTest);
    logApostropheGlyph(&hairclip::fonts::PressStart2P30);
    sprite_.fillScreen(TFT_WHITE);
    sprite_.setFont(&hairclip::fonts::PressStart2P30);
    sprite_.setTextColor(TFT_BLACK, TFT_WHITE);
    sprite_.setTextDatum(lgfx::top_left);
    Serial.printf("TEXT DIAG hardcoded widths=%d,%d drawn=%u,%u\n",
                  sprite_.textWidth(firstTest), sprite_.textWidth(secondTest),
                  static_cast<unsigned>(sprite_.drawString(firstTest, 10, 35)),
                  static_cast<unsigned>(sprite_.drawString(secondTest, 10, 95)));
    sprite_.pushSprite(0, 0);
    delay(5000);
  }
#endif
  resetTicker(now);
}

void BoardRuntime::poll() {
  const uint32_t now = millis();
  if (now - lastButtonPollAtMs_ < kInputPollingIntervalMs) return;
  lastButtonPollAtMs_ = now;
  updateButton(lowerButton_, now);
  updateButton(upperButton_, now);
  updateChord(now);
  emitSingleButtonEvents(lowerButton_, now);
  emitSingleButtonEvents(upperButton_, now);
}

input::InputEvent BoardRuntime::consumeEvent() {
  if (eventQueueHead_ == eventQueueTail_) return input::InputEvent::None;
  const input::InputEvent event = eventQueue_[eventQueueTail_];
  eventQueueTail_ = static_cast<uint8_t>((eventQueueTail_ + 1) % kEventQueueSize);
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
  const bool wasVisualTheme = config_.contentMode == device::ContentMode::VisualTheme;
  const bool willBeVisualTheme = config.contentMode == device::ContentMode::VisualTheme;
  const bool orientationChanged = config.orientation != config_.orientation;
  const device::FontSize nextFont = config.displayMode == device::DisplayMode::Ticker ? config.swipeFontSize : config.flashFontSize;
  const device::FontSize previousFont = config_.displayMode == device::DisplayMode::Ticker ? config_.swipeFontSize : config_.flashFontSize;
  const bool tickerLifecycleChanged = orientationChanged || device::activeMessage(config) != device::activeMessage(config_) ||
      nextFont != previousFont || config.displayMode != config_.displayMode ||
      config.contentMode != config_.contentMode;
  const bool tickerThemeChanged = config.theme != config_.theme;
  const bool blinkContentChanged = config.displayMode == device::DisplayMode::Blink && (tickerThemeChanged ||
      config.flashSpeed != config_.flashSpeed ||
          config.flashType != config_.flashType || config.flashColorA != config_.flashColorA ||
          config.flashColorB != config_.flashColorB ||
          (config.flashType == device::FlashType::Text && config.textFlashMode != config_.textFlashMode));
  const bool visualThemeChanged = config.activeVisualTheme != config_.activeVisualTheme;
  config_ = config;
  display_.setBrightness(brightnessToPwm(config_.brightness));
  if (orientationChanged) display_.setRotation(config_.orientation == device::Orientation::PlugFacingRight ? 1 : 3);
  if (wasVisualTheme && !willBeVisualTheme) closeVisualTheme();
  if (willBeVisualTheme || config.displayMode == device::DisplayMode::Blink) releaseTickerBand();
  if (willBeVisualTheme) {
    if (!wasVisualTheme || visualThemeChanged) resetVisualTheme(millis());
    else drawVisualThemeFrame();
  } else {
    if (tickerLifecycleChanged || blinkContentChanged) {
      resetTicker(millis());
    } else if (config_.displayMode == device::DisplayMode::Ticker && tickerThemeChanged) {
      // Colour is a repaint concern, not ticker lifecycle. Repaint the whole
      // panel at the current Q16 position so no prior theme colour survives
      // outside the band, then resume band-only transfers next frame.
      tickerColor_ = themeColor(config_.theme);
      tickerNeedsFullRedraw_ = true;
    }
    drawTickerFrame();
  }
  if (batteryStatusVisible_) drawBatteryStatusOverlay();
}

void BoardRuntime::tick(uint32_t nowMs) {
  if (!displayReady_ || !spriteReady_) return;
  if (batteryStatusVisible_) {
    if (nowMs < batteryStatusUntilMs_) return;
    batteryStatusVisible_ = false;
    // Restore the current content without touching its configuration. A static
    // GIF needs an explicit redraw because its normal tick intentionally stops.
    if (config_.contentMode == device::ContentMode::VisualTheme) resetVisualTheme(nowMs);
    else drawTickerFrame();
    return;
  }
  if (config_.contentMode == device::ContentMode::VisualTheme) {
    if (visualDecoder_.isStatic() && visualDecoder_.hasPresentedFrame()) return;
    if (nowMs - visualFrameChangedAtMs_ < visualFrameDelayMs_) return;
    visualFrameChangedAtMs_ = nowMs;
    drawVisualThemeFrame();
    return;
  }
  if (nowMs - lastFrameMs_ < kFrameIntervalMs) return;
  const uint32_t elapsed = nowMs - lastFrameMs_;
  lastFrameMs_ = nowMs;
  if (config_.displayMode == device::DisplayMode::Blink) {
    if (nowMs - blinkChangedAtMs_ >= blinkIntervalMs()) {
      const bool wasVisible = blinkVisible_;
      blinkVisible_ = !blinkVisible_;
      if (!wasVisible && blinkVisible_ && config_.textFlashMode == device::TextFlashMode::Brainwash) advanceBrainwashToken();
      blinkChangedAtMs_ = nowMs;
      drawTickerFrame();
    }
    return;
  }
  tickerXQ16_ -= (static_cast<int64_t>(tickerPixelsPerSecond()) * elapsed << 16) / 1000;
  tickerX_ = static_cast<int32_t>(tickerXQ16_ >> 16);
  if (tickerX_ + tickerTextWidth_ < 0) { tickerXQ16_ = static_cast<int64_t>(kDisplayWidth) << 16; tickerX_ = kDisplayWidth; }
  drawTickerFrame();
}

uint32_t BoardRuntime::nextWorkDelayMs(uint32_t now) const {
  uint32_t delayMs = UINT32_MAX;
  const auto until = [now](uint32_t deadline) {
    const uint32_t remaining = deadline - now;
    return static_cast<int32_t>(remaining) > 0 ? remaining : 0U;
  };
  // This remains the upper bound on ordinary GPIO polling even when every
  // other subsystem is idle.
  delayMs = min(delayMs, until(lastButtonPollAtMs_ + kInputPollingIntervalMs));
  const auto buttonDelay = [&](const Button &button) {
    if (button.rawPressed != button.stablePressed)
      delayMs = min(delayMs, until(button.changedAtMs + kDebounceMs));
    if (button.stablePressed && !button.longPressSent && !button.suppressed)
      delayMs = min(delayMs, until(button.pressedAtMs + kButtonLongPressMs));
  };
  buttonDelay(lowerButton_);
  buttonDelay(upperButton_);
  if (chordState_ == ChordState::CandidateSimultaneousShortPress)
    delayMs = min(delayMs, until(chordFirstPressedAtMs_ + kButtonChordWindowMs));
  if (chordState_ == ChordState::BothButtonHold)
    delayMs = min(delayMs, until(chordFirstPressedAtMs_ + kButtonLongPressMs));
  if (batteryStatusVisible_) return min(delayMs, until(batteryStatusUntilMs_));
  if (config_.contentMode == device::ContentMode::VisualTheme) {
    if (!visualDecoder_.isStatic() || !visualDecoder_.hasPresentedFrame())
      delayMs = min(delayMs, until(visualFrameChangedAtMs_ + visualFrameDelayMs_));
    return delayMs;
  }
  if (config_.displayMode == device::DisplayMode::Blink)
    return min(delayMs, until(blinkChangedAtMs_ + blinkIntervalMs()));
  return min(delayMs, until(lastFrameMs_ + kFrameIntervalMs));
}

void BoardRuntime::updateButton(Button &button, uint32_t now) {
  button.justPressed = false;
  button.justReleased = false;
  const bool rawPressed = digitalRead(button.pin) == kButtonActiveLevel;
  if (rawPressed != button.rawPressed) { button.rawPressed = rawPressed; button.changedAtMs = now; }
  if (button.rawPressed == button.stablePressed) return;
  if (now - button.changedAtMs < kDebounceMs) return;
  button.stablePressed = button.rawPressed;
  if (button.stablePressed) {
    ++button.pressCount;
    button.pressedAtMs = now;
    button.longPressSent = false;
    button.suppressed = false;
    button.pressedEvent = logicalEvent(button.raw, true);
    button.justPressed = true;
    return;
  }
  button.justReleased = true;
}

void BoardRuntime::updateChord(uint32_t now) {
  if (requireReleaseAfterWake_) {
    if (buttonsReleased()) { requireReleaseAfterWake_ = false; chordState_ = ChordState::Idle; }
    return;
  }

  const bool bothPressed = lowerButton_.stablePressed && upperButton_.stablePressed;
  if (chordState_ == ChordState::ReleaseReset) {
    if (buttonsReleased()) chordState_ = ChordState::Idle;
    return;
  }
  if (chordState_ == ChordState::Idle && (lowerButton_.justPressed || upperButton_.justPressed)) {
    chordFirstPressedAtMs_ = lowerButton_.justPressed ? lowerButton_.pressedAtMs : upperButton_.pressedAtMs;
    chordState_ = ChordState::CandidateSimultaneousShortPress;
  }
  if (chordState_ == ChordState::CandidateSimultaneousShortPress) {
    if (bothPressed) {
      const uint32_t first = min(lowerButton_.pressedAtMs, upperButton_.pressedAtMs);
      const uint32_t last = max(lowerButton_.pressedAtMs, upperButton_.pressedAtMs);
      if (last - first <= kButtonChordWindowMs) {
        chordFirstPressedAtMs_ = first;
        lowerButton_.suppressed = true;
        upperButton_.suppressed = true;
        chordState_ = ChordState::BothButtonHold;
      } else {
        chordState_ = ChordState::Idle;
      }
    } else if (now - chordFirstPressedAtMs_ > kButtonChordWindowMs || buttonsReleased()) {
      chordState_ = ChordState::Idle;
    }
  }
  if (chordState_ == ChordState::BothButtonHold) {
    if (bothPressed && now - chordFirstPressedAtMs_ >= kButtonLongPressMs) {
      queueEvent(input::InputEvent::BothButtonsLongPressed);
      chordState_ = ChordState::LongChordHandled;
    } else if (!bothPressed) {
      chordState_ = ChordState::ShortChordHandled;
    }
  }
  if (chordState_ == ChordState::ShortChordHandled && buttonsReleased()) {
    queueEvent(input::InputEvent::BothButtonsShortPressed);
    chordState_ = ChordState::ReleaseReset;
  }
  if (chordState_ == ChordState::LongChordHandled && buttonsReleased()) chordState_ = ChordState::ReleaseReset;
}

void BoardRuntime::emitSingleButtonEvents(Button &button, uint32_t now) {
  if (button.justPressed && !button.suppressed) queueEvent(button.pressedEvent);
  if (button.stablePressed && !button.suppressed && !button.longPressSent &&
      button.pressedEvent != input::InputEvent::None && now - button.pressedAtMs >= kButtonLongPressMs) {
    button.longPressSent = true;
    queueEvent(button.pressedEvent == input::InputEvent::Button1Pressed
                   ? input::InputEvent::Button1LongPressed
                   : input::InputEvent::Button2LongPressed);
  }
  if (button.justReleased) {
    if (!button.suppressed) {
      queueEvent(button.pressedEvent == input::InputEvent::Button1Pressed
                     ? input::InputEvent::Button1Released
                     : button.pressedEvent == input::InputEvent::Button2Pressed
                           ? input::InputEvent::Button2Released : input::InputEvent::None);
    }
    button.pressedEvent = input::InputEvent::None;
  }
}

void BoardRuntime::queueEvent(input::InputEvent event) {
  if (event == input::InputEvent::None) return;
  const uint8_t next = static_cast<uint8_t>((eventQueueHead_ + 1) % kEventQueueSize);
  if (next == eventQueueTail_) { Serial.println("Input event queue full"); return; }
  eventQueue_[eventQueueHead_] = event;
  eventQueueHead_ = next;
}

bool BoardRuntime::buttonsReleased() const { return !lowerButton_.stablePressed && !upperButton_.stablePressed; }

bool BoardRuntime::validateWakeChord() {
  Serial.println("EXT1 wake detected; validating two-button hold");
  const uint32_t wakeStartedAtMs = millis();
  WakeButton lower = {kLowerButtonGpio, false, false, wakeStartedAtMs};
  WakeButton upper = {kUpperButtonGpio, false, false, wakeStartedAtMs};
  bool firstButtonSeen = false;
  bool lowerWasFirst = false;
  bool upperWasFirst = false;
  uint32_t firstPressedAtMs = 0;
  bool chordRecognized = false;

  while (true) {
    const uint32_t now = millis();
    updateWakeButton(lower, now);
    updateWakeButton(upper, now);
    const bool eitherPressed = lower.stablePressed || upper.stablePressed;
    const bool bothPressed = lower.stablePressed && upper.stablePressed;

    if (!firstButtonSeen) {
      if (eitherPressed) {
        firstButtonSeen = true;
        lowerWasFirst = lower.stablePressed;
        upperWasFirst = upper.stablePressed;
        firstPressedAtMs = now;
      } else if (now - wakeStartedAtMs > kButtonChordWindowMs) {
        Serial.println("Wake gesture rejected: no held button chord");
        return false;
      }
    } else if (!chordRecognized) {
      if ((lowerWasFirst && !lower.stablePressed) || (upperWasFirst && !upper.stablePressed)) {
        Serial.println("Wake gesture rejected: first button released before chord");
        return false;
      }
      if (!eitherPressed || now - firstPressedAtMs > kButtonChordWindowMs) {
        Serial.println("Wake gesture rejected: second button missed chord window");
        return false;
      }
      if (bothPressed) chordRecognized = true;
    } else {
      if (!bothPressed) {
        Serial.println("Wake gesture rejected: chord released before long hold");
        return false;
      }
      if (now - firstPressedAtMs >= kButtonLongPressMs) {
        Serial.println("Wake gesture accepted");
        return true;
      }
    }
    delay(5);
  }
}

void BoardRuntime::showBatteryStatus() {
  batteryMillivolts_ = readBatteryMillivolts();
  batteryUsbConnected_ = batteryMillivolts_ > kBatteryPresentMaximumMv;
  if (!batteryUsbConnected_) {
    batteryPercentage_ = static_cast<uint8_t>(constrain((static_cast<int32_t>(batteryMillivolts_) - kBatteryEmptyMv) * 100 /
                                                            (kBatteryFullMv - kBatteryEmptyMv), 0, 100));
    if ((!hasLastBatteryPercentage_ || batteryPercentage_ != lastBatteryPercentage_) &&
        storeLastBatteryPercentage(batteryPercentage_)) {
      lastBatteryPercentage_ = batteryPercentage_;
      hasLastBatteryPercentage_ = true;
    }
  }
  batteryStatusVisible_ = true;
  batteryStatusUntilMs_ = millis() + kBatteryStatusOverlayMs;
  drawBatteryStatusOverlay();
  if (batteryUsbConnected_) {
    if (hasLastBatteryPercentage_)
      Serial.printf("Battery status: USB connected; last stored percentage=%u%%\n", lastBatteryPercentage_);
    else
      Serial.println("Battery status: USB connected; no stored battery percentage");
  } else {
    Serial.printf("Battery status: %umV (%u%%)\n", batteryMillivolts_, batteryPercentage_);
  }
}

uint16_t BoardRuntime::readBatteryMillivolts() {
  // GPIO4 is the board's documented divided battery ADC. It is sampled only
  // for the explicit status action, never from the render/tick loop.
  analogSetPinAttenuation(kBatteryAdcPin, ADC_11db);
  uint32_t rawTotal = 0;
  for (uint8_t sample = 0; sample < kBatterySamples; ++sample) rawTotal += analogRead(kBatteryAdcPin);
  esp_adc_cal_characteristics_t characteristics;
  esp_adc_cal_characterize(ADC_UNIT_1, ADC_ATTEN_DB_11, ADC_WIDTH_BIT_12, 1100, &characteristics);
  const uint32_t averageRaw = rawTotal / kBatterySamples;
  return static_cast<uint16_t>(esp_adc_cal_raw_to_voltage(averageRaw, &characteristics) * 2);
}

void BoardRuntime::drawBatteryStatusOverlay() {
  if (!displayReady_) return;
  const String versionText = String("v") + HAIRCLIP_FIRMWARE_VERSION;
  if (spriteReady_) {
    sprite_.fillScreen(TFT_BLACK);
    sprite_.setFont(&hairclip::fonts::PressStart2P20);
    sprite_.setTextColor(TFT_WHITE, TFT_BLACK);
    sprite_.setTextDatum(lgfx::middle_center);
    sprite_.drawString("BATTERY", kDisplayWidth / 2, batteryUsbConnected_ ? 22 : 30);
    if (batteryUsbConnected_) {
      sprite_.drawString("CHARGING", kDisplayWidth / 2, 58);
      if (hasLastBatteryPercentage_)
        sprite_.drawString(String("LAST SEEN ") + lastBatteryPercentage_ + "%", kDisplayWidth / 2, 103);
    } else {
      sprite_.drawString(String(batteryMillivolts_) + "mV", kDisplayWidth / 2, 74);
      sprite_.drawString(String(batteryPercentage_) + "%", kDisplayWidth / 2, 116);
    }
    sprite_.drawString(versionText, kDisplayWidth / 2, 153);
    sprite_.pushSprite(0, 0);
    return;
  }
  display_.fillScreen(TFT_BLACK);
  display_.setFont(&hairclip::fonts::PressStart2P20);
  display_.setTextColor(TFT_WHITE, TFT_BLACK);
  display_.setTextDatum(lgfx::middle_center);
  display_.drawString("BATTERY", kDisplayWidth / 2, batteryUsbConnected_ ? 22 : 30);
  if (batteryUsbConnected_) {
    display_.drawString("CHARGING", kDisplayWidth / 2, 58);
    if (hasLastBatteryPercentage_)
      display_.drawString(String("LAST SEEN ") + lastBatteryPercentage_ + "%", kDisplayWidth / 2, 103);
  } else {
    display_.drawString(String(batteryMillivolts_) + "mV", kDisplayWidth / 2, 74);
    display_.drawString(String(batteryPercentage_) + "%", kDisplayWidth / 2, 116);
  }
  display_.drawString(versionText, kDisplayWidth / 2, 153);
}

[[noreturn]] void BoardRuntime::enterLowPowerSleep() {
  batteryStatusVisible_ = false;
  closeVisualTheme();  // Releases AnimatedGIF's cooked canvas before sleeping.
  if (displayReady_) display_.setBrightness(0);
  // GPIO15 is the established board peripheral/display power enable. This is
  // not a power latch: the ESP32 and LiPo remain powered in deep sleep.
  pinMode(kDisplayPowerPin, OUTPUT);
  digitalWrite(kDisplayPowerPin, LOW);
  const uint64_t buttonMask = (UINT64_C(1) << kLowerButtonGpio) | (UINT64_C(1) << kUpperButtonGpio);
  while (true) {
    // EXT1 ANY_LOW is level-triggered, so the wake source must never be armed
    // while the sleep chord is still held (or while a new press is in flight).
    esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_ALL);
    waitForReleasedButtons();
    const esp_err_t wakeResult = esp_sleep_enable_ext1_wakeup(buttonMask, ESP_EXT1_WAKEUP_ANY_LOW);
    if (wakeResult != ESP_OK) {
      Serial.printf("EXT1 wake configuration failed: %d; restarting safely\n", static_cast<int>(wakeResult));
      delay(20);
      ESP.restart();
    }
    // Cover the interval between release debouncing and deep-sleep entry. A
    // newly asserted level restarts the release wait; a later race is still
    // rejected on wake unless it completes the full validated hold.
    delay(kDebounceMs);
    if (!buttonsAreReleased()) {
      Serial.println("Sleep: button asserted while arming wake source; waiting again");
      esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_EXT1);
      continue;
    }
    Serial.println("Wake source armed: EXT1 ANY_LOW, two-button hold validated after wake");
    Serial.println("Entering ESP32-S3 deep sleep");
    esp_deep_sleep_start();
  }
}

input::InputEvent BoardRuntime::logicalEvent(RawButton raw, bool pressed) const {
  const bool logicalButton1 = config_.orientation == device::Orientation::PlugFacingRight
                                  ? raw == RawButton::UpperGpio14 : raw == RawButton::LowerGpio0;
  if (logicalButton1) return pressed ? input::InputEvent::Button1Pressed : input::InputEvent::Button1Released;
  return pressed ? input::InputEvent::Button2Pressed : input::InputEvent::Button2Released;
}

void BoardRuntime::resetTicker(uint32_t nowMs) {
  const String rawMessage = device::activeMessage(config_).isEmpty() ? String(kEmptyMessage) : device::activeMessage(config_);
  tickerMessage_ = normalizeDisplayText(rawMessage);
#if defined(HAIRCLIP_TEXT_DIAGNOSTICS)
  logTextBytes("active-message", rawMessage);
  logTextBytes("display-message", tickerMessage_);
#endif
  blinkVisible_ = true;
  blinkChangedAtMs_ = nowMs;
  if (config_.displayMode == device::DisplayMode::Blink && config_.flashType == device::FlashType::Text && config_.textFlashMode == device::TextFlashMode::Brainwash) resetBrainwash();
  else { brainwashMessage_ = ""; brainwashTokenCount_ = 0; brainwashTokenIndex_ = 0; }
  tickerFont_ = messageFont();
  tickerColor_ = themeColor(config_.theme);
  tickerLayout_.build(tickerMessage_);
  tickerTextWidth_ = tickerLayout_.measure(spriteReady_ ? static_cast<lgfx::LovyanGFX &>(sprite_) : static_cast<lgfx::LovyanGFX &>(display_), tickerFont_);
  prepareTickerBand();
  tickerNeedsFullRedraw_ = true;
  tickerXQ16_ = static_cast<int64_t>(kDisplayWidth) << 16;
  tickerX_ = kDisplayWidth;
  lastFrameMs_ = nowMs;
}

void BoardRuntime::prepareTickerBand() {
  releaseTickerBand();
  if (!spriteReady_ || config_.displayMode != device::DisplayMode::Ticker) return;
  // LovyanGFX's font height is its complete datum box. Two pixels of guard on
  // each side cover generated-font offset rounding while retaining the exact
  // top-left draw coordinate used by the full-frame renderer.
  sprite_.setFont(tickerFont_);
  const int32_t fontHeight = sprite_.fontHeight();
  tickerY_ = (kDisplayHeight - fontHeight) / 2;
  tickerBandY_ = max<int32_t>(0, tickerY_ - 2);
  const int32_t bottom = min<int32_t>(kDisplayHeight, tickerY_ + fontHeight + 2);
  tickerBandHeight_ = static_cast<uint16_t>(bottom - tickerBandY_);
  tickerBand_.setColorDepth(16);
  tickerBandReady_ = tickerBand_.createSprite(kDisplayWidth, tickerBandHeight_) != nullptr;
  if (!tickerBandReady_) Serial.println("Ticker band allocation failed; using full-frame ticker");
}

void BoardRuntime::releaseTickerBand() {
  if (tickerBandReady_) tickerBand_.deleteSprite();
  tickerBandReady_ = false;
  tickerBandHeight_ = 0;
}

void BoardRuntime::resetVisualTheme(uint32_t nowMs) {
  // Switching themes and retrying a failed theme both start from a completely
  // closed decoder so no cooked canvas or flash pointer survives the change.
  visualDecoder_.close();
  visualFrameIndex_ = 0;
  visualFrameChangedAtMs_ = nowMs;
  visualFrameDelayMs_ = 10;
  visualFrameLogged_ = false;
  visualFirstFrameLogged_ = false;
  visualErrorLogged_ = false;
  const visual_themes::Asset *asset = visualThemeAsset();
  Serial.println("Theme mode entered");
  Serial.printf("Visual theme ID: %s\n", config_.activeVisualTheme.c_str());
  Serial.printf("Catalog match: %s\n", asset ? "yes" : "no");
  if (!asset) { Serial.printf("Visual theme lookup failed: %s\n", config_.activeVisualTheme.c_str()); drawVisualThemeError("LOOKUP FAILED"); return; }
  Serial.printf("Asset bytes: %lu\n", static_cast<unsigned long>(asset->gifSize));
  Serial.printf("GIF render path: %s\n", visualDecoder_.renderPath());
#if defined(HAIRCLIP_GIF_DIAGNOSTICS)
  Serial.printf("GIF free heap before canvas: %u\n", ESP.getFreeHeap());
#endif
  const bool opened = visualDecoder_.begin(asset);
  Serial.printf("GIF openFLASH: %s\n", opened ? "success" : "failure");
  Serial.printf("GIF canvas allocation: %s\n", visualDecoder_.canvasLocation());
  Serial.printf("GIF canvas bytes: %u\n", static_cast<unsigned>(visualDecoder_.canvasBytes()));
#if defined(HAIRCLIP_GIF_DIAGNOSTICS)
  Serial.printf("GIF free heap while active: %u\n", ESP.getFreeHeap());
#endif
  if (!opened) { Serial.printf("GIF decoder open failed: %s (%s)\n", config_.activeVisualTheme.c_str(), visualDecoder_.error()); drawVisualThemeError("GIF OPEN FAILED"); return; }
  Serial.printf("GIF dimensions: %ux%u\n", visualDecoder_.width(), visualDecoder_.height());
  sprite_.fillScreen(TFT_BLACK);
  drawVisualThemeFrame();
}

void BoardRuntime::closeVisualTheme() {
  visualDecoder_.close();
  visualFrameIndex_ = 0;
  visualFrameDelayMs_ = 100;
#if defined(HAIRCLIP_GIF_DIAGNOSTICS)
  Serial.printf("GIF free heap after close: %u\n", ESP.getFreeHeap());
#endif
}

void BoardRuntime::drawTickerFrame() {
  if (!spriteReady_) return;
  if (config_.displayMode == device::DisplayMode::Blink) {
    if (config_.flashType == device::FlashType::Color) drawColorFlashFrame();
    else drawBlinkFrame();
    return;
  }
  if (tickerNeedsFullRedraw_ || !tickerBandReady_) {
    sprite_.fillScreen(tickerColor_);
    sprite_.setFont(tickerFont_);
    sprite_.setTextColor(TFT_BLACK, tickerColor_);
    sprite_.setTextDatum(lgfx::top_left);
    tickerLayout_.draw(sprite_, tickerX_, tickerY_, TFT_BLACK);
    sprite_.pushSprite(0, 0);
    tickerNeedsFullRedraw_ = false;
    return;
  }
  tickerBand_.fillScreen(tickerColor_);
  tickerBand_.setFont(tickerFont_);
  tickerBand_.setTextColor(TFT_BLACK, tickerColor_);
  tickerBand_.setTextDatum(lgfx::top_left);
  tickerLayout_.draw(tickerBand_, tickerX_, tickerY_ - tickerBandY_, TFT_BLACK);
  tickerBand_.pushSprite(0, tickerBandY_);
}

void BoardRuntime::drawBlinkFrame() {
  const uint32_t color = themeColor(config_.theme);
  sprite_.fillScreen(color);
  if (blinkVisible_) {
    const String message = displayMessage();
    const lgfx::GFXfont *font = messageFont();
    sprite_.setFont(font); sprite_.setTextColor(TFT_BLACK, color); sprite_.setTextDatum(lgfx::top_left);
    if (config_.textFlashMode == device::TextFlashMode::Brainwash) {
      if (brainwashTokenCount_ == 0) resetBrainwash();
      if (brainwashTokenCount_ > 0) {
        render::SymbolLayout tokenLayout;
        tokenLayout.build(brainwashTokens_[brainwashTokenIndex_]);
        const int32_t tokenWidth = tokenLayout.measure(sprite_, font);
        tokenLayout.draw(sprite_, (kDisplayWidth - tokenWidth) / 2, (kDisplayHeight - sprite_.fontHeight()) / 2, TFT_BLACK);
      }
      sprite_.pushSprite(0, 0);
      return;
    }
    // Keep words intact. A word too wide for the display stays whole and the
    // sprite clips it, matching the companion preview rather than splitting it.
    const uint16_t lineHeight = sprite_.fontHeight();
    const uint8_t maxLines = min<uint8_t>(8, max<uint8_t>(1, kDisplayHeight / lineHeight));
    String lines[8]; int32_t lineWidths[8] = {}; String line; String word; uint8_t lineCount = 0;
    const auto appendWord = [&]() {
      if (word.isEmpty()) return;
      if (lineCount >= maxLines) { word = ""; return; }
      const String candidate = line.isEmpty() ? word : line + " " + word;
      render::SymbolLayout candidateLayout;
      candidateLayout.build(candidate);
      const int32_t candidateWidth = candidateLayout.measure(sprite_, font);
      if (!line.isEmpty() && candidateWidth > kDisplayWidth) {
        render::SymbolLayout lineLayout;
        lineLayout.build(line);
        lineWidths[lineCount] = lineLayout.measure(sprite_, font);
        lines[lineCount++] = line;
        line = word;  // A too-wide word remains intact and is clipped by the sprite.
      } else line = candidate;
      word = "";
    };
    for (size_t i = 0; i <= message.length(); ++i) {
      const char ch = i < message.length() ? message[i] : ' ';
      if (ch == ' ' || ch == '\n' || ch == '\t') appendWord();
      else word += ch;
    }
    if (!line.isEmpty() && lineCount < maxLines) {
      render::SymbolLayout lineLayout;
      lineLayout.build(line);
      lineWidths[lineCount] = lineLayout.measure(sprite_, font);
      lines[lineCount++] = line;
    }
    const int32_t y = (kDisplayHeight - lineCount * lineHeight) / 2 + lineHeight / 2;
    for (uint8_t lineNumber = 0; lineNumber < lineCount; ++lineNumber) {
      render::SymbolLayout lineLayout;
      lineLayout.build(lines[lineNumber]);
      lineLayout.draw(sprite_, (kDisplayWidth - lineWidths[lineNumber]) / 2, y + lineNumber * lineHeight - lineHeight / 2, TFT_BLACK);
    }
  }
  sprite_.pushSprite(0, 0);
}

void BoardRuntime::resetBrainwash() {
  brainwashMessage_ = displayMessage();
  brainwashTokenCount_ = 0;
  brainwashTokenIndex_ = 0;
  for (uint8_t i = 0; i < kMaxBrainwashTokens; ++i) brainwashTokens_[i] = "";
  size_t index = 0;
  while (index < brainwashMessage_.length() && brainwashTokenCount_ < kMaxBrainwashTokens) {
    while (index < brainwashMessage_.length() && (brainwashMessage_[index] == ' ' || brainwashMessage_[index] == '\n' || brainwashMessage_[index] == '\t' || brainwashMessage_[index] == '\r')) ++index;
    if (index >= brainwashMessage_.length()) break;
    const size_t end = [&]() { size_t value = index; while (value < brainwashMessage_.length() && brainwashMessage_[value] != ' ' && brainwashMessage_[value] != '\n' && brainwashMessage_[value] != '\t' && brainwashMessage_[value] != '\r') ++value; return value; }();
    String word = brainwashMessage_.substring(index, end);
    render::SymbolLayout wordLayout;
    wordLayout.build(word);
    for (uint8_t run = 0; run < wordLayout.runCount() && brainwashTokenCount_ < kMaxBrainwashTokens; ++run) {
      const render::SymbolLayout::Run &part = wordLayout.run(run);
      if (part.kind == render::SymbolLayout::Kind::Text) brainwashTokens_[brainwashTokenCount_++] = part.text;
      else if (part.kind == render::SymbolLayout::Kind::Star) brainwashTokens_[brainwashTokenCount_++] = ":star:";
      else if (part.kind == render::SymbolLayout::Kind::Frown) brainwashTokens_[brainwashTokenCount_++] = ":frown:";
      else if (part.kind == render::SymbolLayout::Kind::Moon) brainwashTokens_[brainwashTokenCount_++] = ":moon:";
      else if (part.kind == render::SymbolLayout::Kind::Smile) brainwashTokens_[brainwashTokenCount_++] = ":smile:";
      else if (part.kind == render::SymbolLayout::Kind::Heart) brainwashTokens_[brainwashTokenCount_++] = ":heart:";
      else brainwashTokens_[brainwashTokenCount_++] = ":swirl:";
    }
    index = end;
  }
}

String BoardRuntime::normalizeDisplayText(const String &text) {
  String normalized;
  normalized.reserve(text.length());
  for (size_t index = 0; index < text.length(); ++index) {
    const uint8_t first = static_cast<uint8_t>(text[index]);
    if (first == 0xE2 && index + 2 < text.length() &&
        static_cast<uint8_t>(text[index + 1]) == 0x80) {
      const uint8_t third = static_cast<uint8_t>(text[index + 2]);
      if (third == 0x98 || third == 0x99) {
        normalized += '\'';
        index += 2;
        continue;
      }
    }
    normalized += text[index];
  }
  return normalized;
}

String BoardRuntime::displayMessage() const {
  const String &message = device::activeMessage(config_);
  return normalizeDisplayText(message.isEmpty() ? String(kEmptyMessage) : message);
}

void BoardRuntime::advanceBrainwashToken() {
  if (brainwashTokenCount_ == 0) return;
  brainwashTokenIndex_ = static_cast<uint8_t>((brainwashTokenIndex_ + 1) % brainwashTokenCount_);
}

const visual_themes::Asset *BoardRuntime::visualThemeAsset() const {
  for (uint8_t i = 0; i < visual_themes::kAssetCount; ++i)
    if (config_.activeVisualTheme == visual_themes::kAssets[i].id) return &visual_themes::kAssets[i];
  return nullptr;
}

void BoardRuntime::drawVisualThemeFrame() {
  if (!spriteReady_) { drawVisualThemeError("SPRITE FAILED"); return; }
  if (!visualDecoder_.renderNext(sprite_, visualFrameDelayMs_)) {
    if (!visualFirstFrameLogged_) { Serial.printf("GIF first playFrame: failure (%s)\n", visualDecoder_.error()); visualFirstFrameLogged_ = true; }
    if (!visualErrorLogged_) { Serial.printf("GIF decode failed: theme=%s %s\n", config_.activeVisualTheme.c_str(), visualDecoder_.error()); visualErrorLogged_ = true; }
    drawVisualThemeError("GIF DECODE FAILED");
    return;
  }
  if (!visualFirstFrameLogged_) { Serial.println("GIF first playFrame: success"); visualFirstFrameLogged_ = true; }
  if (!visualFrameLogged_) { Serial.println("GIF frame decoded"); visualFrameLogged_ = true; }
  ++visualFrameIndex_;
}

void BoardRuntime::drawVisualThemeError(const char *reason) {
  if (!spriteReady_) {
    display_.fillScreen(TFT_BLACK);
    display_.setFont(&hairclip::fonts::PressStart2P20);
    display_.setTextColor(TFT_WHITE, TFT_BLACK);
    display_.setTextDatum(lgfx::middle_center);
    display_.drawString("THEME ERROR", kDisplayWidth / 2, kDisplayHeight / 2 - 12);
    display_.drawString(reason, kDisplayWidth / 2, kDisplayHeight / 2 + 16);
    return;
  }
  sprite_.fillScreen(TFT_BLACK);
  sprite_.setFont(&hairclip::fonts::PressStart2P20);
  sprite_.setTextColor(TFT_WHITE, TFT_BLACK);
  sprite_.setTextDatum(lgfx::middle_center);
  sprite_.drawString("THEME ERROR", kDisplayWidth / 2, kDisplayHeight / 2 - 12);
  sprite_.drawString(reason, kDisplayWidth / 2, kDisplayHeight / 2 + 16);
  sprite_.pushSprite(0, 0);
}

void BoardRuntime::drawColorFlashFrame() {
  sprite_.fillScreen(themeColor(blinkVisible_ ? config_.flashColorA : config_.flashColorB));
  sprite_.pushSprite(0, 0);
}

const lgfx::GFXfont *BoardRuntime::messageFont() const {
  const device::FontSize fontSize = config_.displayMode == device::DisplayMode::Ticker ? config_.swipeFontSize : config_.flashFontSize;
  if (fontSize == device::FontSize::Pt20) return &hairclip::fonts::PressStart2P20;
  if (fontSize == device::FontSize::Pt40) return &hairclip::fonts::PressStart2P40;
  if (fontSize == device::FontSize::Pt50) return &hairclip::fonts::PressStart2P50;
  if (fontSize == device::FontSize::Pt60) return &hairclip::fonts::PressStart2P60;
  return &hairclip::fonts::PressStart2P30;
}

uint16_t BoardRuntime::tickerPixelsPerSecond() const {
  static_assert(kPhysicalSwipeMidPixelsPerSecond ==
                    kPhysicalSwipeMinPixelsPerSecond +
                        (kPhysicalSwipeMaxPixelsPerSecond - kPhysicalSwipeMinPixelsPerSecond) / 2,
                "Physical Swipe mapping must remain linear at speed 100");
  return kPhysicalSwipeMinPixelsPerSecond +
      ((kPhysicalSwipeMaxPixelsPerSecond - kPhysicalSwipeMinPixelsPerSecond) * config_.tickerSpeed +
       kSwipeSpeedMaximum / 2) / kSwipeSpeedMaximum;
}

uint32_t BoardRuntime::blinkIntervalMs() const { return 1000 - config_.flashSpeed * 8; }

uint32_t BoardRuntime::themeColor(const String &theme) const {
  if (theme == "BADDIE") return 0xB4DD13;
  if (theme == "BEST FRIENDS 4EVER") return 0xBFF4E0;
  if (theme == "CASH$FLOW") return 0xBA66ED;
  if (theme == "BOOBZ") return 0xB00B50;
  if (theme == "IDK IT WAS JUST CUTE") return 0x39D4FC;
  if (theme == "PRINCESS TOADSTOOL") return 0xFF3EE6;
  if (theme == "PEACH") return 0xFFB1E2;
  return 0xDECE11;
}

uint8_t BoardRuntime::brightnessToPwm(uint8_t percent) {
  const uint8_t bounded = constrain(percent, device::kMinimumBrightness, device::kMaximumBrightness);
  return static_cast<uint8_t>((static_cast<uint16_t>(bounded) * 255 + 50) / 100);
}

}  // namespace hardware
