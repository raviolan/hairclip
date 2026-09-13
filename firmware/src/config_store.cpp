#include "device/config_store.h"
#include <ArduinoJson.h>
#include <Preferences.h>

namespace device {

ConfigStore::ConfigStore() : config_(defaultConfig()) {}
void ConfigStore::begin() { Preferences p; if (!p.begin("hairclip", true)) return; String value = p.getString("config", ""); p.end(); DeviceConfig loaded; if (!value.isEmpty() && deserialize(value.c_str(), loaded)) { config_ = loaded; Serial.println("Config restored"); } else if (!value.isEmpty()) Serial.println("Config restore fallback"); }

const DeviceConfig &ConfigStore::current() const { return config_; }

bool ConfigStore::update(const DeviceConfig &next) {
  DeviceConfig normalized = next;
  // Keep the legacy field a faithful Swipe alias for older companions.
  normalized.fontSize = normalized.swipeFontSize;
  if (!isValid(normalized)) {
    return false;
  }
  config_ = normalized;
  String json; if (serialize(json)) { Preferences p; if (p.begin("hairclip", false)) { p.putString("config", json); p.end(); } else Serial.println("Config save failed"); }
  return true;
}
bool ConfigStore::serialize(String &out) const { JsonDocument d; JsonArray messages=d["messages"].to<JsonArray>(); for(uint8_t i=0;i<config_.messageCount;i++) messages.add(config_.messages[i]); d["activeMessageIndex"]=config_.activeMessageIndex; d["theme"]=config_.theme; JsonArray quick=d["quickThemeRotation"].to<JsonArray>(); for(uint8_t i=0;i<config_.quickThemeCount;i++) quick.add(config_.quickThemeRotation[i]); d["brightness"]=config_.brightness; d["orientation"]=config_.orientation==Orientation::PlugFacingLeft?"plugFacingLeft":"plugFacingRight"; d["displayMode"]=config_.displayMode==DisplayMode::Blink?"blink":"ticker"; d["tickerSpeed"]=config_.tickerSpeed; d["fontSize"]=static_cast<uint8_t>(config_.fontSize); d["swipeFontSize"]=static_cast<uint8_t>(config_.swipeFontSize); d["flashFontSize"]=static_cast<uint8_t>(config_.flashFontSize); d["flashSpeed"]=config_.flashSpeed; return serializeJson(d,out)>0 && out.length()<=1200; }
bool ConfigStore::deserialize(const char *json, DeviceConfig &c) { JsonDocument d; if(deserializeJson(d,json)) return false; JsonArray m=d["messages"].as<JsonArray>(); JsonArray q=d["quickThemeRotation"].as<JsonArray>(); if(m.isNull()||q.isNull()||m.size()>kMaxMessages||q.size()>kMaxQuickThemes) return false; c={}; c.messageCount=m.size(); c.quickThemeCount=q.size(); for(uint8_t i=0;i<c.messageCount;i++) { if(!m[i].is<const char*>())return false; c.messages[i]=m[i].as<const char*>(); } for(uint8_t i=0;i<c.quickThemeCount;i++) { if(!q[i].is<const char*>())return false; c.quickThemeRotation[i]=q[i].as<const char*>(); } c.activeMessageIndex=d["activeMessageIndex"]|255; c.theme=d["theme"]|""; c.brightness=d["brightness"]|0; c.tickerSpeed=d["tickerSpeed"]|255; c.orientation=String(d["orientation"]|"")=="plugFacingLeft"?Orientation::PlugFacingLeft:Orientation::PlugFacingRight; c.displayMode=String(d["displayMode"]|"")=="blink"?DisplayMode::Blink:DisplayMode::Ticker; uint8_t legacyFont=d["fontSize"]|0; c.swipeFontSize=static_cast<FontSize>(d["swipeFontSize"]|legacyFont); c.fontSize=c.swipeFontSize; c.flashFontSize=static_cast<FontSize>(d["flashFontSize"]|legacyFont); c.flashSpeed=d["flashSpeed"]|c.tickerSpeed; return isValid(c); }

}  // namespace device
