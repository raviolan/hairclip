#include "hardware/gif_decoder.h"

#include <esp_heap_caps.h>
#include <stdio.h>

namespace hardware {
namespace {

const char *animatedGifError(int code) {
  switch (code) {
    case GIF_SUCCESS: return "success";
    case GIF_DECODE_ERROR: return "decode error";
    case GIF_TOO_WIDE: return "canvas too wide";
    case GIF_INVALID_PARAMETER: return "invalid parameter";
    case GIF_UNSUPPORTED_FEATURE: return "unsupported feature";
    case GIF_FILE_NOT_OPEN: return "file not open";
    case GIF_EARLY_EOF: return "early EOF";
    case GIF_EMPTY_FRAME: return "empty frame";
    case GIF_BAD_FILE: return "bad GIF file";
    case GIF_ERROR_MEMORY: return "decoder memory error";
    default: return "unknown AnimatedGIF error";
  }
}
}  // namespace

const char *GifDecoder::renderPath() const {
  return "full-canvas cooked";
}

GifDecoder::~GifDecoder() { close(); }

void GifDecoder::close() {
  if (opened_) gif_.close();
  opened_ = false;
  if (frameBuffer_) {
    free(frameBuffer_);
    frameBuffer_ = nullptr;
  }
  canvasBytes_ = 0;
  canvasLocation_ = "failed";
  hasPresentedFrame_ = false;
  frameCount_ = 0;
  width_ = 0;
  height_ = 0;
  asset_ = nullptr;
  frameDiagnosticLogged_ = false;
  restartPending_ = false;
}

void GifDecoder::setError(const char *reason) {
  snprintf(error_, sizeof(error_), "%s", reason);
}

void GifDecoder::setErrorCode(int result, const char *operation) {
  snprintf(error_, sizeof(error_), "%s: %d (%s)", operation, result, animatedGifError(result));
}

bool GifDecoder::begin(const visual_themes::Asset *asset) {
  close();
  asset_ = asset;
  width_ = asset ? asset->width : 0;
  height_ = asset ? asset->height : 0;
  frameDiagnosticLogged_ = false;
  restartPending_ = false;
  error_[0] = '\0';

  if (!asset_) { setError("missing asset"); return false; }
  if (!asset_->gifData || !asset_->gifSize) { setError("empty embedded GIF"); close(); return false; }
  const uint8_t s0 = pgm_read_byte(asset_->gifData);
  const uint8_t s1 = pgm_read_byte(asset_->gifData + 1);
  const uint8_t s2 = pgm_read_byte(asset_->gifData + 2);
  const uint8_t s3 = pgm_read_byte(asset_->gifData + 3);
  const uint8_t s4 = pgm_read_byte(asset_->gifData + 4);
  const uint8_t s5 = pgm_read_byte(asset_->gifData + 5);
  if (s0 != 'G' || s1 != 'I' || s2 != 'F' || ((s3 != '8') || (s4 != '7' && s4 != '9') || s5 != 'a')) {
    setError("invalid GIF87a/GIF89a signature");
    close();
    return false;
  }

  gif_.begin(GIF_PALETTE_RGB565_LE);
  const int openResult = gif_.openFLASH(const_cast<uint8_t *>(asset_->gifData), static_cast<int>(asset_->gifSize), nullptr);
  if (!openResult) {
    setErrorCode(gif_.getLastError(), "AnimatedGIF openFLASH failed");
    gif_.close();
    asset_ = nullptr;
    width_ = 0;
    height_ = 0;
    return false;
  }
  opened_ = true;
  width_ = static_cast<uint16_t>(gif_.getCanvasWidth());
  height_ = static_cast<uint16_t>(gif_.getCanvasHeight());
  if (width_ != 320 || height_ != 170) {
    setError("GIF canvas is not 320x170");
    close();
    return false;
  }
  Serial.printf("GIF canvas dimensions: %ux%u\n", width_, height_);

  // AnimatedGIF cooked full-canvas output stores its RGB565 plane after the
  // decoder canvas. This is the catalog-validated presentation path; keep it
  // explicit rather than retaining an unverified callback mode switch.
  canvasBytes_ = static_cast<size_t>(width_) * height_ * 3;
  if (psramFound()) {
    frameBuffer_ = static_cast<uint8_t *>(heap_caps_malloc(canvasBytes_, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
    if (frameBuffer_) canvasLocation_ = "PSRAM";
  }
  if (!frameBuffer_) {
    frameBuffer_ = static_cast<uint8_t *>(malloc(canvasBytes_));
    if (frameBuffer_) canvasLocation_ = "heap";
  }
  if (!frameBuffer_) {
    Serial.printf("GIF canvas allocation: failed (%u bytes)\n", static_cast<unsigned>(canvasBytes_));
    setError("GIF canvas allocation failed");
    close();
    return false;
  }
  Serial.printf("GIF canvas allocation: %s (%u bytes)\n", canvasLocation_, static_cast<unsigned>(canvasBytes_));
  memset(frameBuffer_, 0, canvasBytes_);
  gif_.setFrameBuf(frameBuffer_);
  Serial.println("GIF setFrameBuf: completed");
  const int drawResult = gif_.setDrawType(GIF_DRAW_COOKED);
  Serial.printf("GIF cooked draw type: %s\n", drawResult == GIF_SUCCESS ? "success" : "failure");
  if (drawResult != GIF_SUCCESS) {
    setErrorCode(drawResult, "AnimatedGIF cooked mode failed");
    close();
    return false;
  }

  frameCount_ = asset_->frameCount ? asset_->frameCount : 1;
  Serial.printf("GIF metadata scan: skipped; catalog frames=%ld\n", static_cast<long>(frameCount_));
  gif_.reset();
  return true;
}

bool GifDecoder::renderNext(LGFX_Sprite &sprite, uint16_t &delayMs) {
  if (!opened_ || !frameBuffer_) { setError("GIF decoder is not open"); return false; }
  if (isStatic() && hasPresentedFrame_) {
    delayMs = 60000;
    return true;
  }
  if (restartPending_) {
    memset(frameBuffer_, 0, canvasBytes_);
    gif_.reset();
    restartPending_ = false;
  }
  int frameDelay = 0;
  int result = gif_.playFrame(false, &frameDelay, nullptr);
  // AnimatedGIF reports an exhausted frame stream as an empty frame for some
  // optimized files. Restart at the trailer without clearing the composed
  // canvas, then decode frame zero immediately.
  if (result == 0 && gif_.getLastError() == GIF_EMPTY_FRAME) {
    memset(frameBuffer_, 0, canvasBytes_);
    gif_.reset();
    result = gif_.playFrame(false, &frameDelay, nullptr);
  }
  if (result < 0 || (result == 0 && gif_.getLastError() != GIF_SUCCESS)) {
    setErrorCode(gif_.getLastError(), "AnimatedGIF playFrame failed");
    return false;
  }
  if (!frameDiagnosticLogged_) {
    Serial.printf("GIF frame rectangle: x=%d y=%d %dx%d\n", gif_.getFrameXOff(), gif_.getFrameYOff(), gif_.getFrameWidth(), gif_.getFrameHeight());
    Serial.println("GIF complete frame presented: full cooked canvas");
    frameDiagnosticLogged_ = true;
  }
  const size_t cookedOffset = static_cast<size_t>(width_) * height_;
  sprite.pushImage(0, 0, width_, height_, reinterpret_cast<const lgfx::rgb565_t *>(frameBuffer_ + cookedOffset));
  // Present the fully composited RGB565 canvas atomically.
  sprite.pushSprite(0, 0);
  delayMs = static_cast<uint16_t>(max(10, min(frameDelay, 65535)));
  hasPresentedFrame_ = true;
  if (result == 0) restartPending_ = true;
  return true;
}

}  // namespace hardware
