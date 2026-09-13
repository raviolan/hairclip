import { useEffect, useMemo, useRef, useState } from 'react';
import Slider from '@react-native-community/slider';
import { Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, View, Pressable } from 'react-native';

import { ConfigControls } from './src/components/ConfigControls';
import { DevicePreview } from './src/components/DevicePreview';
import { defaultDeviceConfig, sameDeviceConfig, snapshotDeviceConfig, themeColors, type DeviceConfig } from './src/device/config';
import { simulatorDeviceInfo } from './src/device/deviceInfo';
import type { HairclipDevice } from './src/device/bleTransport';
import { SessionController, type ConnectionState } from './src/device/sessionController';
import { SimulatorController } from './src/device/simulatorController';

type ConnectionFlow = 'idle' | 'scanning' | 'found' | 'choosing' | 'connecting' | 'notFound';

export default function App() {
  const controller = useMemo(() => new SessionController(new SimulatorController()), []);
  const [config, setConfig] = useState<DeviceConfig>(defaultDeviceConfig);
  const [committedConfig, setCommittedConfig] = useState<DeviceConfig>();
  const [connection, setConnection] = useState<ConnectionState>('simulator');
  const [connectionFlow, setConnectionFlow] = useState<ConnectionFlow>('idle');
  const [devices, setDevices] = useState<HairclipDevice[]>([]);
  const [connectedDevice, setConnectedDevice] = useState<HairclipDevice>();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string>();
  const editableRef = useRef(config);
  const committedRef = useRef<DeviceConfig | undefined>(undefined);
  const editedSinceLoad = useRef(false);
  const saveMessageTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scrollRef = useRef<ScrollView | null>(null);
  const deviceCardY = useRef(0);
  const setEditable = (next: DeviceConfig) => { editableRef.current = next; setConfig(next); };
  const setCommitted = (next: DeviceConfig) => { const copy = snapshotDeviceConfig(next); committedRef.current = copy; setCommittedConfig(copy); };

  useEffect(() => {
    let active = true;
    controller.load().then((loaded) => { if (active) setEditable(loaded); });
    const unobserve = controller.observe((next) => setEditable(next));
    const unDevice = controller.observeDevice((received) => {
      const current = editableRef.current;
      const baseline = committedRef.current;
      const hasUnsavedEdits = baseline ? !sameDeviceConfig(current, baseline) : editedSinceLoad.current;
      setCommitted(received);
      if (!hasUnsavedEdits) {
        editedSinceLoad.current = false;
        setEditable(received);
        void controller.update(received);
      }
    });
    const unconnection = controller.observeConnection((state) => { setConnection(state); if (state === 'error') setConnectedDevice(undefined); });
    return () => { active = false; unobserve(); unDevice(); unconnection(); clearTimeout(saveMessageTimer.current); };
  }, [controller]);

  const connected = connection === 'connected';
  const dirty = !!committedConfig && !sameDeviceConfig(config, committedConfig);
  const change = (next: Partial<DeviceConfig>) => { editedSinceLoad.current = true; setSaveMessage(undefined); void controller.update(next); };
  const findHairclip = async () => {
    setDevices([]); setConnectionFlow('scanning');
    const found = await controller.scan();
    if (!found.length) { setConnectionFlow('notFound'); return; }
    setDevices(found);
    setConnectionFlow(found.length === 1 ? 'found' : 'choosing');
  };
  const connect = async (device: HairclipDevice) => {
    setConnectionFlow('connecting');
    const didConnect = await controller.connect(device);
    if (didConnect) { setConnectedDevice(device); setConnectionFlow('idle'); }
    else { setConnectedDevice(undefined); setConnectionFlow('notFound'); }
  };
  const requestDisconnect = () => Alert.alert('Disconnect Hairclip?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Disconnect', style: 'destructive', onPress: () => { setConnectedDevice(undefined); void controller.disconnect(); } },
  ]);
  const save = async () => {
    if (!connected || saving || !dirty) return;
    const sent = snapshotDeviceConfig(editableRef.current);
    setSaving(true); setSaveMessage(undefined);
    try {
      const confirmed = await controller.save(sent);
      setCommitted(confirmed);
      if (sameDeviceConfig(editableRef.current, confirmed)) editedSinceLoad.current = false;
      setSaveMessage('Saved ✓');
      clearTimeout(saveMessageTimer.current);
      saveMessageTimer.current = setTimeout(() => setSaveMessage(undefined), 1800);
    } catch {
      setSaveMessage('Could not save. Try again.');
    } finally { setSaving(false); }
  };

  const headerStatus = connected ? '● Hairclip connected' : connectionFlow === 'scanning' ? 'Looking for your Hairclip…' : connectionFlow === 'connecting' ? 'Connecting…' : 'Not connected';
  const scrollToDevice = () => {
    const target = Math.max(0, deviceCardY.current - 12);
    scrollRef.current?.scrollTo({ y: target, animated: true });
  };
  const renderConnectionAction = () => {
    if (connected) return <View style={styles.connectionLine}><Text style={styles.connectedText}>Hairclip connected</Text><Pressable style={styles.quietButton} onPress={requestDisconnect}><Text style={styles.quietButtonText}>Disconnect</Text></Pressable></View>;
    if (connectionFlow === 'scanning') return <View style={styles.connectionState}><Text style={styles.connectionTitle}>Looking for your Hairclip…</Text><Text style={styles.connectionHint}>This usually takes a few seconds.</Text></View>;
    if (connectionFlow === 'connecting') return <View style={styles.connectionState}><Text style={styles.connectionTitle}>Connecting…</Text><Text style={styles.connectionHint}>Setting up your Hairclip.</Text></View>;
    if (connectionFlow === 'notFound') return <View style={styles.connectionState}><Text style={styles.connectionTitle}>Couldn't find your Hairclip</Text><Text style={styles.connectionHint}>Make sure it is nearby and awake, then try again.</Text><Pressable style={styles.primaryButton} onPress={() => void findHairclip()}><Text style={styles.primaryButtonText}>Try again</Text></Pressable></View>;
    if (connectionFlow === 'found') {
      const device = devices[0];
      return <View style={styles.foundCard}><View><Text style={styles.connectionTitle}>Hairclip found</Text><Text style={styles.technicalName}>{device.name}</Text></View><Pressable style={styles.primaryButton} onPress={() => void connect(device)}><Text style={styles.primaryButtonText}>Connect</Text></Pressable></View>;
    }
    if (connectionFlow === 'choosing') return <View style={styles.connectionState}><Text style={styles.connectionTitle}>Choose your Hairclip</Text>{devices.map((device) => <Pressable key={device.id} style={styles.choice} onPress={() => void connect(device)}><Text style={styles.choiceTitle}>Hairclip</Text><Text style={styles.technicalName}>{device.name}</Text></Pressable>)}</View>;
    return <View style={styles.connectionState}><Text style={styles.connectionTitle}>Ready when you are</Text><Text style={styles.connectionHint}>Find your Hairclip to save changes to the device.</Text><Pressable style={styles.primaryButton} onPress={() => void findHairclip()}><Text style={styles.primaryButtonText}>Find my Hairclip</Text></Pressable></View>;
  };

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" />
    <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
      <View style={styles.header}><Text style={styles.title}>Hairclip companion</Text><Pressable accessibilityRole="button" accessibilityLabel={`${headerStatus}. Open connection controls`} accessibilityHint="Scrolls to connection controls." onPress={scrollToDevice}><Text style={[styles.headerStatus, connected && styles.headerConnected]}>{headerStatus}</Text></Pressable></View>
      <View style={styles.hero}><Text style={styles.eyebrow}>YOUR DISPLAY</Text><DevicePreview config={config} />{config.contentMode === 'text' && <View style={styles.previewColorSwitcher}><Text style={styles.previewColorLabel}>Preview color</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.previewSwatchesScroll} contentContainerStyle={styles.previewSwatches}>{config.quickThemeRotation.map((theme) => { const active = theme === config.theme; const dark = theme === 'BOOBZ'; return <Pressable key={theme} accessibilityRole="radio" accessibilityState={{ selected: active }} accessibilityLabel={`${theme}${active ? ', active preview color' : ', preview color'}`} onPress={() => change({ theme })} style={[styles.previewSwatch, { backgroundColor: themeColors[theme] }, active && styles.previewSwatchActive]}>{active && <Text style={[styles.previewSwatchCheck, dark && styles.previewSwatchCheckDark]}>✓</Text>}</Pressable>; })}</ScrollView></View>}</View>
      <ConfigControls config={config} onChange={change} />
      <View style={styles.card} onLayout={(event) => { deviceCardY.current = event.nativeEvent.layout.y; }}>
        <Text style={styles.sectionTitle}>Device</Text>
        {renderConnectionAction()}
        <View style={styles.divider} />
        <View style={styles.fieldHeader}><Text style={styles.fieldLabel}>Brightness</Text><Text style={styles.valuePill}>{config.brightness}%</Text></View>
        <Slider minimumValue={10} maximumValue={100} step={1} value={config.brightness} minimumTrackTintColor="#111827" maximumTrackTintColor="#d1d5db" thumbTintColor="#111827" onValueChange={(brightness) => change({ brightness })} />
        <View style={styles.sliderLabels}><Text style={styles.scaleLabel}>Dim</Text><Text style={styles.scaleLabel}>Bright</Text></View>
        <Text style={styles.fieldLabel}>Orientation</Text>
        <View style={styles.segmented}><Pressable onPress={() => change({ orientation: 'plugFacingRight' })} style={[styles.segment, config.orientation === 'plugFacingRight' && styles.segmentActive]}><Text style={[styles.segmentText, config.orientation === 'plugFacingRight' && styles.segmentTextActive]}>USB-C right</Text></Pressable><Pressable onPress={() => change({ orientation: 'plugFacingLeft' })} style={[styles.segment, config.orientation === 'plugFacingLeft' && styles.segmentActive]}><Text style={[styles.segmentText, config.orientation === 'plugFacingLeft' && styles.segmentTextActive]}>USB-C left</Text></Pressable></View>
        <Pressable style={styles.detailsToggle} onPress={() => setDetailsOpen((open) => !open)}><Text style={styles.detailsToggleText}>Device details</Text><Text style={styles.detailsChevron}>{detailsOpen ? 'Hide' : 'Show'}</Text></Pressable>
        {detailsOpen && <View style={styles.details}><Text>{simulatorDeviceInfo.model}</Text><Text>Firmware: {simulatorDeviceInfo.firmwareVersion}</Text><Text>{simulatorDeviceInfo.source}</Text>{connected && <><Text>Advertised name: {connectedDevice?.name || 'Hairclip'}</Text><Text selectable>Device ID: {connectedDevice?.id}</Text></>}</View>}
      </View>
    </ScrollView>
    <View style={[styles.saveDock, dirty ? styles.saveDockActive : styles.saveDockQuiet]}>
      {dirty ? <><View style={styles.saveCopy}><Text style={styles.saveTitle}>{saving ? 'Saving…' : 'Changes ready'}</Text><Text style={styles.saveHint}>{connected ? (saveMessage || 'Save your display changes to Hairclip.') : 'Connect your Hairclip to save changes.'}</Text></View><Pressable disabled={!connected || saving} onPress={() => void save()} style={[styles.saveButton, (!connected || saving) && styles.saveButtonDisabled]}><Text style={styles.saveButtonText}>{saving ? 'Saving…' : 'Save to Hairclip'}</Text></Pressable></> : <Text style={styles.cleanSaveText}>{connected ? (saveMessage || 'All changes saved') : 'Not connected'}</Text>}
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f1eb' }, content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: 20, paddingBottom: 132, gap: 20 }, header: { alignItems: 'center', gap: 7, paddingVertical: 5 }, title: { fontSize: 25, fontWeight: '700', color: '#20232a' }, headerStatus: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, overflow: 'hidden', backgroundColor: '#ebe7e1', color: '#6b7280', fontSize: 13, fontWeight: '700' }, headerConnected: { backgroundColor: '#dcfce7', color: '#166534' }, hero: { gap: 8 }, eyebrow: { marginLeft: 3, color: '#78716c', fontSize: 12, fontWeight: '800', letterSpacing: 1.2 }, previewColorSwitcher: { gap: 10, paddingHorizontal: 4 }, previewColorLabel: { color: '#6b7280', fontSize: 12, fontWeight: '700' }, previewSwatchesScroll: { width: '100%' }, previewSwatches: { flexDirection: 'row', gap: 8 }, previewSwatch: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(17,24,39,.3)' }, previewSwatchActive: { borderWidth: 3, borderColor: '#111827', shadowColor: '#111827', shadowOpacity: .2, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 }, previewSwatchCheck: { color: '#111827', fontWeight: '900' }, previewSwatchCheckDark: { color: '#fff' }, card: { gap: 12, padding: 18, borderRadius: 22, backgroundColor: '#fffdf9', borderWidth: 1, borderColor: '#e7e2da', shadowColor: '#443d35', shadowOpacity: .06, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2 }, sectionTitle: { fontSize: 22, fontWeight: '700', color: '#1f2937' }, connectionState: { gap: 8, padding: 13, borderRadius: 14, backgroundColor: '#f8f7f4' }, connectionTitle: { fontSize: 16, fontWeight: '700', color: '#1f2937' }, connectionHint: { color: '#6b7280', lineHeight: 19 }, connectionLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 13, borderRadius: 14, backgroundColor: '#ecfdf5' }, connectedText: { color: '#166534', fontWeight: '700' }, foundCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 13, borderRadius: 14, backgroundColor: '#fffbea', borderWidth: 1, borderColor: '#f4df79' }, technicalName: { marginTop: 3, color: '#6b7280', fontSize: 12 }, primaryButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 12, backgroundColor: '#1f2937' }, primaryButtonText: { color: '#fff', fontWeight: '700' }, quietButton: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 9, backgroundColor: '#fff' }, quietButtonText: { color: '#374151', fontWeight: '700' }, choice: { gap: 2, padding: 12, borderRadius: 11, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb' }, choiceTitle: { fontWeight: '700', color: '#1f2937' }, divider: { height: 1, backgroundColor: '#ebe7e1', marginVertical: 2 }, fieldHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, fieldLabel: { color: '#374151', fontSize: 14, fontWeight: '700' }, valuePill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, overflow: 'hidden', backgroundColor: '#f3f4f6', fontWeight: '700', color: '#1f2937' }, sliderLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -5 }, scaleLabel: { color: '#6b7280', fontSize: 12 }, segmented: { flexDirection: 'row', padding: 4, borderRadius: 13, backgroundColor: '#efede8' }, segment: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 10 }, segmentActive: { backgroundColor: '#1f2937' }, segmentText: { color: '#6b7280', fontWeight: '700' }, segmentTextActive: { color: '#fff' }, detailsToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginTop: 4, paddingHorizontal: 2 }, detailsToggleText: { color: '#4b5563', fontWeight: '700' }, detailsChevron: { color: '#6b7280', fontSize: 13 }, details: { gap: 4, padding: 12, borderRadius: 12, backgroundColor: '#f8f7f4', color: '#6b7280', fontSize: 12 }, saveDock: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#e7e2da', backgroundColor: '#fffdf9', shadowColor: '#443d35', shadowOpacity: .1, shadowRadius: 12, shadowOffset: { width: 0, height: -3 }, elevation: 8 }, saveDockActive: { minHeight: 84 }, saveDockQuiet: { minHeight: 52, justifyContent: 'center' }, saveCopy: { flex: 1, gap: 2 }, saveTitle: { color: '#1f2937', fontWeight: '800' }, saveHint: { color: '#6b7280', fontSize: 12, lineHeight: 16 }, saveButton: { minHeight: 46, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 13, backgroundColor: '#dece11' }, saveButtonDisabled: { opacity: .45 }, saveButtonText: { color: '#111827', fontWeight: '800' }, cleanSaveText: { color: '#78716c', fontSize: 12, fontWeight: '700' },
});
