import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useFonts } from 'expo-font';
import { activeFontSize, flashIntervalMs, themeColors, tickerPixelsPerSecond, type DeviceConfig } from '../device/config';

export const DEVICE_SCREEN_WIDTH = 320, DEVICE_SCREEN_HEIGHT = 170;

export function DevicePreview({ config }: { config: DeviceConfig }) {
  const [loaded] = useFonts({ PressStart2P: require('../../../assets/fonts/PressStart2P-Regular.ttf') });
  const [width, setWidth] = useState(320);
  const [textWidth, setTextWidth] = useState(0);
  const [visible, setVisible] = useState(true);
  const progress = useRef(new Animated.Value(0)).current;
  const textWidthRef = useRef(0);
  const message = config.messages[config.activeMessageIndex] || '-';
  const fontSize = activeFontSize(config);

  // Message changes deliberately do not participate in either animation lifecycle.
  useEffect(() => {
    setVisible(true);
    if (config.displayMode !== 'blink') return;
    const id = setInterval(() => setVisible((current) => !current), flashIntervalMs(config.flashSpeed));
    return () => clearInterval(id);
  }, [config.displayMode, config.flashSpeed, fontSize]);

  useEffect(() => {
    progress.stopAnimation();
    progress.setValue(0);
    if (!loaded || config.displayMode !== 'ticker') return;
    const duration = Math.max(1000, ((width + textWidthRef.current) / tickerPixelsPerSecond(config.tickerSpeed)) * 1000);
    const animation = Animated.loop(Animated.timing(progress, { toValue: 1, duration, useNativeDriver: true }));
    animation.start();
    return () => animation.stop();
  }, [loaded, width, fontSize, config.tickerSpeed, config.displayMode, progress]);

  const x = progress.interpolate({ inputRange: [0, 1], outputRange: [width, -textWidth] });
  return <View style={styles.frame}>
    <Text style={styles.connector}>{config.orientation === 'plugFacingRight' ? 'USB-C →' : '← USB-C'}</Text>
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={[styles.screen, { backgroundColor: themeColors[config.theme] }]}>
      {loaded && config.displayMode === 'ticker' && <Animated.Text numberOfLines={1} onLayout={(event) => { const next = event.nativeEvent.layout.width; textWidthRef.current = next; setTextWidth(next); }} style={[styles.message, { fontSize, transform: [{ translateX: x }] }]}>{message}</Animated.Text>}
      {loaded && config.displayMode === 'blink' && visible && <Text style={[styles.message, styles.blink, { fontSize }]}>{message}</Text>}
      <View pointerEvents="none" style={[styles.dim, { opacity: (100 - config.brightness) / 100 }]} />
    </View>
  </View>;
}

const styles = StyleSheet.create({ frame: { width: '100%', maxWidth: 640, alignSelf: 'center', borderRadius: 14, padding: 8, backgroundColor: '#1f2937' }, connector: { alignSelf: 'flex-end', padding: 2, backgroundColor: '#d1d5db' }, screen: { width: '100%', aspectRatio: DEVICE_SCREEN_WIDTH / DEVICE_SCREEN_HEIGHT, overflow: 'hidden', justifyContent: 'center' }, message: { position: 'absolute', color: '#000', fontFamily: 'PressStart2P', includeFontPadding: false }, blink: { left: 8, right: 8, textAlign: 'center', lineHeight: 42 }, dim: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000' } });
