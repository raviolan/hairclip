#pragma once

#include <Arduino.h>
#include <LovyanGFX.hpp>

namespace render {

// ASCII-only Hairclip message layout. The wire representation is intentionally
// limited to the supported shortcodes; no general Unicode glyph fallback exists.
class SymbolLayout {
 public:
  enum class Kind : uint8_t { Text, Swirl, Star, Frown, Moon, Smile, Heart };
  struct Run { Kind kind; String text; int32_t advance; };
  static constexpr uint8_t kMaxRuns = 32;

  void build(const String &message);
  int32_t measure(lgfx::LovyanGFX &target, const lgfx::GFXfont *font);
  void draw(lgfx::LovyanGFX &target, int32_t x, int32_t y, uint32_t foreground) const;
  uint8_t runCount() const { return runCount_; }
  const Run &run(uint8_t index) const { return runs_[index]; }
  int32_t width() const { return width_; }

 private:
  struct SymbolMetrics {
    uint8_t bitmapWidth;
    uint8_t bitmapHeight;
    uint8_t scalePercent;
    uint8_t maxPixelSize;
    int8_t verticalOffsetPercent;
    uint8_t advancePercent;
    uint8_t spacingPercent;
  };

  static Kind shortcodeAt(const String &value, size_t offset, size_t &length);
  static SymbolMetrics swirlMetrics();
  static int32_t pixelSize(int32_t fontHeight, const SymbolMetrics &metrics);
  static int32_t symbolAdvance(Kind kind, int32_t fontHeight);
  static void drawSymbol(lgfx::LovyanGFX &target, Kind kind, int32_t x, int32_t y, int32_t advance, int32_t fontHeight, uint32_t foreground);
  void appendText(char character);
  void appendSymbol(Kind kind);

  Run runs_[kMaxRuns] = {};
  uint8_t runCount_ = 0;
  int32_t width_ = 0;
  int32_t fontHeight_ = 0;
};

}  // namespace render
