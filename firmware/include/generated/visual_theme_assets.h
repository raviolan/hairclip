#pragma once
#include <Arduino.h>
#include <pgmspace.h>
namespace visual_themes {
struct Asset { const char *id; const uint8_t *pixels; const uint16_t *delaysMs; uint16_t frameCount; };
constexpr uint8_t kAssetCount = 11;
extern const char *const kVisualThemeIds[kAssetCount];
extern const uint8_t kVisual_rainbow_land[] PROGMEM;
extern const uint16_t kVisual_rainbow_land_Delays[] PROGMEM;
extern const uint8_t kVisual_pastry_party[] PROGMEM;
extern const uint16_t kVisual_pastry_party_Delays[] PROGMEM;
extern const uint8_t kVisual_glitter_stars[] PROGMEM;
extern const uint16_t kVisual_glitter_stars_Delays[] PROGMEM;
extern const uint8_t kVisual_falling_stars[] PROGMEM;
extern const uint16_t kVisual_falling_stars_Delays[] PROGMEM;
extern const uint8_t kVisual_neon_heart[] PROGMEM;
extern const uint16_t kVisual_neon_heart_Delays[] PROGMEM;
extern const uint8_t kVisual_rainbow_heart[] PROGMEM;
extern const uint16_t kVisual_rainbow_heart_Delays[] PROGMEM;
extern const uint8_t kVisual_pixel_aquarium[] PROGMEM;
extern const uint16_t kVisual_pixel_aquarium_Delays[] PROGMEM;
extern const uint8_t kVisual_cosmic_rainbow[] PROGMEM;
extern const uint16_t kVisual_cosmic_rainbow_Delays[] PROGMEM;
extern const uint8_t kVisual_pastel_flight[] PROGMEM;
extern const uint16_t kVisual_pastel_flight_Delays[] PROGMEM;
extern const uint8_t kVisual_optical_swirl[] PROGMEM;
extern const uint16_t kVisual_optical_swirl_Delays[] PROGMEM;
extern const uint8_t kVisual_neon_spiral[] PROGMEM;
extern const uint16_t kVisual_neon_spiral_Delays[] PROGMEM;
extern const Asset kAssets[kAssetCount];
}
