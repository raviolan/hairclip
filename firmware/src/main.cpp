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
  static bool button1LongHandled = false;
  static bool button2LongHandled = false;
  board.tick(millis());
  board.poll();
  if (ble.process()) board.render(configStore.current());
  const input::InputEvent event = board.consumeEvent();
  if (event == input::InputEvent::None) {
    // Yield until the nearest owner deadline, never beyond the next physical
    // input sample. Timed work continues to use elapsed time in its owner.
    const uint32_t now = millis();
    const uint32_t nextBoard = board.nextWorkDelayMs(now);
    const uint32_t nextBle = ble.nextWorkDelayMs(now);
    const uint32_t idleDelay = min(hardware::BoardRuntime::kInputPollingIntervalMs, min(nextBoard, nextBle));
    if (idleDelay > 0) delay(idleDelay);
    return;
  }

  device::DeviceConfig next = configStore.current();
  bool configurationChanged = false;
  switch (event) {
    case input::InputEvent::Button1Pressed:
      break;
    case input::InputEvent::Button1LongPressed:
      next.orientation = next.orientation == device::Orientation::PlugFacingRight
                             ? device::Orientation::PlugFacingLeft
                             : device::Orientation::PlugFacingRight;
      configStore.update(next);
      button1LongHandled = true;
      Serial.printf("Button 1 long: orientation=%s\n",
                    next.orientation == device::Orientation::PlugFacingRight ? "plugFacingRight" : "plugFacingLeft");
      configurationChanged = true;
      break;
    case input::InputEvent::Button1Released:
      if (button1LongHandled) { button1LongHandled = false; break; }
      if (next.contentMode == device::ContentMode::Text) {
        next.activeMessageIndex = (next.activeMessageIndex + 1) % next.messageCount;
        configStore.update(next);
        Serial.printf("Button 1: message=%u\n", next.activeMessageIndex);
        configurationChanged = true;
      }
      break;
    case input::InputEvent::Button2Pressed:
      break;
    case input::InputEvent::Button2LongPressed:
      next.contentMode = next.contentMode == device::ContentMode::Text ? device::ContentMode::VisualTheme : device::ContentMode::Text;
      configStore.update(next);
      button2LongHandled = true;
      Serial.printf("Button 2 long: contentMode=%s\n", next.contentMode == device::ContentMode::VisualTheme ? "visualTheme" : "text");
      configurationChanged = true;
      break;
    case input::InputEvent::Button2Released:
      if (button2LongHandled) { button2LongHandled = false; break; }
      if (next.contentMode == device::ContentMode::Text) {
        uint8_t found = next.quickThemeCount;
        for (uint8_t i = 0; i < next.quickThemeCount; ++i) if (next.quickThemeRotation[i] == next.theme) { found = i; break; }
        next.theme = next.quickThemeRotation[(found + 1) % next.quickThemeCount];
        configStore.update(next);
        Serial.printf("Button 2: theme=%s\n", next.theme.c_str());
      } else {
        uint8_t found = next.visualThemeCount;
        for (uint8_t i = 0; i < next.visualThemeCount; ++i) if (next.visualThemeRotation[i] == next.activeVisualTheme) { found = i; break; }
        next.activeVisualTheme = next.visualThemeRotation[(found + 1) % next.visualThemeCount];
        configStore.update(next);
        Serial.printf("Button 2: visualTheme=%s\n", next.activeVisualTheme.c_str());
      }
      configurationChanged = true;
      break;
    case input::InputEvent::BothButtonsShortPressed:
      board.showBatteryStatus();
      break;
    case input::InputEvent::BothButtonsLongPressed:
      Serial.println("Sleep gesture recognized");
      ble.end();
      board.enterLowPowerSleep();
    case input::InputEvent::None:
      return;
  }
  if (configurationChanged) {
    board.render(configStore.current());
    ble.publish(configStore.current());
  }
}
