import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { activeFontSize, flashIntervalMs, tickerPixelsPerSecond, type DeviceConfig, type ThemeId } from '../device/config';
import { tokenizeHairclipMessage, type SymbolShortcode } from '../device/symbols';
import { visualThemeAssets } from '../device/generated/visualThemeCatalog';
import { symbolArtwork } from '../device/generated/symbolArtwork';

export const DEVICE_SCREEN_WIDTH = 320, DEVICE_SCREEN_HEIGHT = 170;
// Keep preview motion quantized like BoardRuntime::tick(), rather than smoothly
// interpolating between frames in a way the physical LCD never does.
const PREVIEW_TICKER_CADENCE_MS = 33;
const webNoWrap = { whiteSpace: 'pre' } as unknown as TextStyle;

// This affects only the simulator's emissive LCD approximation. Device colors,
// theme IDs, persisted configuration, and BLE payloads remain untouched.
const previewThemeColors: Record<ThemeId, string> = { GASLIGHT: '#F2E51E', BADDIE: '#C8F31A', 'BEST FRIENDS 4EVER': '#CFFFF0', CASH$FLOW: '#D084FF', BOOBZ: '#E01868', 'IDK IT WAS JUST CUTE': '#42DFFF', 'PRINCESS TOADSTOOL': '#FF7AA8', PEACH: '#FFD0EC' };

const SWIRL_BITMAP_SIZE = 16;
const SWIRL_METRICS = { bitmapWidth: 16, bitmapHeight: 16, scalePercent: 130, maxPixelSize: 2, verticalOffsetPercent: 0, advancePercent: 80, spacingPercent: 8 };
const swirlPixels = [0x0000, 0x01fc, 0x0004, 0x0004, 0x0004, 0x3fe4, 0x2024, 0x2024, 0x2224, 0x2224, 0x23e4, 0x2004, 0x2004, 0x3ffc, 0x0000, 0x0000];

function PixelSymbol({ symbol, size }: { symbol: SymbolShortcode; size: number }) {
  if (symbol === ':swirl:') {
    const metrics = SWIRL_METRICS;
    const dot = Math.min(metrics.maxPixelSize, Math.max(1, Math.floor(size * metrics.scalePercent / (metrics.bitmapHeight * 100))));
    const glyphWidth = dot * metrics.bitmapWidth;
    const glyphHeight = dot * metrics.bitmapHeight;
    const spacing = Math.ceil(size * metrics.spacingPercent / 100);
    const advance = Math.max(glyphWidth, Math.round(size * metrics.advancePercent / 100)) + spacing;
    const horizontalOffset = Math.floor((advance - glyphWidth) / 2);
    const top = Math.floor((size - glyphHeight) / 2);
    return <View accessibilityLabel="swirl symbol" style={{ width: advance, height: size, position: 'relative', flexShrink: 0 }}><View style={{ position: 'absolute', left: horizontalOffset, top, width: glyphWidth, height: glyphHeight, flexWrap: 'wrap', flexDirection: 'row' }}>{swirlPixels.flatMap((row, y) => Array.from({ length: SWIRL_BITMAP_SIZE }, (_, x) => <View key={`${x}:${y}`} style={{ width: dot, height: dot, backgroundColor: row & (1 << (metrics.bitmapWidth - 1 - x)) ? '#000' : 'transparent' }} />))}</View></View>;
  }
  const artwork = symbolArtwork[symbol];
  const scale = size / 60;
  const glyphWidth = Math.max(1, Math.round(artwork.width * scale));
  const glyphHeight = Math.max(1, Math.round(artwork.height * scale));
  const advance = Math.max(1, Math.round(artwork.advance * scale));
  const left = Math.round(artwork.bearingX * scale);
  const baseline = Math.round(size * artwork.ascent / artwork.lineHeight);
  const top = baseline + Math.round(artwork.bearingY * scale);
  return <View accessibilityLabel={`${symbol.slice(1, -1)} symbol`} style={{ width: advance, height: size, position: 'relative', flexShrink: 0 }}><Image source={artwork.image} resizeMode="stretch" style={{ position: 'absolute', left, top, width: glyphWidth, height: glyphHeight }} /></View>;
}

function SymbolRuns({ message, fontSize }: { message: string; fontSize: number }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 0 }}>{tokenizeHairclipMessage(message).map((token, index) => token.kind === 'text'
    ? <Text key={index} style={[styles.swipeText, Platform.OS === 'web' ? webNoWrap : undefined, { fontSize }]}>{token.value}</Text>
    : <PixelSymbol key={index} symbol={token.value} size={fontSize} />)}</View>;
}

function WordRuns({ word, fontSize }: { word: string; fontSize: number }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 0 }}>
    {tokenizeHairclipMessage(word).map((token, index) => token.kind === 'text'
      ? <Text key={index} style={[styles.swipeText, Platform.OS === 'web' ? webNoWrap : undefined, { fontSize }]}>{token.value}</Text>
      : <PixelSymbol key={index} symbol={token.value} size={fontSize} />)}
  </View>;
}

function FlashMessage({ message, fontSize, lineHeight, maxLines, width }: { message: string; fontSize: number; lineHeight: number; maxLines: number; width: number }) {
  const tokens = useMemo(() => message.match(/\S+/g) ?? [], [message]);
  const [tokenWidths, setTokenWidths] = useState<Record<number, number>>({});
  const [spaceWidth, setSpaceWidth] = useState(0);
  useEffect(() => setTokenWidths({}), [message, fontSize]);
  const measured = tokens.every((_, index) => tokenWidths[index] !== undefined) && spaceWidth > 0;
  const lines = useMemo(() => {
    if (!measured) return [] as string[][];
    const next: string[][] = []; let line: string[] = []; let lineWidth = 0;
    tokens.forEach((token, index) => {
      const tokenWidth = tokenWidths[index];
      if (line.length && lineWidth + spaceWidth + tokenWidth > width) {
        next.push(line); line = [token]; lineWidth = tokenWidth;
      } else {
        line.push(token); lineWidth += (line.length > 1 ? spaceWidth : 0) + tokenWidth;
      }
    });
    if (line.length) next.push(line);
    return next;
  }, [measured, spaceWidth, tokenWidths, tokens, width]);
  return <View style={styles.flashArea}>
    <View pointerEvents="none" style={styles.flashMeasurement}>{tokens.map((token, index) => <View key={index} onLayout={(event) => { const next = event.nativeEvent.layout.width; if (tokenWidths[index] !== next) setTokenWidths((current) => current[index] === next ? current : { ...current, [index]: next }); }}><WordRuns word={token} fontSize={fontSize} /></View>)}<Text onLayout={(event) => setSpaceWidth(event.nativeEvent.layout.width)} style={[styles.flashMeasureText, { fontSize }]}> </Text></View>
    <View style={[styles.flashViewport, { maxHeight: maxLines * lineHeight }]}>{lines.map((line, index) => <View key={index} style={[styles.flashLine, { minHeight: lineHeight }]}>{line.map((word, wordIndex) => <View key={`${word}:${wordIndex}`} style={wordIndex ? { marginLeft: spaceWidth } : undefined}><WordRuns word={word} fontSize={fontSize} /></View>)}</View>)}</View>
  </View>;
}

function BrainwashMessage({ message, fontSize, speed }: { message: string; fontSize: number; speed: number }) {
  const tokens = useMemo(() => {
    const parsed = tokenizeHairclipMessage(message);
    const logical: string[] = [];
    parsed.forEach((part) => {
      if (part.kind === 'symbol') logical.push(part.value);
      else logical.push(...part.value.trim().split(/\s+/).filter(Boolean));
    });
    return logical.length ? logical : ['-'];
  }, [message]);
  const [tokenIndex, setTokenIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    setTokenIndex(0);
    setVisible(true);
    const id = setInterval(() => {
      setVisible((currentVisible) => {
        if (currentVisible) return false;
        setTokenIndex((currentIndex) => (currentIndex + 1) % tokens.length);
        return true;
      });
    }, flashIntervalMs(speed));
    return () => clearInterval(id);
  }, [message, tokens.length, speed]);

  return <View style={styles.brainwashArea}>{visible && <WordRuns word={tokens[tokenIndex]} fontSize={fontSize} />}</View>;
}

export function DevicePreview({ config, compact = false }: { config: DeviceConfig; compact?: boolean }) {
  const [width, setWidth] = useState(DEVICE_SCREEN_WIDTH);
  const [textWidth, setTextWidth] = useState(0);
  const [visible, setVisible] = useState(true);
  const [tickerX, setTickerX] = useState(DEVICE_SCREEN_WIDTH);
  const tickerXRef = useRef(DEVICE_SCREEN_WIDTH);
  const tickerTextWidthRef = useRef(0);
  const lastTickerTickAtRef = useRef(0);
  const tickerSpeedRef = useRef(config.tickerSpeed);
  tickerSpeedRef.current = config.tickerSpeed;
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
    if (config.contentMode !== 'text' || config.displayMode !== 'blink' || config.flashType !== 'text' || config.textFlashMode !== 'fullFrontal') return;
    const id = setInterval(() => setVisible((current) => !current), flashIntervalMs(config.flashSpeed));
    return () => clearInterval(id);
  }, [config.contentMode, config.displayMode, config.flashSpeed, fontSize, config.flashType, config.textFlashMode, config.flashColorA, config.flashColorB]);

  useEffect(() => {
    const reset = () => {
      tickerXRef.current = DEVICE_SCREEN_WIDTH;
      lastTickerTickAtRef.current = Date.now();
      setTickerX(DEVICE_SCREEN_WIDTH);
    };
    reset();
    if (config.contentMode !== 'text' || config.displayMode !== 'ticker') return;
    const tick = () => {
      const now = Date.now();
      const elapsedMilliseconds = now - lastTickerTickAtRef.current;
      lastTickerTickAtRef.current = now;
      // Number retains the fractional position, equivalent to the device's Q16
      // accumulator. Coordinates stay logical until the render transform below.
      let next = tickerXRef.current - tickerPixelsPerSecond(tickerSpeedRef.current) * elapsedMilliseconds / 1000;
      if (next + tickerTextWidthRef.current < 0) next = DEVICE_SCREEN_WIDTH;
      tickerXRef.current = next;
      setTickerX(next);
    };
    const interval = setInterval(tick, PREVIEW_TICKER_CADENCE_MS);
    return () => clearInterval(interval);
  // Message text is intentionally excluded: typing must not restart the ticker.
  }, [width, config.contentMode, config.activeMessageIndex, config.displayMode, config.swipeFontSize, config.orientation]);
  const screenColor = config.displayMode === 'blink' && config.flashType === 'color'
    ? previewThemeColors[visible ? config.flashColorA : config.flashColorB]
    : previewThemeColors[config.theme];
  return <View style={[styles.frame, compact && styles.compactFrame]}>
    <Text style={[styles.connector, Platform.OS === 'web' && (config.orientation === 'plugFacingRight' ? styles.connectorRight : styles.connectorLeft)]}>{config.orientation === 'plugFacingRight' ? 'USB-C →' : '← USB-C'}</Text>
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={[styles.screen, compact && styles.compactScreen, { backgroundColor: screenColor }]}>
      {config.contentMode === 'text' && config.displayMode === 'ticker' && <><View pointerEvents="none" style={styles.swipeMeasurement}><View style={styles.swipeMeasuredContent} onLayout={(event) => { const next = event.nativeEvent.layout.width; if (next && Math.abs(next - textWidth) > 0.5) { tickerTextWidthRef.current = next / scale; setTextWidth(next); } }}><SymbolRuns message={message} fontSize={renderFontSize} /></View></View><View style={[styles.swipeTrack, textWidth > 0 && { width: textWidth }, { transform: [{ translateX: tickerX * scale }, { translateY: -renderFontSize / 2 }] }]}><View style={styles.swipeVisibleContent}><SymbolRuns message={message} fontSize={renderFontSize} /></View></View></>}
      {config.contentMode === 'text' && config.displayMode === 'blink' && config.flashType === 'text' && config.textFlashMode === 'fullFrontal' && visible && <FlashMessage key={`${message}:${renderFontSize}`} message={message} fontSize={renderFontSize} lineHeight={flashLineHeight} maxLines={flashMaxLines} width={width} />}
      {config.contentMode === 'text' && config.displayMode === 'blink' && config.flashType === 'text' && config.textFlashMode === 'brainwash' && <BrainwashMessage key={`brainwash:${message}:${renderFontSize}`} message={message} fontSize={renderFontSize} speed={config.flashSpeed} />}
      {config.contentMode === 'visualTheme' && <Image source={visualThemeAssets[config.activeVisualTheme]} resizeMode="contain" style={styles.visualTheme} />}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  frame: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 8, padding: 13, borderRadius: 27, backgroundColor: '#29263a', borderWidth: 1.5, borderColor: '#514967', shadowColor: '#584872', shadowOpacity: .26, shadowRadius: 0, shadowOffset: { width: 5, height: 6 }, elevation: 7 }, compactFrame: { gap: 4, padding: 7, borderRadius: 17, shadowOffset: { width: 2, height: 3 } }, connector: { alignSelf: 'flex-end', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, overflow: 'hidden', backgroundColor: '#eee7f1', color: '#514b60', fontSize: 10, fontWeight: '900', letterSpacing: .5 }, connectorLeft: { alignSelf: 'flex-start' }, connectorRight: { alignSelf: 'flex-end' },
  screen: { width: '100%', aspectRatio: DEVICE_SCREEN_WIDTH / DEVICE_SCREEN_HEIGHT, overflow: 'hidden', borderRadius: 15, borderWidth: 2, borderColor: '#121020', backgroundColor: '#111827' }, compactScreen: { borderRadius: 9 },
  // The off-screen 10,000px lane yields the native font's full one-line width.
  // The visible node receives that exact width, never the screen's width.
  swipeMeasurement: { position: 'absolute', left: -10000, width: 10000, opacity: 0 }, swipeMeasuredContent: { alignSelf: 'flex-start', flexDirection: 'row', flexWrap: 'nowrap' }, swipeTrack: { position: 'absolute', top: '50%', alignSelf: 'flex-start', flexShrink: 0, overflow: 'visible' }, swipeVisibleContent: { width: '100%', flexDirection: 'row', flexWrap: 'nowrap', flexShrink: 0, overflow: 'visible' }, swipeText: { color: '#000', fontFamily: 'PressStart2P', includeFontPadding: false, alignSelf: 'flex-start', flexShrink: 0, flexWrap: 'nowrap' }, visualTheme: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  flashArea: { ...StyleSheet.absoluteFillObject, justifyContent: 'center' }, flashMeasurement: { position: 'absolute', left: -10000, width: 10000, opacity: 0, flexDirection: 'row' }, flashMeasureText: { color: '#000', fontFamily: 'PressStart2P', includeFontPadding: false, flexShrink: 0 }, flashViewport: { overflow: 'hidden' }, flashLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%' }, brainwashArea: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  // Individual token measurements use the bundled Press Start 2P font. Lines are
  // assembled at word boundaries, mirroring the firmware's measured-width policy.
  flash: { color: '#000', fontFamily: 'PressStart2P', includeFontPadding: false, textAlign: 'center', width: '100%' },
});
