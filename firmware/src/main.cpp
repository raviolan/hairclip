#include <Arduino.h>

#include "device/config_store.h"
#include "hardware/board_runtime.h"

namespace {
device::ConfigStore configStore;
hardware::BoardRuntime board;
constexpr uint8_t kBrightnessStep = 10;
}  // namespace

void setup() {
  Serial.begin(115200);
  Serial.println("HAIRCLIP firmware startup");
  board.begin();
  board.render(configStore.current());
  Serial.printf("Initial brightness: %u%%\n", configStore.current().brightness);
}

void loop() {
  board.tick(millis());
  board.poll();
  const input::InputEvent event = board.consumeEvent();
  if (event == input::InputEvent::None) {
    return;
  }

  device::DeviceConfig next = configStore.current();
  switch (event) {
    case input::InputEvent::Button1Pressed:
      next.brightness = max<int>(device::kMinimumBrightness, next.brightness - kBrightnessStep);
      configStore.update(next);
      Serial.printf("Button 1 pressed: count=%lu brightness=%u%%\n",
                    static_cast<unsigned long>(board.pressCount(event)), next.brightness);
      break;
    case input::InputEvent::Button2Pressed:
      next.brightness = min<int>(device::kMaximumBrightness, next.brightness + kBrightnessStep);
      configStore.update(next);
      Serial.printf("Button 2 pressed: count=%lu brightness=%u%%\n",
                    static_cast<unsigned long>(board.pressCount(event)), next.brightness);
      break;
    case input::InputEvent::Button1Released:
    case input::InputEvent::Button2Released:
      break;
    case input::InputEvent::None:
      return;
  }
  board.render(configStore.current());
}
