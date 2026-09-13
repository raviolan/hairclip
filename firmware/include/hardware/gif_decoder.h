#pragma once

#include <Arduino.h>
#include <LovyanGFX.hpp>
#include "generated/visual_theme_assets.h"

namespace hardware {

class GifDecoder {
 public:
  bool begin(const visual_themes::Asset *asset);
  bool renderNext(LGFX_Sprite &sprite, uint16_t &delayMs);
  const char *error() const { return error_; }
  uint16_t width() const { return width_; }
  uint16_t height() const { return height_; }

 private:
  uint8_t read8();
  uint16_t read16();
  bool skipSubBlocks();
  bool decodeImage(LGFX_Sprite &sprite, uint16_t &delayMs);
  void resetStream();
  const visual_themes::Asset *asset_ = nullptr;
  uint32_t cursor_ = 0;
  uint32_t imageStart_ = 0;
  uint16_t frameIndex_ = 0;
  uint16_t delayMs_ = 100;
  uint16_t prefix_[4096]{};
  uint8_t suffix_[4096]{};
  uint8_t stack_[4096]{};
  uint16_t globalPalette_[256]{};
  uint16_t globalPaletteSize_ = 0;
  uint16_t width_ = 0;
  uint16_t height_ = 0;
  const char *error_ = "not initialized";
  bool drawLogged_ = false;
};

}  // namespace hardware
