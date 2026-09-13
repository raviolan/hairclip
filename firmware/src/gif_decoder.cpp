#include "hardware/gif_decoder.h"

namespace hardware {

uint8_t GifDecoder::read8() { return asset_ && asset_->gifData && cursor_ < asset_->gifSize ? pgm_read_byte(asset_->gifData + cursor_) : 0; }
uint16_t GifDecoder::read16() { const uint16_t lo = read8(); ++cursor_; const uint16_t hi = read8(); ++cursor_; return lo | (hi << 8); }

bool GifDecoder::skipSubBlocks() {
  while (cursor_ < asset_->gifSize) { const uint8_t size = read8(); ++cursor_; if (!size) return true; cursor_ += size; }
  return false;
}

bool GifDecoder::begin(const visual_themes::Asset *asset) {
  asset_ = asset; frameIndex_ = 0; delayMs_ = 100; cursor_ = 0; imageStart_ = 0; globalPaletteSize_ = 0;
  width_ = asset ? asset->width : 0; height_ = asset ? asset->height : 0; drawLogged_ = false; error_ = "not initialized";
  if (!asset_) { error_ = "missing asset"; return false; }
  if (!asset_->gifData || asset_->gifSize < 13) { error_ = "empty asset"; return false; }
  const uint8_t s0 = pgm_read_byte(asset_->gifData);
  const uint8_t s1 = pgm_read_byte(asset_->gifData + 1);
  const uint8_t s2 = pgm_read_byte(asset_->gifData + 2);
  if (s0 != 'G' || s1 != 'I' || s2 != 'F') { error_ = "invalid GIF signature"; return false; }
  return true;
}

void GifDecoder::resetStream() { cursor_ = 0; frameIndex_ = 0; imageStart_ = 0; }

bool GifDecoder::decodeImage(LGFX_Sprite &sprite, uint16_t &delayMs) {
  const uint16_t left = read16(); const uint16_t top = read16(); const uint16_t width = read16(); const uint16_t height = read16(); const uint8_t packed = read8(); ++cursor_;
  if (!width || !height || left >= 320 || top >= 170) { error_ = "invalid image bounds"; return false; }
  uint16_t palette[256]{}; uint16_t paletteSize = globalPaletteSize_;
  if (packed & 0x80) {
    paletteSize = 1u << ((packed & 7) + 1);
    for (uint16_t i = 0; i < paletteSize; ++i) { const uint8_t r = read8(); ++cursor_; const uint8_t g = read8(); ++cursor_; const uint8_t b = read8(); ++cursor_; palette[i] = static_cast<uint16_t>(((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)); }
  } else if (globalPaletteSize_) memcpy(palette, globalPalette_, sizeof(globalPalette_));
  else { error_ = "missing color palette"; return false; }
  const uint8_t minCodeSize = read8(); ++cursor_; if (minCodeSize < 2 || minCodeSize > 8) { error_ = "invalid LZW code size"; return false; }
  const uint16_t clear = 1u << minCodeSize; const uint16_t end = clear + 1; uint16_t nextCode = end + 1; uint8_t codeSize = minCodeSize + 1; int oldCode = -1; uint8_t first = 0; uint16_t stackTop = 0; uint32_t bitBuffer = 0; uint8_t bits = 0; uint16_t blockRemain = 0; bool blocksDone = false;
  auto dataByte = [&]() -> int { if (!blockRemain) { if (blocksDone || cursor_ >= asset_->gifSize) return -1; blockRemain = read8(); ++cursor_; if (!blockRemain) { blocksDone = true; return -1; } } --blockRemain; return read8(); };
  auto nextCodeValue = [&]() -> int { while (bits < codeSize) { const int value = dataByte(); if (value < 0) return -1; bitBuffer |= static_cast<uint32_t>(value) << bits; bits += 8; } const int value = bitBuffer & ((1u << codeSize) - 1); bitBuffer >>= codeSize; bits -= codeSize; return value; };
  uint16_t line[320]{}; uint32_t output = 0; const bool interlaced = packed & 0x40;
  auto drawPixel = [&](uint8_t index) { const uint32_t row = output / width; const uint16_t x = output % width; uint16_t actualRow = row; if (interlaced) { static const uint8_t starts[] = {0, 4, 2, 1}; static const uint8_t steps[] = {8, 8, 4, 2}; uint32_t seen = 0; actualRow = 0; for (uint8_t pass = 0; pass < 4; ++pass) { const uint32_t count = (height > starts[pass]) ? (height - starts[pass] + steps[pass] - 1) / steps[pass] : 0; if (row < seen + count) { actualRow = starts[pass] + static_cast<uint16_t>((row - seen) * steps[pass]); break; } seen += count; } } if (actualRow >= height || top + actualRow >= 170 || left + x >= 320) return; line[left + x] = index < paletteSize ? palette[index] : 0; if (x + 1 == width) sprite.pushImage(0, top + actualRow, 320, 1, line); ++output; };
  while (output < static_cast<uint32_t>(width) * height) {
    int code = nextCodeValue(); if (code < 0) { error_ = "truncated image data"; return false; }
    if (code == clear) { codeSize = minCodeSize + 1; nextCode = end + 1; oldCode = -1; continue; }
    if (code == end) break;
    int inCode = code; if (oldCode < 0) { if (code >= clear) { error_ = "invalid first LZW code"; return false; } first = static_cast<uint8_t>(code); drawPixel(first); oldCode = code; continue; }
    if (code >= nextCode) { if (code != nextCode || stackTop >= sizeof(stack_)) { error_ = "invalid LZW code"; return false; } stack_[stackTop++] = first; code = oldCode; }
    while (code >= clear) { if (code >= 4096 || stackTop >= sizeof(stack_)) { error_ = "invalid LZW dictionary"; return false; } stack_[stackTop++] = suffix_[code]; code = prefix_[code]; }
    first = static_cast<uint8_t>(code); if (stackTop >= sizeof(stack_)) { error_ = "LZW stack overflow"; return false; } stack_[stackTop++] = first;
    while (stackTop) drawPixel(stack_[--stackTop]);
    if (nextCode < 4096) { prefix_[nextCode] = static_cast<uint16_t>(oldCode); suffix_[nextCode] = first; ++nextCode; if (nextCode == (1u << codeSize) && codeSize < 12) ++codeSize; }
    oldCode = inCode;
  }
  while (!blocksDone && dataByte() >= 0) {}
  sprite.pushSprite(0, 0);
  delayMs = delayMs_;
  if (output != static_cast<uint32_t>(width) * height) { error_ = "incomplete image frame"; return false; }
  if (!drawLogged_) { Serial.printf("GIF draw callback first invocation y=0 width=%u\n", width); drawLogged_ = true; }
  width_ = width; height_ = height; error_ = "";
  return true;
}

bool GifDecoder::renderNext(LGFX_Sprite &sprite, uint16_t &delayMs) {
  if (!asset_) return false;
  if (!cursor_) {
    if (read8() != 'G' || pgm_read_byte(asset_->gifData + 1) != 'I' || pgm_read_byte(asset_->gifData + 2) != 'F') { error_ = "invalid GIF signature"; return false; }
    cursor_ = 6; const uint16_t screenW = read16(); const uint16_t screenH = read16(); width_ = screenW; height_ = screenH; const uint8_t packed = read8(); ++cursor_; ++cursor_;
    if (packed & 0x80) { globalPaletteSize_ = 1u << ((packed & 7) + 1); for (uint16_t i = 0; i < globalPaletteSize_; ++i) { const uint8_t r = read8(); ++cursor_; const uint8_t g = read8(); ++cursor_; const uint8_t b = read8(); ++cursor_; globalPalette_[i] = static_cast<uint16_t>(((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)); } }
  }
  while (cursor_ < asset_->gifSize) {
    const uint8_t marker = read8(); ++cursor_;
    if (marker == 0x3B) { resetStream(); return renderNext(sprite, delayMs); }
    if (marker == 0x21) {
      const uint8_t label = read8(); ++cursor_;
      if (label == 0xF9) { const uint8_t size = read8(); ++cursor_; if (size != 4) return false; ++cursor_; delayMs_ = read16(); if (!delayMs_) delayMs_ = 10; ++cursor_; if (!skipSubBlocks()) return false; }
      else if (!skipSubBlocks()) return false;
      continue;
    }
    if (marker == 0x2C) { const bool ok = decodeImage(sprite, delayMs); if (ok) ++frameIndex_; return ok; }
    return false;
  }
  return false;
}

}  // namespace hardware
