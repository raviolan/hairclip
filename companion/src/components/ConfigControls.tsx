import { useEffect, useRef, useState } from 'react';
import Slider from '@react-native-community/slider';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { activeFontSize, fontSizes, MAX_MESSAGE_LENGTH, MAX_MESSAGES, themeColors, themeIds, type DeviceConfig, type ThemeId } from '../device/config';
import { normalizeHairclipMessage, symbolLabels, symbolShortcodes, type SymbolShortcode } from '../device/symbols';
import { visualThemeAssets, visualThemeCatalog, type VisualThemeId } from '../device/generated/visualThemeCatalog';

const sameMessages = (a: string[], b: string[]) => a.length === b.length && a.every((message, index) => message === b[index]);
const hexToRgba = (hex: string, opacity: number) => {
  const value = hex.replace('#', '');
  const red = parseInt(value.slice(0, 2), 16);
  const green = parseInt(value.slice(2, 4), 16);
  const blue = parseInt(value.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${opacity})`;
};

export function ConfigControls({ config, onChange }: { config: DeviceConfig; onChange: (x: Partial<DeviceConfig>) => void }) {
  const [draftMessages, setDraftMessages] = useState(config.messages);
  const [symbolsOpen, setSymbolsOpen] = useState(false);
  const [messageErrors, setMessageErrors] = useState<Record<number, string>>({});
  const draftRef = useRef(draftMessages);
  const pendingMessages = useRef<string[][]>([]);
  const lastPropMessages = useRef(config.messages);
  useEffect(() => { draftRef.current = draftMessages; }, [draftMessages]);
  useEffect(() => {
    if (sameMessages(config.messages, lastPropMessages.current)) return;
    lastPropMessages.current = config.messages;
    const acknowledged = pendingMessages.current.findIndex((messages) => sameMessages(messages, config.messages));
    if (acknowledged >= 0) {
      pendingMessages.current.splice(0, acknowledged + 1);
      if (!pendingMessages.current.length) setDraftMessages(config.messages);
      return;
    }
    pendingMessages.current = [];
    setDraftMessages(config.messages);
  }, [config.messages]);

  const setMessages = (messages: string[], activeMessageIndex = config.activeMessageIndex) => {
    draftRef.current = messages;
    setDraftMessages(messages);
    pendingMessages.current.push(messages);
    onChange({ messages, activeMessageIndex });
  };
  const editMessage = (index: number, value: string) => {
    const normalized = normalizeHairclipMessage(value);
    if (normalized.unsupported.length || normalized.text.length > MAX_MESSAGE_LENGTH) {
      const messages = [...draftRef.current]; messages[index] = value;
      draftRef.current = messages; setDraftMessages(messages);
      setMessageErrors((errors) => ({ ...errors, [index]: normalized.unsupported.length ? 'Unsupported symbol — use the Hairclip symbols below.' : 'Message is too long after symbol conversion.' }));
      return;
    }
    setMessageErrors((errors) => { const next = { ...errors }; delete next[index]; return next; });
    const messages = [...draftRef.current]; messages[index] = normalized.text; setMessages(messages);
  };
  const insertSymbol = (index: number, symbol: SymbolShortcode) => editMessage(index, `${draftRef.current[index]}${symbol}`);
  const toggleQuick = (theme: ThemeId) => {
    const rotation = config.quickThemeRotation;
    if (rotation.includes(theme)) {
      if (rotation.length === 1) return;
      const next = rotation.filter((item) => item !== theme);
      onChange({ quickThemeRotation: next, ...(config.theme === theme ? { theme: next[0] } : {}) });
    } else onChange({ quickThemeRotation: [...rotation, theme] });
  };
  const setFontSize = (next: ReturnType<typeof activeFontSize>) => onChange(config.displayMode === 'ticker'
    ? { swipeFontSize: next, fontSize: next }
    : { flashFontSize: next });
  const setFlashColor = (slot: 'flashColorA' | 'flashColorB', theme: ThemeId) => {
    if ((slot === 'flashColorA' && theme === config.flashColorB) || (slot === 'flashColorB' && theme === config.flashColorA)) return;
    onChange({ [slot]: theme });
  };
  const toggleVisualTheme = (theme: VisualThemeId) => {
    const rotation = config.visualThemeRotation;
    if (rotation.includes(theme)) {
      if (rotation.length === 1) return;
      const next = rotation.filter((item) => item !== theme);
      onChange({ visualThemeRotation: next, ...(config.activeVisualTheme === theme ? { activeVisualTheme: next[0] } : {}) });
    } else onChange({ visualThemeRotation: [...rotation, theme] });
  };
  const activateVisualTheme = (theme: VisualThemeId) => {
    if (config.visualThemeRotation.includes(theme)) onChange({ activeVisualTheme: theme });
    else onChange({ visualThemeRotation: [...config.visualThemeRotation, theme], activeVisualTheme: theme });
  };
  const fontSize = activeFontSize(config);
  const speed = config.displayMode === 'ticker' ? config.tickerSpeed : config.flashSpeed;
  const speedMaximum = config.displayMode === 'ticker' ? 200 : 100;
  const activeMessageColor = themeColors[config.theme];
  const activeMessageStyle = { borderColor: activeMessageColor, backgroundColor: hexToRgba(activeMessageColor, 0.12), shadowColor: activeMessageColor, shadowOpacity: 0.18 };

  const textWorkspace = <View style={s.workspace}>
    <View style={s.card}>
      <Text style={s.sectionTitle}>Display</Text>
      <Text style={s.sectionHint}>Saved messages</Text>
      <View style={s.messageList}>{draftMessages.map((message, index) => {
        const active = index === config.activeMessageIndex;
        return <View key={index} style={[s.messageStrip, active && [s.messageStripActive, activeMessageStyle]]}>
          <Pressable accessibilityRole="button" onPress={() => onChange({ activeMessageIndex: index })} style={s.messageHeading}><Text style={s.messageLabel}>Message {index + 1}</Text><Text style={[s.activeLabel, active && s.activeLabelSelected]}>{active ? 'Active' : 'Set active'}</Text></Pressable>
          <TextInput value={message} maxLength={MAX_MESSAGE_LENGTH * 8} onChangeText={(value) => editMessage(index, value)} style={s.messageInput} />
          <View style={[s.symbolActions, { flexWrap: 'wrap' }]}>{symbolShortcodes.map((symbol) => <Pressable key={symbol} accessibilityRole="button" accessibilityLabel={`Insert ${symbol.slice(1, -1)} symbol (${symbol})`} onPress={() => insertSymbol(index, symbol)} style={[s.symbolButton, { minWidth: 62, minHeight: 40 }]}><Text style={s.symbolText}>{symbolLabels[symbol]}</Text><Text style={{ color: MUTED, fontFamily: 'ComicRelief', fontSize: 9 }}>{symbol}</Text></Pressable>)}</View>
          {!!messageErrors[index] && <Text style={s.messageError}>{messageErrors[index]}</Text>}
          <View style={s.messageActions}><Pressable accessibilityLabel="Delete message" disabled={draftMessages.length === 1} onPress={() => { const messages = draftRef.current.filter((_, itemIndex) => itemIndex !== index); setMessages(messages, Math.min(config.activeMessageIndex, messages.length - 1)); }} style={[s.smallAction, s.deleteAction, draftMessages.length === 1 && s.disabled]}><Text style={s.actionText}>Delete</Text></Pressable></View>
        </View>;
      })}</View>
      <Pressable disabled={draftMessages.length >= MAX_MESSAGES} onPress={() => setMessages([...draftRef.current, 'New message'], draftRef.current.length)} style={[s.addMessage, draftMessages.length >= MAX_MESSAGES && s.disabled]}><Text style={s.addMessageText}>+ Add message</Text></Pressable>
      <View style={s.symbolReference}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: symbolsOpen }} accessibilityLabel={`${symbolsOpen ? 'Hide' : 'Show'} available Hairclip symbols`} onPress={() => setSymbolsOpen((open) => !open)} style={s.symbolReferenceToggle}>
          <Text style={s.symbolReferenceTitle}>Available symbols {symbolsOpen ? '▴' : '▾'}</Text>
        </Pressable>
        {symbolsOpen && <View style={s.symbolReferenceList}>{symbolShortcodes.map((symbol) => <View key={symbol} style={s.symbolReferenceRow}>
          <Text style={s.symbolReferenceVisual}>{symbolLabels[symbol]}</Text>
          <View style={s.symbolReferenceCopy}><Text style={s.symbolReferenceCode}>{symbol}</Text></View>
        </View>)}</View>}
      </View>
      <Text style={s.fieldLabel}>Mode</Text>
      <View style={s.segmented}><Pressable onPress={() => onChange({ displayMode: 'ticker' })} style={[s.segment, config.displayMode === 'ticker' && s.segmentActive]}><Text style={[s.segmentText, config.displayMode === 'ticker' && s.segmentTextActive]}>Swipe</Text></Pressable><Pressable onPress={() => onChange({ displayMode: 'blink' })} style={[s.segment, config.displayMode === 'blink' && s.segmentActive]}><Text style={[s.segmentText, config.displayMode === 'blink' && s.segmentTextActive]}>Flash</Text></Pressable></View>
      {config.displayMode === 'blink' && <><Text style={s.fieldLabel}>Flash type</Text><View style={s.segmented}><Pressable onPress={() => onChange({ flashType: 'text' })} style={[s.segment, config.flashType === 'text' && s.segmentActive]}><Text style={[s.segmentText, config.flashType === 'text' && s.segmentTextActive]}>Text flash</Text></Pressable><Pressable onPress={() => onChange({ flashType: 'color' })} style={[s.segment, config.flashType === 'color' && s.segmentActive]}><Text style={[s.segmentText, config.flashType === 'color' && s.segmentTextActive]}>Color flash</Text></Pressable></View>{config.flashType === 'text' && <><Text style={s.fieldLabel}>Text Flash style</Text><View style={s.segmented}><Pressable accessibilityRole="radio" accessibilityState={{ selected: config.textFlashMode === 'fullFrontal' }} accessibilityLabel="Full Frontal text flash" onPress={() => onChange({ textFlashMode: 'fullFrontal' })} style={[s.segment, config.textFlashMode === 'fullFrontal' && s.segmentActive]}><Text style={[s.segmentText, config.textFlashMode === 'fullFrontal' && s.segmentTextActive]}>FULL FRONTAL</Text></Pressable><Pressable accessibilityRole="radio" accessibilityState={{ selected: config.textFlashMode === 'brainwash' }} accessibilityLabel="Brainwash text flash" onPress={() => onChange({ textFlashMode: 'brainwash' })} style={[s.segment, config.textFlashMode === 'brainwash' && s.segmentActive]}><Text style={[s.segmentText, config.textFlashMode === 'brainwash' && s.segmentTextActive]}>BRAINWASH</Text></Pressable></View></>}</>}
      {(config.displayMode === 'ticker' || config.flashType === 'text') && <><Text style={s.fieldLabel}>Font size</Text><View style={s.fontChips}>{fontSizes.map((size) => <Pressable key={size} onPress={() => setFontSize(size)} style={[s.fontChip, fontSize === size && s.fontChipSelected]}><Text style={[s.fontChipText, fontSize === size && s.fontChipTextSelected]}>{size}</Text></Pressable>)}</View></>}
      {config.displayMode === 'blink' && config.flashType === 'color' && <View style={s.colorFlashEditor}><Text style={s.fieldLabel}>Color Flash pair</Text>{(['flashColorA', 'flashColorB'] as const).map((slot, index) => { const current = config[slot]; const other = slot === 'flashColorA' ? config.flashColorB : config.flashColorA; return <View key={slot} style={s.flashColorGroup}><Text style={s.flashColorLabel}>Color {index + 1}</Text><View style={s.flashPalette}>{themeIds.map((theme) => { const selected = theme === current; const unavailable = theme === other; const dark = theme === 'BOOBZ'; return <Pressable key={theme} accessibilityRole="radio" accessibilityState={{ selected, disabled: unavailable }} accessibilityLabel={`${theme}${selected ? ', selected for Color Flash' : unavailable ? ', unavailable because it is the other Color Flash color' : ', Color Flash option'}`} disabled={unavailable} onPress={() => setFlashColor(slot, theme)} style={[s.flashSwatch, { backgroundColor: themeColors[theme] }, selected && s.flashSwatchSelected, unavailable && s.flashSwatchUnavailable]}><Text numberOfLines={2} style={[s.flashSwatchLabel, dark && s.darkThemeText]}>{theme}</Text>{selected && <Text style={[s.flashSwatchCheck, dark && s.darkThemeText]}>✓</Text>}</Pressable>; })}</View></View>; })}</View>}
      <View style={s.speedHeader}><Text style={s.fieldLabel}>{config.displayMode === 'ticker' ? 'Swipe speed' : 'Flash speed'}</Text><Text style={s.speedValue}>{speed}</Text></View>
      <Slider minimumValue={0} maximumValue={speedMaximum} step={1} value={speed} minimumTrackTintColor="#6c57ad" maximumTrackTintColor="#d9d0e5" thumbTintColor="#25233a" onValueChange={(next) => onChange(config.displayMode === 'ticker' ? { tickerSpeed: next } : { flashSpeed: next })} /><View style={s.speedScale}><Text style={s.scaleLabel}>Slow</Text><Text style={s.scaleLabel}>Fast</Text></View>
    </View>
    <View style={s.card}><Text style={s.sectionTitle}>Colors</Text><Text style={s.sectionHint}>Choose the colors you want to rotate between using your Hairclip button.</Text><View style={s.themeList}>{themeIds.map((theme) => { const selected = config.quickThemeRotation.includes(theme); const dark = theme === 'BOOBZ'; return <Pressable key={theme} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => toggleQuick(theme)} style={[s.theme, { backgroundColor: themeColors[theme] }, selected && s.themeSelected]}><Text style={[s.themeName, dark && s.darkThemeText]}>{theme} <Text style={[s.themeHex, dark && s.themeHexDark]}>{themeColors[theme]}</Text></Text>{selected && <View style={[s.check, dark && s.checkDark]}><Text style={dark ? s.darkThemeText : s.checkText}>✓</Text></View>}</Pressable>; })}</View></View>
  </View>;

  const themesWorkspace = <View style={s.workspace}><View style={s.card}><Text style={s.sectionTitle}>Visual themes</Text><Text style={s.sectionHint}>Choose an animation for your Hairclip. Select themes to include them in Button 2 rotation.</Text><View style={s.visualGrid}>{visualThemeCatalog.map((theme) => { const active = theme.id === config.activeVisualTheme; const included = config.visualThemeRotation.includes(theme.id); return <View key={theme.id} style={[s.visualTile, active && s.visualTileActive]}><Pressable style={s.visualSelect} accessibilityRole="button" accessibilityLabel={`${theme.name}${active ? ', active visual theme' : ', visual theme'}`} onPress={() => activateVisualTheme(theme.id)}><View style={s.visualThumbFrame}><Image source={visualThemeAssets[theme.id]} resizeMode="contain" style={s.visualThumb} /></View><View style={s.visualCopy}><Text style={s.visualName}>{theme.name}</Text><Text style={s.visualState}>{active ? 'Active' : included ? 'Included' : 'Not included'}</Text></View></Pressable><Pressable accessibilityRole="checkbox" accessibilityState={{ checked: included }} accessibilityLabel={`${included ? 'Remove' : 'Include'} ${theme.name} in visual theme rotation`} onPress={() => toggleVisualTheme(theme.id)} style={[s.includeButton, included && s.includeButtonSelected]}><Text style={[s.includeText, included && s.includeTextSelected]}>{included ? '✓ Included' : 'Include'}</Text></Pressable></View>; })}</View></View></View>;

  return <View style={s.zones}><View style={s.topSelector}><Pressable onPress={() => onChange({ contentMode: 'text' })} style={[s.topSegment, config.contentMode === 'text' && s.topSegmentActive]}><Text style={[s.topSegmentText, config.contentMode === 'text' && s.topSegmentTextActive]}>Text</Text></Pressable><Pressable onPress={() => onChange({ contentMode: 'visualTheme' })} style={[s.topSegment, config.contentMode === 'visualTheme' && s.topSegmentActive]}><Text style={[s.topSegmentText, config.contentMode === 'visualTheme' && s.topSegmentTextActive]}>Themes</Text></Pressable></View>{config.contentMode === 'text' ? textWorkspace : themesWorkspace}</View>;
}

const INK = '#25233a';
const MUTED = '#716d80';
const PANEL = '#fffdf8';
const LAVENDER = '#f1edf8';
const BUTTER = '#dece11';

const s = StyleSheet.create({
  zones: { gap: 18 }, workspace: { gap: 18 },
  topSelector: { flexDirection: 'row', padding: 3, borderRadius: 5, backgroundColor: '#e5dcef', borderWidth: 1, borderColor: '#cbb8d0' }, topSegment: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 3 }, topSegmentActive: { backgroundColor: INK, shadowColor: '#806c9e', shadowOpacity: .2, shadowRadius: 0, shadowOffset: { width: 2, height: 2 }, elevation: 2 }, topSegmentText: { color: MUTED, fontFamily: 'PressStart2P', fontSize: 10, lineHeight: 18 }, topSegmentTextActive: { color: '#fff' },
  card: { gap: 14, paddingVertical: 18, backgroundColor: 'transparent' }, sectionTitle: { fontFamily: 'PressStart2P', fontSize: 14, lineHeight: 22, color: INK }, sectionHint: { color: MUTED, fontFamily: 'ComicRelief', lineHeight: 20 }, fieldLabel: { fontSize: 9, lineHeight: 16, fontFamily: 'PressStart2P', color: INK },
  messageList: { gap: 9 }, messageStrip: { gap: 9, padding: 12, borderRadius: 7, borderWidth: 1, borderColor: '#d8c8dc', backgroundColor: '#fffaf2' }, messageStripActive: { borderWidth: 2, shadowOffset: { width: 3, height: 3 }, shadowRadius: 0, elevation: 2 }, messageHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 26 }, messageLabel: { fontFamily: 'ComicReliefBold', color: INK }, activeLabel: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 4, backgroundColor: '#eee8f5', color: MUTED, fontFamily: 'ComicReliefBold', fontSize: 11 }, activeLabelSelected: { backgroundColor: INK, color: '#fff' }, messageInput: { borderRadius: 4, paddingHorizontal: 10, paddingVertical: 9, backgroundColor: '#f6eff5', color: INK, borderWidth: 1, borderColor: '#d8c8dc', fontFamily: 'ComicRelief', fontSize: 16 }, symbolActions: { flexDirection: 'row', gap: 7 }, symbolButton: { minWidth: 44, minHeight: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 4, backgroundColor: '#eee8f5', borderWidth: 1, borderColor: '#dcd1e7' }, symbolText: { color: INK, fontSize: 14 }, symbolReference: { borderRadius: 5, paddingHorizontal: 10, backgroundColor: LAVENDER, borderWidth: 1, borderColor: '#d8c8dc' }, symbolReferenceToggle: { minHeight: 36, justifyContent: 'center' }, symbolReferenceTitle: { fontFamily: 'PressStart2P', fontSize: 8, lineHeight: 14, color: MUTED }, symbolReferenceList: { gap: 6, paddingBottom: 9 }, symbolReferenceRow: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, backgroundColor: PANEL }, symbolReferenceVisual: { minWidth: 38, color: INK, textAlign: 'center', fontFamily: 'ComicReliefBold', fontSize: 16 }, symbolReferenceCopy: { gap: 1 }, symbolReferenceCode: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 13 }, symbolReferenceHint: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 11 }, messageError: { color: '#b00020', fontFamily: 'ComicRelief', fontSize: 12 }, messageActions: { flexDirection: 'row', gap: 7 }, smallAction: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 4, backgroundColor: '#eee8f5', borderWidth: 1, borderColor: '#dcd1e7' }, actionText: { color: INK, fontFamily: 'ComicReliefBold' }, deleteAction: { backgroundColor: '#fff0f2', borderColor: '#f2cbd2' }, addMessage: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 5, borderWidth: 1, borderStyle: 'dashed', borderColor: '#9e86aa', backgroundColor: 'transparent' }, addMessageText: { fontFamily: 'ComicReliefBold', color: INK }, disabled: { opacity: .35 },
  segmented: { flexDirection: 'row', padding: 3, borderRadius: 5, backgroundColor: '#e9e2f2', borderWidth: 1, borderColor: '#cbb8d0' }, segment: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 3 }, segmentActive: { backgroundColor: INK, shadowColor: '#806c9e', shadowOpacity: .18, shadowRadius: 0, shadowOffset: { width: 2, height: 2 }, elevation: 2 }, segmentText: { fontFamily: 'PressStart2P', fontSize: 9, lineHeight: 16, color: MUTED }, segmentTextActive: { color: '#fff' }, fontChips: { flexDirection: 'row', gap: 7 }, fontChip: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 4, backgroundColor: '#eee8f5', borderWidth: 1, borderColor: '#dcd1e7' }, fontChipSelected: { backgroundColor: BUTTER, borderColor: '#b8a900' }, fontChipText: { fontFamily: 'ComicReliefBold', color: INK }, fontChipTextSelected: { color: INK },
  colorFlashEditor: { gap: 9, padding: 12, borderRadius: 6, backgroundColor: '#f2eef7', borderWidth: 1, borderColor: '#d8c8dc' }, flashColorGroup: { gap: 6 }, flashColorLabel: { color: MUTED, fontFamily: 'ComicReliefBold', fontSize: 12 }, flashPalette: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, flashSwatch: { flexBasis: '31%', minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3, padding: 5, borderRadius: 5, borderWidth: 1.5, borderColor: 'rgba(37,35,58,.28)' }, flashSwatchLabel: { flex: 1, color: INK, fontFamily: 'ComicReliefBold', fontSize: 10, lineHeight: 12 }, flashSwatchSelected: { borderWidth: 3, borderColor: INK }, flashSwatchUnavailable: { opacity: .28 }, flashSwatchCheck: { color: INK, fontFamily: 'ComicReliefBold' }, speedHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 3 }, speedValue: { minWidth: 36, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 4, overflow: 'hidden', backgroundColor: '#ebe4f5', textAlign: 'center', fontFamily: 'ComicReliefBold', color: INK }, speedScale: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 }, scaleLabel: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 12 },
  themeList: { gap: 9 }, theme: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderRadius: 6, borderWidth: 1.5, borderColor: 'rgba(37,35,58,.25)' }, themeSelected: { borderWidth: 3, borderColor: INK, shadowColor: '#806c9e', shadowOpacity: .2, shadowRadius: 0, shadowOffset: { width: 3, height: 3 }, elevation: 2 }, themeName: { flex: 1, fontFamily: 'ComicReliefBold', color: INK }, themeHex: { color: '#000', opacity: .25, fontFamily: 'ComicRelief' }, themeHexDark: { color: '#fff', opacity: .75 }, darkThemeText: { color: '#fff' }, check: { width: 27, height: 27, alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: 'rgba(255,255,255,.7)' }, checkDark: { backgroundColor: 'rgba(0,0,0,.28)' }, checkText: { fontFamily: 'ComicReliefBold', color: INK },
  visualGrid: { gap: 10 }, visualTile: { width: '100%', minHeight: 124, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 7, borderWidth: 1, borderColor: '#d8c8dc', backgroundColor: '#fffaf2' }, visualTileActive: { borderWidth: 2, borderColor: BUTTER, backgroundColor: '#fff9d8', shadowColor: '#aa9900', shadowOpacity: .14, shadowRadius: 0, shadowOffset: { width: 3, height: 3 }, elevation: 2 }, visualSelect: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 }, visualThumbFrame: { width: '44%', aspectRatio: 320 / 170, overflow: 'hidden', borderRadius: 5, backgroundColor: INK, borderWidth: 1, borderColor: '#171627' }, visualThumb: { width: '100%', height: '100%' }, visualCopy: { flex: 1, minWidth: 0, gap: 4 }, visualName: { fontFamily: 'ComicReliefBold', color: INK }, visualState: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 12 }, includeButton: { width: 88, minHeight: 36, justifyContent: 'center', alignItems: 'center', borderRadius: 4, backgroundColor: '#eee8f5', borderWidth: 1, borderColor: '#dcd1e7' }, includeButtonSelected: { backgroundColor: INK, borderColor: '#171627' }, includeText: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 12 }, includeTextSelected: { color: '#fff' },
});
