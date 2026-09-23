#pragma once
#include <Arduino.h>
#include <pgmspace.h>
namespace visual_themes {
struct Asset { const char *id; const uint8_t *gifData; uint32_t gifSize; uint16_t width; uint16_t height; uint16_t frameCount; };
constexpr uint8_t kAssetCount = 22;
extern const char *const kVisualThemeIds[kAssetCount];
extern const uint32_t kVisual_aquarium[] PROGMEM;
extern const uint32_t kVisual_cosmic_rainbow[] PROGMEM;
extern const uint32_t kVisual_falling_stars[] PROGMEM;
extern const uint32_t kVisual_fishy_kiss[] PROGMEM;
extern const uint32_t kVisual_flying_hearts[] PROGMEM;
extern const uint32_t kVisual_glitter_stars[] PROGMEM;
extern const uint32_t kVisual_glittertrip[] PROGMEM;
extern const uint32_t kVisual_hearts[] PROGMEM;
extern const uint32_t kVisual_ily[] PROGMEM;
extern const uint32_t kVisual_neon_heart[] PROGMEM;
extern const uint32_t kVisual_neon_spiral[] PROGMEM;
extern const uint32_t kVisual_optical_swirl[] PROGMEM;
extern const uint32_t kVisual_pacman[] PROGMEM;
extern const uint32_t kVisual_pastel_flight[] PROGMEM;
extern const uint32_t kVisual_pastry_party[] PROGMEM;
extern const uint32_t kVisual_pixel_aquarium[] PROGMEM;
extern const uint32_t kVisual_rainbow_heart[] PROGMEM;
extern const uint32_t kVisual_rainbow_land[] PROGMEM;
extern const uint32_t kVisual_sunny_day[] PROGMEM;
extern const uint32_t kVisual_surveillance[] PROGMEM;
extern const uint32_t kVisual_tripping[] PROGMEM;
extern const uint32_t kVisual_unicorn[] PROGMEM;
extern const Asset kAssets[kAssetCount];
}
