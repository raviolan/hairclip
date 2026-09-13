import { useEffect, useRef, useState } from 'react';
import Slider from '@react-native-community/slider';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { activeFontSize, fontSizes, MAX_MESSAGE_LENGTH, MAX_MESSAGES, themeColors, themeIds, type DeviceConfig, type ThemeId } from '../device/config';
import { visualThemeAssets, visualThemeCatalog, type VisualThemeId } from '../device/generated/visualThemeCatalog';

const sameMessages = (a: string[], b: string[]) => a.length === b.length && a.every((message, index) => message === b[index]);

export function ConfigControls({ config, onChange }: { config: DeviceConfig; onChange: (x: Partial<DeviceConfig>) => void }) {
  const [draftMessages, setDraftMessages] = useState(config.messages);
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

  const textWorkspace = <View style={s.workspace}>
    <View style={s.card}>
      <Text style={s.sectionTitle}>Display</Text>
      <Text style={s.sectionHint}>Saved messages</Text>
      <View style={s.messageList}>{draftMessages.map((message, index) => {
        const active = index === config.activeMessageIndex;
        return <View key={index} style={[s.messageStrip, active && s.messageStripActive]}>
          <Pressable accessibilityRole="button" onPress={() => onChange({ activeMessageIndex: index })} style={s.messageHeading}><Text style={s.messageLabel}>Message {index + 1}</Text><Text style={[s.activeLabel, active && s.activeLabelSelected]}>{active ? 'Active' : 'Set active'}</Text></Pressable>
          <TextInput value={message} maxLength={MAX_MESSAGE_LENGTH} onChangeText={(value) => { const messages = [...draftRef.current]; messages[index] = value; setMessages(messages); }} style={s.messageInput} />
          <View style={s.messageActions}><Pressable accessibilityLabel="Delete message" disabled={draftMessages.length === 1} onPress={() => { const messages = draftRef.current.filter((_, itemIndex) => itemIndex !== index); setMessages(messages, Math.min(config.activeMessageIndex, messages.length - 1)); }} style={[s.smallAction, s.deleteAction, draftMessages.length === 1 && s.disabled]}><Text>Delete</Text></Pressable></View>
        </View>;
      })}</View>
      <Pressable disabled={draftMessages.length >= MAX_MESSAGES} onPress={() => setMessages([...draftRef.current, 'New message'], draftRef.current.length)} style={[s.addMessage, draftMessages.length >= MAX_MESSAGES && s.disabled]}><Text style={s.addMessageText}>+ Add message</Text></Pressable>
      <View style={s.divider} />
      <Text style={s.fieldLabel}>Mode</Text>
      <View style={s.segmented}><Pressable onPress={() => onChange({ displayMode: 'ticker' })} style={[s.segment, config.displayMode === 'ticker' && s.segmentActive]}><Text style={[s.segmentText, config.displayMode === 'ticker' && s.segmentTextActive]}>Swipe</Text></Pressable><Pressable onPress={() => onChange({ displayMode: 'blink' })} style={[s.segment, config.displayMode === 'blink' && s.segmentActive]}><Text style={[s.segmentText, config.displayMode === 'blink' && s.segmentTextActive]}>Flash</Text></Pressable></View>
      {config.displayMode === 'blink' && <><Text style={s.fieldLabel}>Flash type</Text><View style={s.segmented}><Pressable onPress={() => onChange({ flashType: 'text' })} style={[s.segment, config.flashType === 'text' && s.segmentActive]}><Text style={[s.segmentText, config.flashType === 'text' && s.segmentTextActive]}>Text flash</Text></Pressable><Pressable onPress={() => onChange({ flashType: 'color' })} style={[s.segment, config.flashType === 'color' && s.segmentActive]}><Text style={[s.segmentText, config.flashType === 'color' && s.segmentTextActive]}>Color flash</Text></Pressable></View></>}
      {(config.displayMode === 'ticker' || config.flashType === 'text') && <><Text style={s.fieldLabel}>Font size</Text><View style={s.fontChips}>{fontSizes.map((size) => <Pressable key={size} onPress={() => setFontSize(size)} style={[s.fontChip, fontSize === size && s.fontChipSelected]}><Text style={[s.fontChipText, fontSize === size && s.fontChipTextSelected]}>{size}</Text></Pressable>)}</View></>}
      {config.displayMode === 'blink' && config.flashType === 'color' && <View style={s.colorFlashEditor}><Text style={s.fieldLabel}>Color Flash pair</Text>{(['flashColorA', 'flashColorB'] as const).map((slot, index) => { const current = config[slot]; const other = slot === 'flashColorA' ? config.flashColorB : config.flashColorA; return <View key={slot} style={s.flashColorGroup}><Text style={s.flashColorLabel}>Color {index + 1}</Text><View style={s.flashPalette}>{themeIds.map((theme) => { const selected = theme === current; const unavailable = theme === other; const dark = theme === 'BOOBZ'; return <Pressable key={theme} accessibilityRole="radio" accessibilityState={{ selected, disabled: unavailable }} accessibilityLabel={`${theme}${selected ? ', selected for Color Flash' : unavailable ? ', unavailable because it is the other Color Flash color' : ', Color Flash option'}`} disabled={unavailable} onPress={() => setFlashColor(slot, theme)} style={[s.flashSwatch, { backgroundColor: themeColors[theme] }, selected && s.flashSwatchSelected, unavailable && s.flashSwatchUnavailable]}><Text numberOfLines={2} style={[s.flashSwatchLabel, dark && s.darkThemeText]}>{theme}</Text>{selected && <Text style={[s.flashSwatchCheck, dark && s.darkThemeText]}>✓</Text>}</Pressable>; })}</View></View>; })}</View>}
      <View style={s.speedHeader}><Text style={s.fieldLabel}>{config.displayMode === 'ticker' ? 'Swipe speed' : 'Flash speed'}</Text><Text style={s.speedValue}>{speed}</Text></View>
      <Slider minimumValue={0} maximumValue={speedMaximum} step={1} value={speed} minimumTrackTintColor="#111827" maximumTrackTintColor="#d1d5db" thumbTintColor="#111827" onValueChange={(next) => onChange(config.displayMode === 'ticker' ? { tickerSpeed: next } : { flashSpeed: next })} /><View style={s.speedScale}><Text style={s.scaleLabel}>Slow</Text><Text style={s.scaleLabel}>Fast</Text></View>
    </View>
    <View style={s.card}><Text style={s.sectionTitle}>Colors</Text><Text style={s.sectionHint}>Choose the colors you want to rotate between using your Hairclip button.</Text><View style={s.themeList}>{themeIds.map((theme) => { const selected = config.quickThemeRotation.includes(theme); const dark = theme === 'BOOBZ'; return <Pressable key={theme} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => toggleQuick(theme)} style={[s.theme, { backgroundColor: themeColors[theme] }, selected && s.themeSelected]}><Text style={[s.themeName, dark && s.darkThemeText]}>{theme}</Text>{selected && <View style={[s.check, dark && s.checkDark]}><Text style={dark ? s.darkThemeText : s.checkText}>✓</Text></View>}</Pressable>; })}</View></View>
  </View>;

  const themesWorkspace = <View style={s.workspace}><View style={s.card}><Text style={s.sectionTitle}>Visual themes</Text><Text style={s.sectionHint}>Choose an animation for your Hairclip. Select themes to include them in Button 2 rotation.</Text><View style={s.visualGrid}>{visualThemeCatalog.map((theme) => { const active = theme.id === config.activeVisualTheme; const included = config.visualThemeRotation.includes(theme.id); return <View key={theme.id} style={[s.visualTile, active && s.visualTileActive]}><Pressable style={s.visualSelect} accessibilityRole="button" accessibilityLabel={`${theme.name}${active ? ', active visual theme' : ', visual theme'}`} onPress={() => activateVisualTheme(theme.id)}><View style={s.visualThumbFrame}><Image source={visualThemeAssets[theme.id]} resizeMode="contain" style={s.visualThumb} /></View><View style={s.visualCopy}><Text style={s.visualName}>{theme.name}</Text><Text style={s.visualState}>{active ? 'Active' : included ? 'Included' : 'Not included'}</Text></View></Pressable><Pressable accessibilityRole="checkbox" accessibilityState={{ checked: included }} accessibilityLabel={`${included ? 'Remove' : 'Include'} ${theme.name} in visual theme rotation`} onPress={() => toggleVisualTheme(theme.id)} style={[s.includeButton, included && s.includeButtonSelected]}><Text style={[s.includeText, included && s.includeTextSelected]}>{included ? '✓ Included' : 'Include'}</Text></Pressable></View>; })}</View></View></View>;

  return <View style={s.zones}><View style={s.topSelector}><Pressable onPress={() => onChange({ contentMode: 'text' })} style={[s.topSegment, config.contentMode === 'text' && s.topSegmentActive]}><Text style={[s.topSegmentText, config.contentMode === 'text' && s.topSegmentTextActive]}>Text</Text></Pressable><Pressable onPress={() => onChange({ contentMode: 'visualTheme' })} style={[s.topSegment, config.contentMode === 'visualTheme' && s.topSegmentActive]}><Text style={[s.topSegmentText, config.contentMode === 'visualTheme' && s.topSegmentTextActive]}>Themes</Text></Pressable></View>{config.contentMode === 'text' ? textWorkspace : themesWorkspace}</View>;
}

const s = StyleSheet.create({
  zones: { gap: 18 }, workspace: { gap: 18 }, topSelector: { flexDirection: 'row', padding: 4, borderRadius: 15, backgroundColor: '#e8e3dc' }, topSegment: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 11 }, topSegmentActive: { backgroundColor: '#1f2937' }, topSegmentText: { color: '#6b7280', fontWeight: '800', fontSize: 16 }, topSegmentTextActive: { color: '#fff' }, card: { gap: 12, padding: 18, borderRadius: 22, backgroundColor: '#fffdf9', borderWidth: 1, borderColor: '#e7e2da', shadowColor: '#443d35', shadowOpacity: .06, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2 }, sectionTitle: { fontSize: 22, fontWeight: '700', color: '#1f2937' }, sectionHint: { color: '#6b7280', lineHeight: 20 }, fieldLabel: { fontSize: 14, fontWeight: '700', color: '#374151' }, messageList: { gap: 9 }, messageStrip: { gap: 9, padding: 12, borderRadius: 15, borderWidth: 1, borderColor: '#e5e7eb', backgroundColor: '#fff' }, messageStripActive: { borderColor: '#dece11', backgroundColor: '#fffbea' }, messageHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 26 }, messageLabel: { fontWeight: '700', color: '#1f2937' }, activeLabel: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: '#f3f4f6', color: '#6b7280', fontSize: 12, fontWeight: '700' }, activeLabelSelected: { backgroundColor: '#1f2937', color: '#fff' }, messageInput: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9, backgroundColor: '#f8f7f4', color: '#111827' }, messageActions: { flexDirection: 'row', gap: 7 }, smallAction: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 8, backgroundColor: '#f3f4f6' }, deleteAction: { backgroundColor: '#fef2f2' }, addMessage: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#9ca3af', backgroundColor: '#fafaf9' }, addMessageText: { fontWeight: '700', color: '#374151' }, disabled: { opacity: .35 }, divider: { height: 1, marginVertical: 4, backgroundColor: '#ebe7e1' }, segmented: { flexDirection: 'row', padding: 4, borderRadius: 13, backgroundColor: '#efede8' }, segment: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 10 }, segmentActive: { backgroundColor: '#1f2937' }, segmentText: { fontWeight: '700', color: '#6b7280' }, segmentTextActive: { color: '#fff' }, fontChips: { flexDirection: 'row', gap: 7 }, fontChip: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#f3f4f6' }, fontChipSelected: { backgroundColor: '#dece11' }, fontChipText: { fontWeight: '700', color: '#4b5563' }, fontChipTextSelected: { color: '#111827' }, colorFlashEditor: { gap: 9, padding: 12, borderRadius: 14, backgroundColor: '#f8f7f4' }, flashColorGroup: { gap: 6 }, flashColorLabel: { color: '#4b5563', fontSize: 12, fontWeight: '700' }, flashPalette: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, flashSwatch: { flexBasis: '31%', minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3, padding: 5, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(17,24,39,.28)' }, flashSwatchLabel: { flex: 1, color: '#111827', fontSize: 9, fontWeight: '800', lineHeight: 11 }, flashSwatchSelected: { borderWidth: 3, borderColor: '#111827' }, flashSwatchUnavailable: { opacity: .28 }, flashSwatchCheck: { color: '#111827', fontWeight: '900' }, speedHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 3 }, speedValue: { minWidth: 36, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, overflow: 'hidden', backgroundColor: '#f3f4f6', textAlign: 'center', fontWeight: '700', color: '#1f2937' }, speedScale: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 }, scaleLabel: { color: '#6b7280', fontSize: 12 }, themeList: { gap: 9 }, theme: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(17,24,39,.22)' }, themeSelected: { borderWidth: 3, borderColor: '#111827' }, themeName: { flex: 1, fontWeight: '800', color: '#111827' }, darkThemeText: { color: '#fff' }, check: { width: 27, height: 27, alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: 'rgba(255,255,255,.65)' }, checkDark: { backgroundColor: 'rgba(0,0,0,.24)' }, checkText: { fontWeight: '900', color: '#111827' }, visualGrid: { gap: 10 }, visualTile: { width: '100%', minHeight: 124, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 14, borderWidth: 1, borderColor: '#e5e7eb', backgroundColor: '#fff' }, visualTileActive: { borderWidth: 3, borderColor: '#dece11', backgroundColor: '#fffbea' }, visualSelect: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 }, visualThumbFrame: { width: '44%', aspectRatio: 320 / 170, overflow: 'hidden', borderRadius: 9, backgroundColor: '#111827' }, visualThumb: { width: '100%', height: '100%' }, visualCopy: { flex: 1, minWidth: 0, gap: 4 }, visualName: { fontWeight: '800', color: '#1f2937' }, visualState: { color: '#6b7280', fontSize: 12 }, includeButton: { width: 88, minHeight: 36, justifyContent: 'center', alignItems: 'center', borderRadius: 9, backgroundColor: '#f3f4f6' }, includeButtonSelected: { backgroundColor: '#1f2937' }, includeText: { color: '#4b5563', fontWeight: '700', fontSize: 12 }, includeTextSelected: { color: '#fff' },
});
