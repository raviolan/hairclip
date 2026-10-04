#include "render/symbol_layout.h"
#include "generated/symbol_artwork.h"

namespace render {
namespace {
constexpr uint32_t kSwirl[] = {0x0000, 0x01fc, 0x0004, 0x0004, 0x0004, 0x3fe4, 0x2024, 0x2024, 0x2224, 0x2224, 0x23e4, 0x2004, 0x2004, 0x3ffc, 0x0000, 0x0000};

int32_t scaleSourceMetric(int32_t value, int32_t fontHeight) {
  return value >= 0 ? (value * fontHeight + 30) / 60 : -((-value * fontHeight + 30) / 60);
}

const hairclip::symbols::Artwork &artworkFor(SymbolLayout::Kind kind) {
  switch (kind) {
    case SymbolLayout::Kind::Smile: return hairclip::symbols::kSmile;
    case SymbolLayout::Kind::Frown: return hairclip::symbols::kFrown;
    case SymbolLayout::Kind::Moon: return hairclip::symbols::kMoon;
    case SymbolLayout::Kind::Heart: return hairclip::symbols::kHeart;
    case SymbolLayout::Kind::Star: return hairclip::symbols::kStar;
    case SymbolLayout::Kind::Swirl: break;
    case SymbolLayout::Kind::Text: break;
  }
  return hairclip::symbols::kSmile;
}
}

SymbolLayout::SymbolMetrics SymbolLayout::swirlMetrics() {
  return {16, 16, 130, 2, 0, 80, 8};
}

int32_t SymbolLayout::pixelSize(int32_t fontHeight, const SymbolMetrics &metrics) {
  return min<int32_t>(metrics.maxPixelSize, max<int32_t>(1, fontHeight * metrics.scalePercent / (metrics.bitmapHeight * 100)));
}

int32_t SymbolLayout::symbolAdvance(Kind kind, int32_t fontHeight) {
  if (kind == Kind::Swirl) {
    const SymbolMetrics metrics = swirlMetrics();
    const int32_t glyphWidth = pixelSize(fontHeight, metrics) * metrics.bitmapWidth;
    const int32_t preferredAdvance = (fontHeight * metrics.advancePercent + 50) / 100;
    const int32_t spacing = (fontHeight * metrics.spacingPercent + 99) / 100;
    return max<int32_t>(glyphWidth, preferredAdvance) + spacing;
  }
  return max<int32_t>(1, scaleSourceMetric(artworkFor(kind).advance, fontHeight));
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
    run.advance = run.kind == Kind::Text ? target.textWidth(run.text) : symbolAdvance(run.kind, fontHeight_);
    width_ += run.advance;
  }
  return width_;
}

void SymbolLayout::drawSymbol(lgfx::LovyanGFX &target, Kind kind, int32_t x, int32_t y, int32_t advance, int32_t fontHeight, uint32_t foreground) {
  if (kind == Kind::Swirl) {
    const SymbolMetrics metrics = swirlMetrics();
    const uint32_t *bitmap = kSwirl;
    const int32_t pixel = pixelSize(fontHeight, metrics);
    const int32_t glyphWidth = pixel * metrics.bitmapWidth;
    const int32_t glyphHeight = pixel * metrics.bitmapHeight;
    const int32_t xOffset = (advance - glyphWidth) / 2;
    const int32_t top = y + (fontHeight - glyphHeight) / 2;
    for (uint8_t row = 0; row < metrics.bitmapHeight; ++row)
      for (uint8_t column = 0; column < metrics.bitmapWidth; ++column)
        if (bitmap[row] & (1UL << (metrics.bitmapWidth - 1 - column))) target.fillRect(x + xOffset + column * pixel, top + row * pixel, pixel, pixel, foreground);
    return;
  }

  const hairclip::symbols::Artwork &artwork = artworkFor(kind);
  const int32_t glyphWidth = max<int32_t>(1, scaleSourceMetric(artwork.width, fontHeight));
  const int32_t glyphHeight = max<int32_t>(1, scaleSourceMetric(artwork.height, fontHeight));
  const int32_t left = scaleSourceMetric(artwork.bearingX, fontHeight);
  const int32_t baseline = (fontHeight * artwork.ascent + artwork.lineHeight / 2) / artwork.lineHeight;
  const int32_t top = y + baseline + scaleSourceMetric(artwork.bearingY, fontHeight);
  const uint8_t rowBytes = (artwork.width + 7) / 8;
  for (int32_t row = 0; row < glyphHeight; ++row) {
    const uint8_t sourceRow = (row * artwork.height) / glyphHeight;
    int32_t spanStart = -1;
    for (int32_t column = 0; column <= glyphWidth; ++column) {
      bool ink = false;
      if (column < glyphWidth) {
        const uint8_t sourceColumn = (column * artwork.width) / glyphWidth;
        const uint8_t packed = pgm_read_byte(artwork.mask + sourceRow * rowBytes + sourceColumn / 8);
        ink = packed & (0x80 >> (sourceColumn % 8));
      }
      if (ink && spanStart < 0) spanStart = column;
      else if (!ink && spanStart >= 0) {
        target.fillRect(x + left + spanStart, top + row, column - spanStart, 1, foreground);
        spanStart = -1;
      }
    }
  }
}

void SymbolLayout::draw(lgfx::LovyanGFX &target, int32_t x, int32_t y, uint32_t foreground) const {
  int32_t cursor = x;
  for (uint8_t index = 0; index < runCount_; ++index) {
    const Run &run = runs_[index];
    if (run.kind == Kind::Text) target.drawString(run.text, cursor, y);
    else drawSymbol(target, run.kind, cursor, y, run.advance, fontHeight_, foreground);
    cursor += run.advance;
  }
}

}  // namespace render
