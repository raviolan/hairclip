import { useEffect, useRef, useState } from 'react';
import Slider from '@react-native-community/slider';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { activeFontSize, fontSizes, MAX_MESSAGE_LENGTH, MAX_MESSAGES, themeColors, themeIds, type DeviceConfig, type ThemeId } from '../device/config';

const B = ({ label, onPress, disabled = false, active = false }: { label: string; onPress: () => void; disabled?: boolean; active?: boolean }) => <Pressable disabled={disabled} onPress={onPress} style={[s.button, active && s.activeButton, disabled && s.disabled]}><Text>{label}</Text></Pressable>;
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
  const moveMessage = (from: number, to: number) => {
    const messages = [...draftRef.current];
    [messages[from], messages[to]] = [messages[to], messages[from]];
    setMessages(messages, config.activeMessageIndex === from ? to : config.activeMessageIndex === to ? from : config.activeMessageIndex);
  };
  const toggleQuick = (theme: ThemeId) => {
    const rotation = config.quickThemeRotation;
    const index = rotation.indexOf(theme);
    if (index >= 0) {
      if (rotation.length === 1) return;
      const next = rotation.filter((item) => item !== theme);
      onChange({ quickThemeRotation: next, ...(config.theme === theme ? { theme: next[0] } : {}) });
    } else if (rotation.length < 3) onChange({ quickThemeRotation: [...rotation, theme], theme });
  };
  const fontSize = activeFontSize(config);
  const fontIndex = fontSizes.indexOf(fontSize);
  const setFontSize = (next: typeof fontSize) => onChange(config.displayMode === 'ticker'
    ? { swipeFontSize: next, fontSize: next }
    : { flashFontSize: next });

  return <View style={s.container}>
    <Text style={s.section}>Display messages</Text>
    <Text>Saved messages</Text>
    {draftMessages.map((message, index) => <View key={index} style={s.row}>
      <B label={index === config.activeMessageIndex ? '●' : '○'} onPress={() => onChange({ activeMessageIndex: index })} />
      <TextInput value={message} maxLength={MAX_MESSAGE_LENGTH} onChangeText={(value) => { const messages = [...draftRef.current]; messages[index] = value; setMessages(messages); }} style={s.input} />
      <B label="↑" disabled={!index} onPress={() => moveMessage(index, index - 1)} />
      <B label="↓" disabled={index === draftMessages.length - 1} onPress={() => moveMessage(index, index + 1)} />
      <B label="×" disabled={draftMessages.length === 1} onPress={() => { const messages = draftRef.current.filter((_, itemIndex) => itemIndex !== index); setMessages(messages, Math.min(config.activeMessageIndex, messages.length - 1)); }} />
    </View>)}
    <B label="Add message" disabled={draftMessages.length >= MAX_MESSAGES} onPress={() => setMessages([...draftRef.current, 'New message'], draftRef.current.length)} />

    <Text>Display mode</Text>
    <View style={s.segmented}>
      <B label="Swipe" active={config.displayMode === 'ticker'} onPress={() => onChange({ displayMode: 'ticker' })} />
      <B label="Flash" active={config.displayMode === 'blink'} onPress={() => onChange({ displayMode: 'blink' })} />
    </View>
    <Text>Font size</Text>
    <View style={s.row}><B label="−" disabled={!fontIndex} onPress={() => setFontSize(fontSizes[fontIndex - 1])} /><Text>{fontSize} pt</Text><B label="+" disabled={fontIndex === fontSizes.length - 1} onPress={() => setFontSize(fontSizes[fontIndex + 1])} /></View>
    {config.displayMode === 'ticker'
      ? <><Text>Swipe speed: {config.tickerSpeed}</Text><Slider minimumValue={0} maximumValue={200} step={1} value={config.tickerSpeed} onValueChange={(tickerSpeed) => onChange({ tickerSpeed })} /></>
      : <><Text>Flash speed: {config.flashSpeed}</Text><Slider minimumValue={0} maximumValue={100} step={1} value={config.flashSpeed} onValueChange={(flashSpeed) => onChange({ flashSpeed })} /></>}

    <Text style={s.section}>Colors</Text>
    <Text>Pick up to three colors to rotate between via your Hairclip buttons.</Text>
    {themeIds.map((theme) => <Pressable key={theme} onPress={() => toggleQuick(theme)} style={[s.theme, { backgroundColor: themeColors[theme] }, config.quickThemeRotation.includes(theme) && s.selected]}><Text>{theme}</Text>{config.quickThemeRotation.includes(theme) && <Text style={s.check}>✓</Text>}</Pressable>)}

    <Text style={s.section}>Settings</Text>
    <Text>Brightness: {config.brightness}%</Text>
    <View style={s.row}><B label="−" onPress={() => onChange({ brightness: Math.max(10, config.brightness - 10) })} /><B label="+" onPress={() => onChange({ brightness: Math.min(100, config.brightness + 10) })} /></View>
    <Text>Orientation</Text>
    <View style={s.row}><B label="plug facing right" active={config.orientation === 'plugFacingRight'} onPress={() => onChange({ orientation: 'plugFacingRight' })} /><B label="plug facing left" active={config.orientation === 'plugFacingLeft'} onPress={() => onChange({ orientation: 'plugFacingLeft' })} /></View>
  </View>;
}

const s = StyleSheet.create({ container: { gap: 8 }, section: { fontSize: 21, fontWeight: '700', marginTop: 12 }, row: { flexDirection: 'row', alignItems: 'center', gap: 5 }, segmented: { flexDirection: 'row', alignSelf: 'flex-start', borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: '#9ca3af' }, input: { flex: 1, borderWidth: 1, borderColor: '#9ca3af', borderRadius: 6, padding: 7, backgroundColor: '#fff' }, button: { padding: 7, borderRadius: 6, backgroundColor: '#e5e7eb' }, activeButton: { backgroundColor: '#9ca3af' }, disabled: { opacity: .35 }, theme: { flexDirection: 'row', justifyContent: 'space-between', padding: 8, borderRadius: 6, borderWidth: 1, borderColor: '#6b7280' }, selected: { borderWidth: 3, borderColor: '#111827' }, check: { fontWeight: '700' } });
