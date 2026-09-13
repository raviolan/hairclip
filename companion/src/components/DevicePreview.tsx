import { StyleSheet, Text, View } from 'react-native';

import type { DeviceConfig, ThemeId } from '../device/config';

export const DEVICE_SCREEN_WIDTH = 320;
export const DEVICE_SCREEN_HEIGHT = 170;

const themes: Record<ThemeId, { background: string; foreground: string }> = {
  ocean: { background: '#075985', foreground: '#ecfeff' },
  sunset: { background: '#9a3412', foreground: '#fff7ed' },
  mono: { background: '#262626', foreground: '#f5f5f5' },
};

export function DevicePreview({ config }: { config: DeviceConfig }) {
  const theme = themes[config.theme] ?? themes.ocean;
  const dimOpacity = (100 - config.brightness) / 100;

  return (
    <View style={styles.frame}>
      <View style={[styles.screen, { backgroundColor: theme.background }]}> 
        <Text style={[styles.label, { color: theme.foreground }]}>Hairclip</Text>
        <Text style={[styles.message, { color: theme.foreground }]} numberOfLines={3}>
          {config.message || '…'}
        </Text>
        <View pointerEvents="none" style={[styles.dim, { opacity: dimOpacity }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', maxWidth: 640, alignSelf: 'center', borderRadius: 14, padding: 8, backgroundColor: '#1f2937' },
  screen: { aspectRatio: DEVICE_SCREEN_WIDTH / DEVICE_SCREEN_HEIGHT, borderRadius: 8, overflow: 'hidden', padding: '7%', justifyContent: 'space-between' },
  label: { fontSize: 14, fontWeight: '600' },
  message: { fontSize: 25, fontWeight: '700' },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000' },
});
