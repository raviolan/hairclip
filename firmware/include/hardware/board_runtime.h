#pragma once

#include "hardware/t_display_s3_display.h"
#include "input/input_source.h"
#include "render/renderer.h"

namespace hardware {

class BoardRuntime final : public input::InputSource, public render::Renderer {
 public:
  void begin() override;
  void poll() override;
  input::InputEvent consumeEvent() override;
  uint32_t pressCount(input::InputEvent buttonEvent) const override;
  void render(const device::DeviceConfig &config) override;

 private:
  struct Button {
    uint8_t pin;
    bool stablePressed;
    bool rawPressed;
    uint32_t changedAtMs;
    uint32_t pressCount;
  };

  void pollButton(Button &button, input::InputEvent pressedEvent,
                  input::InputEvent releasedEvent);
  static uint8_t brightnessToPwm(uint8_t percent);

  TDisplayS3Display display_;
  Button button1_;
  Button button2_;
  input::InputEvent pendingEvent_ = input::InputEvent::None;
  bool displayReady_ = false;
};

}  // namespace hardware
