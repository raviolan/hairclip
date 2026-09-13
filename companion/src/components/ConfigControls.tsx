import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { MAX_MESSAGE_LENGTH, themeIds, type DeviceConfig } from '../device/config';

export function ConfigControls({ config, onChange }: { config: DeviceConfig; onChange: (change: Partial<DeviceConfig>) => void }) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Message</Text>
      <TextInput
        accessibilityLabel="Message"
        maxLength={MAX_MESSAGE_LENGTH}
        multiline
        onChangeText={(message) => onChange({ message })}
        style={styles.input}
        value={config.message}
      />
      <Text style={styles.label}>Theme</Text>
      <View style={styles.themes}>
        {themeIds.map((theme) => (
          <Pressable key={theme} onPress={() => onChange({ theme })} style={[styles.theme, config.theme === theme && styles.themeSelected]}>
            <Text>{theme}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Brightness: {config.brightness}%</Text>
      <View style={styles.brightness}>
        <Pressable accessibilityLabel="Decrease brightness" onPress={() => onChange({ brightness: Math.max(10, config.brightness - 10) })} style={styles.step}><Text>−</Text></Pressable>
        <View style={styles.meter}><View style={[styles.fill, { width: `${config.brightness}%` }]} /></View>
        <Pressable accessibilityLabel="Increase brightness" onPress={() => onChange({ brightness: Math.min(100, config.brightness + 10) })} style={styles.step}><Text>+</Text></Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 9 }, label: { fontSize: 16, fontWeight: '600', color: '#111827' }, input: { minHeight: 76, borderWidth: 1, borderColor: '#9ca3af', borderRadius: 8, padding: 10, backgroundColor: '#fff', textAlignVertical: 'top' }, themes: { flexDirection: 'row', gap: 8 }, theme: { borderWidth: 1, borderColor: '#9ca3af', borderRadius: 7, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#fff' }, themeSelected: { backgroundColor: '#bfdbfe', borderColor: '#2563eb' }, brightness: { flexDirection: 'row', alignItems: 'center', gap: 12 }, step: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#e5e7eb' }, meter: { height: 12, flex: 1, overflow: 'hidden', borderRadius: 6, backgroundColor: '#d1d5db' }, fill: { height: '100%', backgroundColor: '#2563eb' },
});
