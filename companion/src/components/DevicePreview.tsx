import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useFonts } from 'expo-font';
import { activeFontSize, flashIntervalMs, tickerPixelsPerSecond, type DeviceConfig, type ThemeId } from '../device/config';
import { visualThemeAssets } from '../device/generated/visualThemeCatalog';

export const DEVICE_SCREEN_WIDTH = 320, DEVICE_SCREEN_HEIGHT = 170;
// Keep preview motion quantized like BoardRuntime::tick(), rather than smoothly
// interpolating between frames in a way the physical LCD never does.
const PREVIEW_TICKER_CADENCE_MS = 33;

// This affects only the simulator's emissive LCD approximation. Device colors,
// theme IDs, persisted configuration, and BLE payloads remain untouched.
const previewThemeColors: Record<ThemeId, string> = { GASLIGHT: '#F2E51E', BADDIE: '#C8F31A', 'BEST FRIENDS 4EVER': '#CFFFF0', CASH$FLOW: '#D084FF', BOOBZ: '#E01868', 'IDK IT WAS JUST CUTE': '#42DFFF', 'PRINCESS TOADSTOOL': '#FF7AA8', PEACH: '#FFD0EC' };

function FlashMessage({ message, fontSize, lineHeight, maxLines, width }: { message: string; fontSize: number; lineHeight: number; maxLines: number; width: number }) {
  const tokens = useMemo(() => message.match(/\S+|\s+/g) ?? [], [message]);
  const [tokenWidths, setTokenWidths] = useState<Record<number, number>>({});
  useEffect(() => setTokenWidths({}), [message, fontSize]);
  const measured = tokens.every((_, index) => tokenWidths[index] !== undefined);
  const lines = useMemo(() => {
    if (!measured) return [] as string[];
    const next: string[] = []; let line = ''; let lineWidth = 0;
    tokens.forEach((token, index) => {
      const tokenWidth = tokenWidths[index];
      if (/^\s+$/.test(token) && !line) return;
      if (!/^\s+$/.test(token) && line.trim() && lineWidth + tokenWidth > width) {
        next.push(line.trimEnd()); line = token; lineWidth = tokenWidth;
      } else { line += token; lineWidth += tokenWidth; }
    });
    if (line) next.push(line.trimEnd());
    return next;
  }, [measured, tokenWidths, tokens, width]);
  return <View style={styles.flashArea}>
    <View pointerEvents="none" style={styles.flashMeasurement}>{tokens.map((token, index) => <Text key={index} onLayout={(event) => { const next = event.nativeEvent.layout.width; if (tokenWidths[index] !== next) setTokenWidths((current) => current[index] === next ? current : { ...current, [index]: next }); }} style={[styles.flashMeasureText, { fontSize }]}>{token}</Text>)}</View>
    <View style={[styles.flashViewport, { maxHeight: maxLines * lineHeight }]}>{lines.map((line, index) => <Text key={index} style={[styles.flash, { fontSize, lineHeight }]}>{line}</Text>)}</View>
  </View>;
}

export function DevicePreview({ config }: { config: DeviceConfig }) {
  const [loaded] = useFonts({ PressStart2P: require('../../../assets/fonts/PressStart2P-Regular.ttf') });
  const [width, setWidth] = useState(DEVICE_SCREEN_WIDTH);
  const [textWidth, setTextWidth] = useState(0);
  const [visible, setVisible] = useState(true);
  const [tickerX, setTickerX] = useState(DEVICE_SCREEN_WIDTH);
  const tickerXRef = useRef(DEVICE_SCREEN_WIDTH);
  const tickerTextWidthRef = useRef(0);
  const lastTickerTickAtRef = useRef(0);
  const message = config.messages[config.activeMessageIndex] ?? '';
  const fontSize = activeFontSize(config);
  const scale = width / DEVICE_SCREEN_WIDTH;
  const renderFontSize = fontSize * scale;
  // Generated LovyanGFX headers use the requested point size as fontHeight.
  const flashLineHeight = Math.ceil(renderFontSize);
  const flashMaxLines = Math.max(1, Math.floor((DEVICE_SCREEN_HEIGHT * scale) / flashLineHeight));

  // Text changes deliberately do not participate in either animation lifecycle.
  useEffect(() => {
    setVisible(true);
    if (config.contentMode !== 'text' || config.displayMode !== 'blink') return;
    const id = setInterval(() => setVisible((current) => !current), flashIntervalMs(config.flashSpeed));
    return () => clearInterval(id);
  }, [config.contentMode, config.displayMode, config.flashSpeed, fontSize, config.flashType, config.flashColorA, config.flashColorB]);

  useEffect(() => {
    const reset = () => {
      tickerXRef.current = DEVICE_SCREEN_WIDTH;
      lastTickerTickAtRef.current = Date.now();
      setTickerX(DEVICE_SCREEN_WIDTH);
    };
    reset();
    if (!loaded || config.contentMode !== 'text' || config.displayMode !== 'ticker') return;
    const pixelsPerSecond = tickerPixelsPerSecond(config.tickerSpeed);
    const tick = () => {
      const now = Date.now();
      const elapsedMilliseconds = now - lastTickerTickAtRef.current;
      lastTickerTickAtRef.current = now;
      // Number retains the fractional position, equivalent to the device's Q16
      // accumulator. Coordinates stay logical until the render transform below.
      let next = tickerXRef.current - pixelsPerSecond * elapsedMilliseconds / 1000;
      if (next + tickerTextWidthRef.current < 0) next = DEVICE_SCREEN_WIDTH;
      tickerXRef.current = next;
      setTickerX(next);
    };
    const interval = setInterval(tick, PREVIEW_TICKER_CADENCE_MS);
    return () => clearInterval(interval);
  // Message text is intentionally excluded: typing must not restart the ticker.
  }, [loaded, width, config.contentMode, config.activeMessageIndex, config.displayMode, config.tickerSpeed, config.swipeFontSize, config.orientation]);
  const screenColor = config.displayMode === 'blink' && config.flashType === 'color'
    ? previewThemeColors[visible ? config.flashColorA : config.flashColorB]
    : previewThemeColors[config.theme];
  return <View style={styles.frame}>
    <Text style={styles.connector}>{config.orientation === 'plugFacingRight' ? 'USB-C →' : '← USB-C'}</Text>
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={[styles.screen, { backgroundColor: screenColor }]}>
      {loaded && config.contentMode === 'text' && config.displayMode === 'ticker' && <><View pointerEvents="none" style={styles.swipeMeasurement}><Text onTextLayout={(event) => { const next = event.nativeEvent.lines[0]?.width ?? 0; if (next && Math.abs(next - textWidth) > 0.5) { tickerTextWidthRef.current = next / scale; setTextWidth(next); } }} style={[styles.swipeText, { fontSize: renderFontSize }]}>{message}</Text></View><View style={[styles.swipeTrack, { width: textWidth || 10000, transform: [{ translateX: tickerX * scale }, { translateY: -renderFontSize / 2 }] }]}><Text style={[styles.swipeText, { width: textWidth || 10000, fontSize: renderFontSize }]}>{message}</Text></View></>}
      {loaded && config.contentMode === 'text' && config.displayMode === 'blink' && config.flashType === 'text' && visible && <FlashMessage key={`${message}:${renderFontSize}`} message={message} fontSize={renderFontSize} lineHeight={flashLineHeight} maxLines={flashMaxLines} width={width} />}
      {loaded && config.contentMode === 'visualTheme' && <Image source={visualThemeAssets[config.activeVisualTheme]} resizeMode="contain" style={styles.visualTheme} />}
      <View pointerEvents="none" style={[styles.dim, { opacity: Math.pow((100 - config.brightness) / 100, 1.7) }]} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  frame: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 7, padding: 12, borderRadius: 28, backgroundColor: '#20242b', borderWidth: 1, borderColor: '#3f4650', shadowColor: '#111827', shadowOpacity: .24, shadowRadius: 16, shadowOffset: { width: 0, height: 9 }, elevation: 7 }, connector: { alignSelf: 'flex-end', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', backgroundColor: '#d6d3d1', color: '#374151', fontSize: 11, fontWeight: '700' },
  screen: { width: '100%', aspectRatio: DEVICE_SCREEN_WIDTH / DEVICE_SCREEN_HEIGHT, overflow: 'hidden', borderRadius: 16, borderWidth: 2, borderColor: '#111827' },
  // The off-screen 10,000px lane yields the native font's full one-line width.
  // The visible node receives that exact width, never the screen's width.
  swipeMeasurement: { position: 'absolute', left: -10000, width: 10000, opacity: 0 }, swipeTrack: { position: 'absolute', top: '50%', alignSelf: 'flex-start', flexShrink: 0 }, swipeText: { color: '#000', fontFamily: 'PressStart2P', includeFontPadding: false, alignSelf: 'flex-start', flexShrink: 0, flexWrap: 'nowrap' }, visualTheme: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  flashArea: { ...StyleSheet.absoluteFillObject, justifyContent: 'center' }, flashMeasurement: { position: 'absolute', left: -10000, width: 10000, opacity: 0, flexDirection: 'row' }, flashMeasureText: { color: '#000', fontFamily: 'PressStart2P', includeFontPadding: false, flexShrink: 0 }, flashViewport: { overflow: 'hidden' },
  // Individual token measurements use the bundled Press Start 2P font. Lines are
  // assembled at word boundaries, mirroring the firmware's measured-width policy.
  flash: { color: '#000', fontFamily: 'PressStart2P', includeFontPadding: false, textAlign: 'center', width: '100%' },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000' },
});
