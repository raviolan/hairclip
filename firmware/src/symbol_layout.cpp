#include "render/symbol_layout.h"

namespace render {
namespace {
constexpr uint16_t kSwirl[] = {0x1f8, 0x208, 0x5e8, 0x908, 0x978, 0x940, 0x9c0, 0x420, 0x3e0, 0x020, 0x000, 0x000};
constexpr uint16_t kStar[]  = {0x040, 0x040, 0x0e0, 0x0a0, 0x110, 0x208, 0x7fc, 0x208, 0x208, 0x404, 0x802, 0x000};
constexpr uint16_t kFrown[] = {0x1f8, 0x204, 0x402, 0x909, 0x909, 0x801, 0x801, 0x891, 0x861, 0x402, 0x204, 0x1f8};
constexpr uint16_t kMoon[]  = {0x1c0, 0x070, 0x038, 0x018, 0x00c, 0x004, 0x004, 0x00c, 0x018, 0x038, 0x070, 0x1c0};
constexpr uint16_t kSmile[] = {0x1f8, 0x204, 0x402, 0x909, 0x909, 0x801, 0x801, 0x861, 0x891, 0x402, 0x204, 0x1f8};
constexpr uint16_t kHeart[] = {0x198, 0x3fc, 0x7fe, 0xfff, 0xfff, 0xfff, 0x7fe, 0x3fc, 0x1f8, 0x0f0, 0x060, 0x000};
}

SymbolLayout::Kind SymbolLayout::shortcodeAt(const String &value, size_t offset, size_t &length) {
  if (value.startsWith(":swirl:", offset)) { length = 7; return Kind::Swirl; }
  if (value.startsWith(":star:", offset)) { length = 6; return Kind::Star; }
  if (value.startsWith(":frown:", offset)) { length = 7; return Kind::Frown; }
  if (value.startsWith(":moon:", offset)) { length = 6; return Kind::Moon; }
  if (value.startsWith(":smile:", offset)) { length = 7; return Kind::Smile; }
  if (value.startsWith(":heart:", offset)) { length = 7; return Kind::Heart; }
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
  const uint16_t *bitmap = kind == Kind::Swirl ? kSwirl : kind == Kind::Star ? kStar : kind == Kind::Frown ? kFrown : kind == Kind::Moon ? kMoon : kind == Kind::Smile ? kSmile : kHeart;
  const int32_t pixel = max<int32_t>(1, fontHeight / 15);
  const int32_t size = pixel * kBitmapSize;
  const int32_t top = y + (fontHeight - size) / 2;
  for (uint8_t row = 0; row < kBitmapSize; ++row)
    for (uint8_t column = 0; column < kBitmapSize; ++column)
      if (bitmap[row] & (0x800 >> column)) target.fillRect(x + column * pixel, top + row * pixel, pixel, pixel, foreground);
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
