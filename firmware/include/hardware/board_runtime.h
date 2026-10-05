#pragma once

#include "hardware/t_display_s3_display.h"
#include "input/input_source.h"
#include "render/renderer.h"
#include "render/symbol_layout.h"
#include "hardware/gif_decoder.h"

namespace hardware {

class BoardRuntime final : public input::InputSource, public render::Renderer {
 public:
  // A five-millisecond poll cadence keeps physical input responsive while
  // allowing the cooperative idle task to run between unchanged samples.
  static constexpr uint32_t kInputPollingIntervalMs = 5;
  BoardRuntime();
  void begin() override;
  void poll() override;
  input::InputEvent consumeEvent() override;
  uint32_t pressCount(input::InputEvent buttonEvent) const override;
  void render(const device::DeviceConfig &config) override;
  void tick(uint32_t nowMs) override;
  // Delay until a timed board action is eligible. The caller still caps this
  // to keep GPIO polling responsive.
  uint32_t nextWorkDelayMs(uint32_t nowMs) const;
  void showBatteryStatus();
  [[noreturn]] void enterLowPowerSleep();

 private:
  enum class RawButton : uint8_t { LowerGpio0, UpperGpio14 };

  struct Button {
    RawButton raw;
    uint8_t pin;
    bool stablePressed;
    bool rawPressed;
    uint32_t changedAtMs;
    uint32_t pressedAtMs;
    uint32_t pressCount;
    bool longPressSent;
    bool suppressed;
    bool justPressed;
    bool justReleased;
    input::InputEvent pressedEvent;
  };

  enum class ChordState : uint8_t {
    Idle,
    CandidateSimultaneousShortPress,
    BothButtonHold,
    ShortChordHandled,
    LongChordHandled,
    ReleaseReset,
  };

  void updateButton(Button &button, uint32_t nowMs);
  void updateChord(uint32_t nowMs);
  void emitSingleButtonEvents(Button &button, uint32_t nowMs);
  void queueEvent(input::InputEvent event);
  bool buttonsReleased() const;
  bool validateWakeChord();
  uint16_t readBatteryMillivolts();
  void drawBatteryStatusOverlay();
  input::InputEvent logicalEvent(RawButton raw, bool pressed) const;
  static String normalizeDisplayText(const String &text);
  String displayMessage() const;
  void resetTicker(uint32_t nowMs);
  void prepareTickerBand();
  void releaseTickerBand();
  void resetVisualTheme(uint32_t nowMs);
  void closeVisualTheme();
  void drawTickerFrame();
  void drawBlinkFrame();
  void drawColorFlashFrame();
  void resetBrainwash();
  void advanceBrainwashToken();
  void drawVisualThemeFrame();
  void drawVisualThemeError(const char *reason);
  const visual_themes::Asset *visualThemeAsset() const;
  const lgfx::GFXfont *messageFont() const;
  uint16_t tickerPixelsPerSecond() const;
  uint32_t blinkIntervalMs() const;
  uint32_t themeColor(const String &theme) const;
  static uint8_t brightnessToPwm(uint8_t percent);

  TDisplayS3Display display_;
  LGFX_Sprite sprite_;
  LGFX_Sprite tickerBand_;
  Button lowerButton_;
  Button upperButton_;
  uint32_t lastButtonPollAtMs_ = 0;
  device::DeviceConfig config_ = device::defaultConfig();
  static constexpr uint8_t kEventQueueSize = 8;
  input::InputEvent eventQueue_[kEventQueueSize] = {};
  uint8_t eventQueueHead_ = 0;
  uint8_t eventQueueTail_ = 0;
  ChordState chordState_ = ChordState::Idle;
  uint32_t chordFirstPressedAtMs_ = 0;
  bool requireReleaseAfterWake_ = false;
  bool batteryStatusVisible_ = false;
  uint32_t batteryStatusUntilMs_ = 0;
  uint16_t batteryMillivolts_ = 0;
  uint8_t batteryPercentage_ = 0;
  uint8_t lastBatteryPercentage_ = 0;
  bool batteryUsbConnected_ = false;
  bool hasLastBatteryPercentage_ = false;
  int32_t tickerX_ = 0;
  int64_t tickerXQ16_ = 0;
  int32_t tickerTextWidth_ = 0;
  String tickerMessage_;
  render::SymbolLayout tickerLayout_;
  const lgfx::GFXfont *tickerFont_ = nullptr;
  uint32_t tickerColor_ = TFT_BLACK;
  int32_t tickerY_ = 0;
  int32_t tickerBandY_ = 0;
  uint16_t tickerBandHeight_ = 0;
  bool tickerBandReady_ = false;
  bool tickerNeedsFullRedraw_ = true;
  uint32_t lastFrameMs_ = 0;
  uint32_t blinkChangedAtMs_ = 0;
  bool blinkVisible_ = true;
  bool spriteReady_ = false;
  bool displayReady_ = false;
  uint16_t visualFrameIndex_ = 0;
  uint32_t visualFrameChangedAtMs_ = 0;
  GifDecoder visualDecoder_;
  uint16_t visualFrameDelayMs_ = 100;
  bool visualFrameLogged_ = false;
  bool visualFirstFrameLogged_ = false;
  bool visualErrorLogged_ = false;
  static constexpr uint8_t kMaxBrainwashTokens = 40;
  String brainwashMessage_;
  String brainwashTokens_[kMaxBrainwashTokens];
  uint8_t brainwashTokenCount_ = 0;
  uint8_t brainwashTokenIndex_ = 0;
};

}  // namespace hardware
