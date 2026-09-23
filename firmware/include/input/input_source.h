#pragma once

#include <stdint.h>

namespace input {

enum class InputEvent {
  None,
  Button1Pressed,
  Button1Released,
  Button1LongPressed,
  Button2Pressed,
  Button2Released,
  Button2LongPressed,
  BothButtonsShortPressed,
  BothButtonsLongPressed,
};

class InputSource {
 public:
  virtual ~InputSource() = default;
  virtual void begin() = 0;
  virtual void poll() = 0;
  virtual InputEvent consumeEvent() = 0;
  virtual uint32_t pressCount(InputEvent buttonEvent) const = 0;
};

}  // namespace input
