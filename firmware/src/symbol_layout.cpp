#include "render/symbol_layout.h"

namespace render {
namespace {
constexpr uint8_t kHeart[] = {0x66, 0xff, 0xff, 0xff, 0x7e, 0x3c, 0x18, 0x00};
constexpr uint8_t kFace[]  = {0x3c, 0x42, 0xa5, 0x81, 0xa5, 0x99, 0x42, 0x3c};
constexpr uint8_t kSwirl[] = {0x18, 0x24, 0x5a, 0xa5, 0xa5, 0x5a, 0x24, 0x18};
}

SymbolLayout::Kind SymbolLayout::shortcodeAt(const String &value, size_t offset, size_t &length) {
  if (value.startsWith(":swirl:", offset)) { length = 7; return Kind::Swirl; }
  if (value.startsWith(":heart:", offset)) { length = 7; return Kind::Heart; }
  if (value.startsWith(":face:", offset)) { length = 6; return Kind::Face; }
  length = 0; return Kind::Text;
}

void SymbolLayout::appendText(char character) {
  if (runCount_ && runs_[runCount_ - 1].kind == Kind::Text) { runs_[runCount_ - 1].text += character; return; }
  if (runCount_ >= kMaxRuns) return;
  runs_[runCount_++] = {Kind::Text, String(character), 0};
}

void SymbolLayout::appendSymbol(Kind kind) {
  if (runCount_ < kMaxRuns) runs_[runCount_++] = {kind, "", 0};
}

void SymbolLayout::build(const String &message) {
  runCount_ = 0; width_ = 0;
  for (size_t index = 0; index < message.length();) {
    size_t shortcodeLength = 0;
    const Kind symbol = shortcodeAt(message, index, shortcodeLength);
    if (shortcodeLength) { appendSymbol(symbol); index += shortcodeLength; continue; }
    const uint8_t byte = static_cast<uint8_t>(message[index]);
    // Preserve the existing curly-apostrophe normalization and only accept
    // Latin-1 bytes backed by the generated Press Start font.
    if (byte == 0xe2 && index + 2 < message.length() && static_cast<uint8_t>(message[index + 1]) == 0x80 &&
        (static_cast<uint8_t>(message[index + 2]) == 0x98 || static_cast<uint8_t>(message[index + 2]) == 0x99)) {
      appendText('\''); index += 3; continue;
    }
    if (byte >= 0x20 && byte <= 0xf6) appendText(static_cast<char>(byte));
    else appendText('?');
    ++index;
  }
}

int32_t SymbolLayout::measure(lgfx::LovyanGFX &target, const lgfx::GFXfont *font) {
  target.setFont(font);
  fontHeight_ = target.fontHeight(); width_ = 0;
  for (uint8_t index = 0; index < runCount_; ++index) {
    Run &run = runs_[index];
    run.advance = run.kind == Kind::Text ? target.textWidth(run.text) : symbolAdvance(fontHeight_);
    width_ += run.advance;
  }
  return width_;
}

void SymbolLayout::drawSymbol(lgfx::LovyanGFX &target, Kind kind, int32_t x, int32_t y, int32_t fontHeight, uint32_t foreground) {
  const uint8_t *bitmap = kind == Kind::Heart ? kHeart : kind == Kind::Face ? kFace : kSwirl;
  const int32_t pixel = max<int32_t>(1, fontHeight / 10);
  const int32_t size = pixel * 8;
  const int32_t top = y + (fontHeight - size) / 2;
  for (uint8_t row = 0; row < 8; ++row)
    for (uint8_t column = 0; column < 8; ++column)
      if (bitmap[row] & (0x80 >> column)) target.fillRect(x + column * pixel, top + row * pixel, pixel, pixel, foreground);
}

void SymbolLayout::draw(lgfx::LovyanGFX &target, int32_t x, int32_t y, uint32_t foreground) const {
  int32_t cursor = x;
  for (uint8_t index = 0; index < runCount_; ++index) {
    const Run &run = runs_[index];
    if (run.kind == Kind::Text) target.drawString(run.text, cursor, y);
    else drawSymbol(target, run.kind, cursor, y, fontHeight_, foreground);
    cursor += run.advance;
  }
}

}  // namespace render
