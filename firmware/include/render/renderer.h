#pragma once

#include "device/device_config.h"

namespace render {

class Renderer {
 public:
  virtual ~Renderer() = default;
  virtual void begin() = 0;
  virtual void render(const device::DeviceConfig &config) = 0;
  virtual void tick(uint32_t nowMs) = 0;
};

}  // namespace render
