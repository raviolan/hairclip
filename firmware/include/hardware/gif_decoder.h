#pragma once

#include <Arduino.h>
#include <AnimatedGIF.h>
#include <LovyanGFX.hpp>

#include "generated/visual_theme_assets.h"

namespace hardware {

// Thin ownership adapter around bitbank2 AnimatedGIF. AnimatedGIF owns GIF
// parsing, LZW, palettes, transparency, and disposal; this class only binds
// flash-backed assets and the existing LovyanGFX sprite.
class GifDecoder {
 public:
  GifDecoder() = default;
  ~GifDecoder();

  bool begin(const visual_themes::Asset *asset);
  bool renderNext(LGFX_Sprite &sprite, uint16_t &delayMs);
  void close();

  const char *error() const { return error_; }
  uint16_t width() const { return width_; }
  uint16_t height() const { return height_; }
  bool isStatic() const { return frameCount_ == 1; }
  bool hasPresentedFrame() const { return hasPresentedFrame_; }
  size_t canvasBytes() const { return canvasBytes_; }
  const char *canvasLocation() const { return canvasLocation_; }
  const char *renderPath() const;

 private:
  static void drawCallback(GIFDRAW *draw);
  void drawLine(GIFDRAW *draw);
  void setError(const char *reason);
  void setErrorCode(int result, const char *operation);

  AnimatedGIF gif_;
  const visual_themes::Asset *asset_ = nullptr;
  uint8_t *frameBuffer_ = nullptr;
  size_t canvasBytes_ = 0;
  const char *canvasLocation_ = "failed";
  uint16_t width_ = 0;
  uint16_t height_ = 0;
  int32_t frameCount_ = 0;
  bool opened_ = false;
  bool hasPresentedFrame_ = false;
  bool drawLogged_ = false;
  bool frameDiagnosticLogged_ = false;
  bool restartPending_ = false;
  LGFX_Sprite *sprite_ = nullptr;
  char error_[128] = "not initialized";
};

}  // namespace hardware
