#include <Arduino.h>

#include "device/config_store.h"
#include "hardware/board_runtime.h"
#include "communication/ble_config_service.h"

namespace {
device::ConfigStore configStore;
hardware::BoardRuntime board;
communication::BleConfigService ble;
}  // namespace

void setup() {
  Serial.begin(115200);
  Serial.println("HAIRCLIP firmware startup");
  configStore.begin();
  board.begin();
  ble.begin(configStore);
  board.render(configStore.current());
  Serial.printf("Initial brightness: %u%%\n", configStore.current().brightness);
}

void loop() {
  board.tick(millis());
  board.poll();
  if (ble.process()) board.render(configStore.current());
  const input::InputEvent event = board.consumeEvent();
  if (event == input::InputEvent::None) return;

  device::DeviceConfig next = configStore.current();
  switch (event) {
    case input::InputEvent::Button1Pressed:
      next.activeMessageIndex = (next.activeMessageIndex + 1) % next.messageCount;
      configStore.update(next);
      Serial.printf("Button 1: message=%u\n", next.activeMessageIndex);
      break;
    case input::InputEvent::Button2Pressed:
      { uint8_t found = next.quickThemeCount;
        for (uint8_t i = 0; i < next.quickThemeCount; ++i) if (next.quickThemeRotation[i] == next.theme) { found = i; break; }
        next.theme = next.quickThemeRotation[(found + 1) % next.quickThemeCount]; }
      configStore.update(next);
      Serial.printf("Button 2: theme=%s\n", next.theme.c_str());
      break;
    case input::InputEvent::Button1Released:
    case input::InputEvent::Button2Released:
      break;
    case input::InputEvent::None:
      return;
  }
  board.render(configStore.current());
  ble.publish(configStore.current());
}
