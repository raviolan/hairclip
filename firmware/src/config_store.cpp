#include "device/config_store.h"
#include <ArduinoJson.h>
#include <Preferences.h>

namespace device {

ConfigStore::ConfigStore() : config_(defaultConfig()) {}
void ConfigStore::begin() { Preferences p; if (!p.begin("hairclip", true)) return; String value = p.getString("config", ""); p.end(); DeviceConfig loaded; if (!value.isEmpty() && deserialize(value.c_str(), loaded)) { config_ = loaded; Serial.println("Config restored"); update(config_); } else if (!value.isEmpty()) Serial.println("Config restore fallback"); }

const DeviceConfig &ConfigStore::current() const { return config_; }

bool ConfigStore::update(const DeviceConfig &next) {
  DeviceConfig normalized = next;
  // Keep the legacy field a faithful Swipe alias for older companions.
  normalized.fontSize = normalized.swipeFontSize;
  if (!isValid(normalized)) {
    Serial.println("Config rejected: validation failed");
    return false;
  }
  String json;
  if (!serializeConfig(normalized, json)) { Serial.println("Config rejected: serialization failed"); return false; }
  Preferences p;
  if (!p.begin("hairclip", false)) { Serial.println("Config rejected: preferences open failed"); return false; }
  const size_t written = p.putString("config", json);
  p.end();
  if (written != json.length()) { Serial.println("Config rejected: persistence failed"); return false; }
  config_ = normalized;
  Serial.println("Config persisted");
  return true;
}
bool ConfigStore::serialize(String &out) const { return serializeConfig(config_, out); }
bool ConfigStore::serializeConfig(const DeviceConfig &config, String &out) { JsonDocument d; JsonArray messages=d["messages"].to<JsonArray>(); for(uint8_t i=0;i<config.messageCount;i++) messages.add(config.messages[i]); d["activeMessageIndex"]=config.activeMessageIndex; d["theme"]=config.theme; JsonArray quick=d["quickThemeRotation"].to<JsonArray>(); for(uint8_t i=0;i<config.quickThemeCount;i++) quick.add(config.quickThemeRotation[i]); d["brightness"]=config.brightness; d["orientation"]=config.orientation==Orientation::PlugFacingLeft?"plugFacingLeft":"plugFacingRight"; d["displayMode"]=config.displayMode==DisplayMode::Blink?"blink":"ticker"; d["tickerSpeed"]=config.tickerSpeed; d["fontSize"]=static_cast<uint8_t>(config.fontSize); d["swipeFontSize"]=static_cast<uint8_t>(config.swipeFontSize); d["flashFontSize"]=static_cast<uint8_t>(config.flashFontSize); d["flashSpeed"]=config.flashSpeed; d["flashType"]=config.flashType==FlashType::Color?"color":"text"; d["textFlashMode"]=config.textFlashMode==TextFlashMode::Brainwash?"brainwash":"fullFrontal"; d["flashColorA"]=config.flashColorA; d["flashColorB"]=config.flashColorB; d["contentMode"]=config.contentMode==ContentMode::VisualTheme?"visualTheme":"text"; d["activeVisualTheme"]=config.activeVisualTheme; JsonArray visual=d["visualThemeRotation"].to<JsonArray>(); for(uint8_t i=0;i<config.visualThemeCount;i++) visual.add(config.visualThemeRotation[i]); return serializeJson(d,out)>0 && out.length()<=1200; }
bool ConfigStore::deserialize(const char *json, DeviceConfig &c) { JsonDocument d; if(deserializeJson(d,json)) return false; JsonArray m=d["messages"].as<JsonArray>(); JsonArray q=d["quickThemeRotation"].as<JsonArray>(); if(m.isNull()||q.isNull()||m.size()>kMaxMessages||q.size()>kQuickThemeRotationCapacity) return false; c={}; c.messageCount=m.size(); c.quickThemeCount=q.size(); for(uint8_t i=0;i<c.messageCount;i++) { if(!m[i].is<const char*>())return false; c.messages[i]=m[i].as<const char*>(); } for(uint8_t i=0;i<c.quickThemeCount;i++) { if(!q[i].is<const char*>())return false; c.quickThemeRotation[i]=q[i].as<const char*>(); } c.activeMessageIndex=d["activeMessageIndex"]|255; c.theme=d["theme"]|""; c.brightness=d["brightness"]|0; c.tickerSpeed=d["tickerSpeed"]|255; c.orientation=String(d["orientation"]|"")=="plugFacingLeft"?Orientation::PlugFacingLeft:Orientation::PlugFacingRight; c.displayMode=String(d["displayMode"]|"")=="blink"?DisplayMode::Blink:DisplayMode::Ticker; uint8_t legacyFont=d["fontSize"]|0; c.swipeFontSize=static_cast<FontSize>(d["swipeFontSize"]|legacyFont); c.fontSize=c.swipeFontSize; c.flashFontSize=static_cast<FontSize>(d["flashFontSize"]|legacyFont); c.flashSpeed=d["flashSpeed"]|c.tickerSpeed; const String flashType=d["flashType"]|""; if(flashType.isEmpty()||flashType=="text") c.flashType=FlashType::Text; else if(flashType=="color") c.flashType=FlashType::Color; else return false; const String textFlashMode=d["textFlashMode"]|""; c.textFlashMode=textFlashMode=="brainwash"?TextFlashMode::Brainwash:TextFlashMode::FullFrontal; c.flashColorA=d["flashColorA"]|"BOOBZ"; c.flashColorB=d["flashColorB"]|"BEST FRIENDS 4EVER"; const String contentMode=d["contentMode"]|""; c.contentMode=contentMode.isEmpty()||contentMode=="text"?ContentMode::Text:contentMode=="visualTheme"?ContentMode::VisualTheme:ContentMode::Text; JsonArray visual=d["visualThemeRotation"].as<JsonArray>(); if(!visual.isNull() && visual.size()>kVisualThemeCount)return false; if(visual.isNull()){c.visualThemeCount=1;c.visualThemeRotation[0]=kVisualThemeIds[0];} else {c.visualThemeCount=visual.size();for(uint8_t i=0;i<c.visualThemeCount;i++){if(!visual[i].is<const char*>())return false;c.visualThemeRotation[i]=visual[i].as<const char*>();}} c.activeVisualTheme=d["activeVisualTheme"]|"";
  DeviceConfig normalized = c;
  c.visualThemeCount = 0;
  for (uint8_t i = 0; i < normalized.visualThemeCount && c.visualThemeCount < kVisualThemeCount; ++i) {
    if (!isValidVisualTheme(normalized.visualThemeRotation[i])) continue;
    bool duplicate = false; for (uint8_t j = 0; j < c.visualThemeCount; ++j) if (c.visualThemeRotation[j] == normalized.visualThemeRotation[i]) duplicate = true;
    if (!duplicate) c.visualThemeRotation[c.visualThemeCount++] = normalized.visualThemeRotation[i];
  }
  if (!c.visualThemeCount) c.visualThemeRotation[c.visualThemeCount++] = kVisualThemeIds[0];
  if (!isValidVisualTheme(c.activeVisualTheme)) c.activeVisualTheme = c.visualThemeRotation[0];
  bool activeIncluded = false; for (uint8_t i = 0; i < c.visualThemeCount; ++i) if (c.visualThemeRotation[i] == c.activeVisualTheme) activeIncluded = true;
  if (!activeIncluded) c.activeVisualTheme = c.visualThemeRotation[0];
  return isValid(c); }

}  // namespace device
