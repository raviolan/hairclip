#pragma once

#include <LovyanGFX.hpp>

namespace hardware {

// Current LovyanGFX API configuration equivalent to LILYGO's T-Display-S3
// profile: ST7789V on the board's 8-bit I8080 bus, not SPI.
class TDisplayS3Display final : public lgfx::LGFX_Device {
 public:
  static constexpr uint8_t kPanelResetPin = 5;
  static constexpr uint8_t kPanelChipSelectPin = 6;
  static constexpr uint8_t kPanelDataCommandPin = 7;
  static constexpr uint8_t kPanelWritePin = 8;
  static constexpr uint8_t kPanelReadPin = 9;
  static constexpr uint8_t kBacklightPin = 38;
  static constexpr uint8_t kPanelData0Pin = 39;
  static constexpr uint8_t kPanelData1Pin = 40;
  static constexpr uint8_t kPanelData2Pin = 41;
  static constexpr uint8_t kPanelData3Pin = 42;
  static constexpr uint8_t kPanelData4Pin = 45;
  static constexpr uint8_t kPanelData5Pin = 46;
  static constexpr uint8_t kPanelData6Pin = 47;
  static constexpr uint8_t kPanelData7Pin = 48;
  static constexpr uint16_t kNativeWidth = 170;
  static constexpr uint16_t kNativeHeight = 320;
  static constexpr uint16_t kLandscapeWidth = 320;
  static constexpr uint16_t kLandscapeHeight = 170;

  TDisplayS3Display() {
    auto busConfig = bus_.config();
    busConfig.port = 0;
    busConfig.freq_write = 20000000;
    busConfig.pin_wr = kPanelWritePin;
    busConfig.pin_rd = kPanelReadPin;
    busConfig.pin_rs = kPanelDataCommandPin;
    busConfig.pin_d0 = kPanelData0Pin;
    busConfig.pin_d1 = kPanelData1Pin;
    busConfig.pin_d2 = kPanelData2Pin;
    busConfig.pin_d3 = kPanelData3Pin;
    busConfig.pin_d4 = kPanelData4Pin;
    busConfig.pin_d5 = kPanelData5Pin;
    busConfig.pin_d6 = kPanelData6Pin;
    busConfig.pin_d7 = kPanelData7Pin;
    bus_.config(busConfig);
    panel_.setBus(&bus_);

    auto panelConfig = panel_.config();
    panelConfig.pin_cs = kPanelChipSelectPin;
    panelConfig.pin_rst = kPanelResetPin;
    panelConfig.pin_busy = -1;
    panelConfig.memory_width = 240;
    panelConfig.memory_height = 320;
    panelConfig.panel_width = kNativeWidth;
    panelConfig.panel_height = kNativeHeight;
    panelConfig.offset_x = 35;
    panelConfig.offset_y = 0;
    panelConfig.offset_rotation = 0;
    panelConfig.dummy_read_pixel = 8;
    panelConfig.dummy_read_bits = 1;
    panelConfig.readable = false;
    panelConfig.invert = true;
    panelConfig.rgb_order = false;
    panelConfig.dlen_16bit = false;
    panelConfig.bus_shared = false;
    panel_.config(panelConfig);

    auto lightConfig = light_.config();
    lightConfig.pin_bl = kBacklightPin;
    lightConfig.invert = false;
    lightConfig.freq = 44100;
    lightConfig.pwm_channel = 7;
    light_.config(lightConfig);
    panel_.setLight(&light_);
    setPanel(&panel_);
  }

  bool beginLandscape(uint8_t brightness) {
    const bool initialized = lgfx::LGFX_Device::init();
    if (!initialized) {
      return false;
    }
    setRotation(1);
    setBrightness(brightness);
    fillScreen(TFT_BLACK);
    return true;
  }

 private:
  lgfx::Panel_ST7789 panel_;
  lgfx::Bus_Parallel8 bus_;
  lgfx::Light_PWM light_;
};

}  // namespace hardware
