import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import Slider from '@react-native-community/slider';
import { Alert, Platform, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, View, Pressable, useWindowDimensions } from 'react-native';
import { useFonts } from 'expo-font';
import './src/metroRuntime';

import { ConfigControls } from './src/components/ConfigControls';
import { DevicePreview } from './src/components/DevicePreview';
import { FirmwareAnnouncement } from './src/components/FirmwareAnnouncement';
import { defaultDeviceConfig, sameDeviceConfig, snapshotDeviceConfig, themeColors, type DeviceConfig } from './src/device/config';
import { simulatorDeviceInfo } from './src/device/deviceInfo';
import type { HairclipDevice } from './src/device/bleTransport';
import { SessionController, type ConnectionState } from './src/device/sessionController';
import { SimulatorController } from './src/device/simulatorController';

type ConnectionFlow = 'idle' | 'scanning' | 'found' | 'choosing' | 'connecting' | 'notFound';

export default function App() {
  const webLayout = Platform.OS === 'web';
  const [isFlashRoute, setIsFlashRoute] = useState(() => webLayout && typeof window !== 'undefined' && window.location.pathname === '/flash');
  const [FlashRoute, setFlashRoute] = useState<ComponentType<{ onBack: () => void }> | null>(null);
  const [fontsLoaded, fontsError] = useFonts({
    PressStart2P: require('../assets/fonts/PressStart2P-Regular.ttf'),
    ComicRelief: require('../assets/fonts/Comic_Relief/ComicRelief-Regular.ttf'),
    ComicReliefBold: require('../assets/fonts/Comic_Relief/ComicRelief-Bold.ttf'),
  });
  const [appLoaded, setAppLoaded] = useState(false);
  const controller = useMemo(() => new SessionController(new SimulatorController()), []);
  const [config, setConfig] = useState<DeviceConfig>(defaultDeviceConfig);
  const [committedConfig, setCommittedConfig] = useState<DeviceConfig>();
  const [connection, setConnection] = useState<ConnectionState>('simulator');
  const [connectionFlow, setConnectionFlow] = useState<ConnectionFlow>('idle');
  const [devices, setDevices] = useState<HairclipDevice[]>([]);
  const [connectedDevice, setConnectedDevice] = useState<HairclipDevice>();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [previewPinned, setPreviewPinned] = useState(false);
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
    if (!webLayout) return;
    const syncRoute = () => setIsFlashRoute(window.location.pathname === '/flash');
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, [webLayout]);

  useEffect(() => {
    if (!webLayout || !isFlashRoute || FlashRoute) return;
    let active = true;
    import('./src/firmware/FlashRoute').then(({ default: Route }) => {
      if (active) setFlashRoute(() => Route);
    });
    return () => { active = false; };
  }, [webLayout, isFlashRoute, FlashRoute]);

  const openFlashRoute = () => {
    if (!webLayout) return;
    window.history.pushState({}, '', '/flash');
    setIsFlashRoute(true);
  };
  const returnToCompanion = () => {
    if (!webLayout) return;
    window.history.pushState({}, '', '/');
    setIsFlashRoute(false);
  };

  useEffect(() => {
    let active = true;
    controller.load().then((loaded) => { if (active) { setEditable(loaded); setAppLoaded(true); } }).catch(() => { if (active) setAppLoaded(true); });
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
    if (connection === 'unsupported') return <View style={styles.connectionState}><Text style={styles.connectionTitle}>Bluetooth is unavailable in this browser</Text><Text style={styles.connectionHint}>Open this HTTPS site in Bluefy or another browser with Web Bluetooth support.</Text></View>;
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
  const { width: viewportWidth } = useWindowDimensions();
  const floatingPreviewWidth = Math.min(270, Math.max(148, viewportWidth * 0.44));
  const deviceSection = <View style={styles.card} onLayout={(event) => { deviceCardY.current = event.nativeEvent.layout.y; }}>
    <Text style={styles.sectionTitle}>Device</Text>
    {renderConnectionAction()}
    <View style={styles.fieldHeader}><Text style={styles.fieldLabel}>Brightness</Text><Text style={styles.valuePill}>{config.brightness}%</Text></View>
    <Slider minimumValue={10} maximumValue={100} step={1} value={config.brightness} minimumTrackTintColor="#6c57ad" maximumTrackTintColor="#d9d0e5" thumbTintColor="#25233a" onValueChange={(brightness) => change({ brightness })} />
    <View style={styles.sliderLabels}><Text style={styles.scaleLabel}>Dim</Text><Text style={styles.scaleLabel}>Bright</Text></View>
    <Text style={styles.fieldLabel}>Orientation</Text>
    <View style={styles.segmented}>{webLayout ? <><Pressable onPress={() => change({ orientation: 'plugFacingLeft' })} style={[styles.segment, config.orientation === 'plugFacingLeft' && styles.segmentActive]}><Text style={[styles.segmentText, config.orientation === 'plugFacingLeft' && styles.segmentTextActive]}>USB-C left</Text></Pressable><Pressable onPress={() => change({ orientation: 'plugFacingRight' })} style={[styles.segment, config.orientation === 'plugFacingRight' && styles.segmentActive]}><Text style={[styles.segmentText, config.orientation === 'plugFacingRight' && styles.segmentTextActive]}>USB-C right</Text></Pressable></> : <><Pressable onPress={() => change({ orientation: 'plugFacingRight' })} style={[styles.segment, config.orientation === 'plugFacingRight' && styles.segmentActive]}><Text style={[styles.segmentText, config.orientation === 'plugFacingRight' && styles.segmentTextActive]}>USB-C right</Text></Pressable><Pressable onPress={() => change({ orientation: 'plugFacingLeft' })} style={[styles.segment, config.orientation === 'plugFacingLeft' && styles.segmentActive]}><Text style={[styles.segmentText, config.orientation === 'plugFacingLeft' && styles.segmentTextActive]}>USB-C left</Text></Pressable></>}</View>
    <Pressable style={styles.detailsToggle} onPress={() => setDetailsOpen((open) => !open)}><Text style={styles.detailsToggleText}>Device details</Text><Text style={styles.detailsChevron}>{detailsOpen ? 'Hide' : 'Show'}</Text></Pressable>
    {detailsOpen && <View style={styles.details}><Text style={styles.detailsText}>{simulatorDeviceInfo.model}</Text><Text style={styles.detailsText}>Firmware: {simulatorDeviceInfo.firmwareVersion}</Text><Text style={styles.detailsText}>{simulatorDeviceInfo.source}</Text>{connected && <><Text style={styles.detailsText}>Advertised name: {connectedDevice?.name || 'Hairclip'}</Text><Text selectable style={styles.detailsText}>Device ID: {connectedDevice?.id}</Text></>}</View>}
  </View>;
  const previewSection = <View style={styles.hero}><View style={styles.previewHeading}><Text style={styles.eyebrow}>YOUR DISPLAY</Text>{webLayout && <Pressable accessibilityRole="button" accessibilityState={{ selected: previewPinned }} accessibilityLabel={previewPinned ? 'Unpin display preview' : 'Pin display preview'} onPress={() => setPreviewPinned((pinned) => !pinned)} style={[styles.pinToggle, previewPinned && styles.pinToggleSelected]}><Text style={[styles.pinGlyph, previewPinned && styles.pinGlyphSelected]}>{previewPinned ? '◆' : '◇'}</Text><Text style={[styles.pinLabel, previewPinned && styles.pinLabelSelected]}>{previewPinned ? 'Pinned' : 'Pin preview'}</Text></Pressable>}</View><DevicePreview config={config} />{config.contentMode === 'text' && <View style={styles.previewColorSwitcher}><Text style={styles.previewColorLabel}>Preview color</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.previewSwatchesScroll} contentContainerStyle={styles.previewSwatches}>{config.quickThemeRotation.map((theme) => { const active = theme === config.theme; const dark = theme === 'BOOBZ'; return <Pressable key={theme} accessibilityRole="radio" accessibilityState={{ selected: active }} accessibilityLabel={`${theme}${active ? ', active preview color' : ', preview color'}`} onPress={() => change({ theme })} style={[styles.previewSwatch, { backgroundColor: themeColors[theme] }, active && styles.previewSwatchActive]}>{active && <Text style={[styles.previewSwatchCheck, dark && styles.previewSwatchCheckDark]}>✓</Text>}</Pressable>; })}</ScrollView></View>}</View>;
  const shortcutsSection = <View style={styles.shortcuts}><Text style={styles.shortcutsTitle}>Button shortcuts</Text><View style={styles.shortcutGroup}><Text style={styles.shortcutHeading}>TOP BUTTON</Text><Text style={styles.shortcutLine}><Text style={styles.shortcutAction}>Click</Text> Next message (Text mode)</Text><Text style={styles.shortcutLine}><Text style={styles.shortcutAction}>Hold</Text> Flip orientation</Text></View><View style={styles.shortcutGroup}><Text style={styles.shortcutHeading}>BOTTOM BUTTON</Text><Text style={styles.shortcutLine}><Text style={styles.shortcutAction}>Click</Text> Next color in Text mode{`\n`}       Next Visual Theme in Themes mode</Text><Text style={styles.shortcutLine}><Text style={styles.shortcutAction}>Hold</Text> Switch Text ↔ Themes</Text></View><View style={styles.bothShortcuts}><Text style={styles.shortcutHeading}>BOTH BUTTONS</Text><Text style={styles.shortcutLine}><Text style={styles.shortcutAction}>Click</Text> Battery status</Text><Text style={styles.shortcutLine}><Text style={styles.shortcutAction}>Hold</Text> Sleep</Text></View></View>;

  if (!fontsLoaded && !fontsError) return <SafeAreaView style={styles.safe} />;

  if (webLayout && isFlashRoute) {
    if (!FlashRoute) return <SafeAreaView style={styles.safe}><Text style={styles.connectionHint}>Opening the Hairclip updater…</Text></SafeAreaView>;
    return <FlashRoute onBack={returnToCompanion} />;
  }

  return <SafeAreaView style={styles.safe}>
    <FirmwareAnnouncement ready={webLayout && fontsLoaded && appLoaded && !isFlashRoute} onUpdate={openFlashRoute} />
    <StatusBar barStyle="dark-content" />
    <View pointerEvents="none" style={styles.atmosphere}><View style={styles.atmosphereOrb} /></View>
    <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
      <View style={styles.header}><Text style={styles.title}>Hairclip companion</Text><Pressable accessibilityRole="button" accessibilityLabel={`${headerStatus}. Open connection controls`} accessibilityHint="Scrolls to connection controls." onPress={scrollToDevice}><Text style={[styles.headerStatus, connected && styles.headerConnected]}>{headerStatus}</Text></Pressable></View>
      {webLayout && deviceSection}
      {previewSection}
      <ConfigControls config={config} onChange={change} />
      {!webLayout && deviceSection}
      {webLayout && <>{shortcutsSection}<Pressable accessibilityRole="link" accessibilityLabel="Get latest update" onPress={openFlashRoute} style={styles.updateLink}><Text style={styles.updateLinkText}>Get latest update</Text></Pressable></>}
    </ScrollView>
    {webLayout && previewPinned && <View pointerEvents="box-none" style={styles.floatingPreviewPosition}>
      <View style={[styles.floatingPreviewCard, { width: floatingPreviewWidth }]}>
        <View style={styles.floatingPreviewHeading}><Text style={styles.floatingPreviewTitle}>Live preview</Text><Pressable accessibilityRole="button" accessibilityLabel="Unpin display preview" onPress={() => setPreviewPinned(false)} style={styles.floatingPreviewClose}><Text style={styles.floatingPreviewCloseText}>×</Text></Pressable></View>
        <DevicePreview config={config} compact />
      </View>
    </View>}
    <View style={[styles.saveDock, dirty ? styles.saveDockActive : styles.saveDockQuiet]}>
      {dirty ? <><View style={styles.saveCopy}><Text style={styles.saveTitle}>{saving ? 'Saving…' : 'Changes ready'}</Text><Text style={styles.saveHint}>{connected ? (saveMessage || 'Save your display changes to Hairclip.') : 'Connect your Hairclip to save changes.'}</Text></View><Pressable disabled={!connected || saving} onPress={() => void save()} style={[styles.saveButton, (!connected || saving) && styles.saveButtonDisabled]}><Text style={styles.saveButtonText}>{saving ? 'Saving…' : 'Save to Hairclip'}</Text></Pressable></> : <Text style={styles.cleanSaveText}>{connected ? (saveMessage || 'All changes saved') : 'Not connected'}</Text>}
    </View>
  </SafeAreaView>;
}

const INK = '#25233a';
const MUTED = '#716d80';
const CREAM = '#fffdf8';
const LAVENDER = '#f1edf8';
const BUTTER = '#dece11';

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f4edf5' },
  atmosphere: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' }, atmosphereOrb: { position: 'absolute', width: 260, height: 260, borderRadius: 130, right: -105, top: 210, backgroundColor: '#eadcf0', opacity: .38 },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: 20, paddingBottom: 132, gap: 22 },
  header: { alignItems: 'center', gap: 9, paddingVertical: 8 },
  title: { fontFamily: 'PressStart2P', fontSize: 18, lineHeight: 27, color: INK, textAlign: 'center' },
  headerStatus: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 5, overflow: 'hidden', backgroundColor: '#e9deed', borderWidth: 1, borderColor: '#cbb8d0', color: MUTED, fontFamily: 'ComicReliefBold', fontSize: 12 },
  headerConnected: { backgroundColor: '#dff4e8', borderColor: '#9ac9ae', color: '#246344' },
  hero: { gap: 9 },
  previewHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  eyebrow: { marginLeft: 1, color: '#806686', fontFamily: 'PressStart2P', fontSize: 9, lineHeight: 16, letterSpacing: 1 },
  pinToggle: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, borderRadius: 5, borderWidth: 1, borderColor: '#cbb8d0', backgroundColor: '#fffaf2' }, pinToggleSelected: { borderColor: INK, backgroundColor: '#e9deed' }, pinGlyph: { color: MUTED, fontSize: 16, lineHeight: 18 }, pinGlyphSelected: { color: INK }, pinLabel: { color: MUTED, fontFamily: 'ComicReliefBold', fontSize: 11 }, pinLabelSelected: { color: INK },
  floatingPreviewPosition: { position: 'absolute', top: 8, right: 8, zIndex: 20, alignItems: 'flex-end' }, floatingPreviewCard: { gap: 3, padding: 7, borderRadius: 13, borderWidth: 1, borderColor: '#cbb8d0', backgroundColor: '#fbf6fa', shadowColor: '#25233a', shadowOpacity: .2, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 12 }, floatingPreviewHeading: { minHeight: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 4 }, floatingPreviewTitle: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 11 }, floatingPreviewClose: { width: 30, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 5, backgroundColor: '#e9deed' }, floatingPreviewCloseText: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 21, lineHeight: 24 },
  previewColorSwitcher: { gap: 9, paddingTop: 10, paddingBottom: 4 },
  previewColorLabel: { color: INK, fontFamily: 'PressStart2P', fontSize: 9, lineHeight: 16 },
  previewSwatchesScroll: { width: '100%' },
  previewSwatches: { flexDirection: 'row', gap: 8 },
  previewSwatch: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 999, borderWidth: 1.5, borderColor: 'rgba(37,35,58,.3)' },
  previewSwatchActive: { borderWidth: 3, borderColor: INK, shadowColor: '#8b78a6', shadowOpacity: .22, shadowRadius: 0, shadowOffset: { width: 2, height: 2 }, elevation: 2 },
  previewSwatchCheck: { color: INK, fontWeight: '900' },
  previewSwatchCheckDark: { color: '#fff' },
  card: { gap: 14, paddingVertical: 18, backgroundColor: 'transparent' },
  sectionTitle: { fontFamily: 'PressStart2P', fontSize: 14, lineHeight: 22, color: INK },
  connectionState: { gap: 8, padding: 14, borderRadius: 8, backgroundColor: LAVENDER, borderWidth: 1, borderColor: '#d7c8dd' },
  connectionTitle: { fontFamily: 'ComicReliefBold', fontSize: 16, color: INK },
  connectionHint: { fontFamily: 'ComicRelief', color: MUTED, lineHeight: 20 },
  connectionLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 12, borderLeftWidth: 4, borderColor: '#7cae8e', backgroundColor: '#e5f6ec' },
  connectedText: { color: '#246344', fontFamily: 'ComicReliefBold' },
  foundCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 12, borderLeftWidth: 4, borderColor: '#d5b63e', backgroundColor: '#fff6cf' },
  technicalName: { marginTop: 3, color: MUTED, fontFamily: 'ComicRelief', fontSize: 12 },
  primaryButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 5, backgroundColor: INK, borderWidth: 1, borderColor: '#171627' },
  primaryButtonText: { color: '#fff', fontFamily: 'ComicReliefBold' },
  quietButton: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 5, backgroundColor: '#fffaf2', borderWidth: 1, borderColor: '#cbb8d0' },
  quietButtonText: { color: INK, fontFamily: 'ComicReliefBold' },
  choice: { gap: 2, padding: 13, borderRadius: 6, backgroundColor: '#fffaf2', borderWidth: 1, borderColor: '#d8c8dc' },
  choiceTitle: { fontFamily: 'ComicReliefBold', color: INK },
  fieldHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fieldLabel: { color: INK, fontFamily: 'PressStart2P', fontSize: 9, lineHeight: 16 },
  valuePill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4, overflow: 'hidden', backgroundColor: '#ebe4f5', color: INK, fontFamily: 'ComicReliefBold' },
  sliderLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -5 },
  scaleLabel: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 12 },
  segmented: { flexDirection: 'row', padding: 3, borderRadius: 5, backgroundColor: '#e9e2f2', borderWidth: 1, borderColor: '#cbb8d0' },
  shortcuts: { gap: 10, padding: 12, borderRadius: 7, backgroundColor: '#f1edf8', borderWidth: 1, borderColor: '#d7c8dd' }, shortcutsTitle: { color: INK, fontFamily: 'PressStart2P', fontSize: 9, lineHeight: 16 }, shortcutGroup: { gap: 3 }, shortcutHeading: { color: '#806686', fontFamily: 'PressStart2P', fontSize: 8, lineHeight: 14 }, shortcutLine: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 13, lineHeight: 18 }, shortcutAction: { color: INK, fontFamily: 'ComicReliefBold' }, bothShortcuts: { gap: 3, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#d7c8dd' },
  updateLink: { alignSelf: 'center', paddingVertical: 14, paddingHorizontal: 18, borderRadius: 8, borderWidth: 1, borderColor: '#cbb8d0', backgroundColor: '#fffaf2' }, updateLinkText: { color: INK, fontFamily: 'ComicReliefBold', fontSize: 15, textDecorationLine: 'underline' },
  segment: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 3 },
  segmentActive: { backgroundColor: INK, shadowColor: '#8b78a6', shadowOpacity: .18, shadowRadius: 0, shadowOffset: { width: 2, height: 2 }, elevation: 2 },
  segmentText: { color: MUTED, fontFamily: 'PressStart2P', fontSize: 9, lineHeight: 16 },
  segmentTextActive: { color: '#fff' },
  detailsToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginTop: 4, paddingHorizontal: 3 },
  detailsToggleText: { color: INK, fontFamily: 'PressStart2P', fontSize: 9, lineHeight: 16 },
  detailsChevron: { color: MUTED, fontFamily: 'ComicReliefBold', fontSize: 13 },
  details: { gap: 4, paddingVertical: 10, paddingHorizontal: 12, borderLeftWidth: 2, borderColor: '#cbb8d0', backgroundColor: LAVENDER }, detailsText: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 13, lineHeight: 18 },
  saveDock: { position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#cbb8d0', backgroundColor: '#fbf6fa', shadowColor: '#554469', shadowOpacity: .12, shadowRadius: 10, shadowOffset: { width: 0, height: -4 }, elevation: 8 },
  saveDockActive: { minHeight: 84 }, saveDockQuiet: { minHeight: 52, justifyContent: 'center' }, saveCopy: { flex: 1, gap: 2 }, saveTitle: { color: INK, fontFamily: 'ComicReliefBold' }, saveHint: { color: MUTED, fontFamily: 'ComicRelief', fontSize: 12, lineHeight: 16 }, saveButton: { minHeight: 46, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 5, backgroundColor: BUTTER, borderWidth: 1, borderColor: '#b7a700', shadowColor: '#8f8300', shadowOpacity: .18, shadowRadius: 0, shadowOffset: { width: 2, height: 2 }, elevation: 2 }, saveButtonDisabled: { opacity: .45 }, saveButtonText: { color: INK, fontFamily: 'ComicReliefBold' }, cleanSaveText: { color: MUTED, fontFamily: 'ComicReliefBold', fontSize: 12 },
});
