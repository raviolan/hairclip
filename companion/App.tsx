import { useEffect, useMemo, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, View, Pressable } from 'react-native';

import { ConfigControls } from './src/components/ConfigControls';
import { DevicePreview } from './src/components/DevicePreview';
import { defaultDeviceConfig, type DeviceConfig } from './src/device/config';
import { SimulatorController } from './src/device/simulatorController';
import { simulatorDeviceInfo } from './src/device/deviceInfo';
import { SessionController, type ConnectionState } from './src/device/sessionController';
import type { HairclipDevice } from './src/device/bleTransport';

export default function App() {
  const controller = useMemo(() => new SessionController(new SimulatorController()), []);
  const [config, setConfig] = useState<DeviceConfig>(defaultDeviceConfig);
  const [connection, setConnection] = useState<ConnectionState>('simulator');
  const [devices, setDevices] = useState<HairclipDevice[]>([]);
  const [connectedDevice, setConnectedDevice] = useState<HairclipDevice>();

  useEffect(() => {
    let active = true;
    controller.load().then((loaded) => active && setConfig(loaded));
    const unobserve = controller.observe(setConfig);
    const unconnection = controller.observeConnection((state) => {
      setConnection(state);
      if (state === 'error') setConnectedDevice(undefined);
    });
    return () => { active = false; unobserve(); unconnection(); };
  }, [controller]);

  const requestDisconnect = () => Alert.alert('Disconnect Hairclip?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Disconnect', style: 'destructive', onPress: () => { setConnectedDevice(undefined); void controller.disconnect(); } },
  ]);
  const connect = async (device: HairclipDevice) => {
    const connected = await controller.connect(device);
    if (connected) setConnectedDevice(device);
    else setConnectedDevice(undefined);
  };
  const status = connection === 'connected' ? 'Connected' : connection === 'searching' ? 'Searching…' : connection === 'connecting' ? 'Connecting…' : connection === 'error' ? 'Connection failed' : 'Simulator mode';

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" />
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>Hairclip companion</Text>
        <Text style={styles.indicator}>{status}</Text>
        {connection === 'connected' ? <View style={styles.connectedRow}><Text numberOfLines={1}>{connectedDevice?.name || connectedDevice?.id || 'Hairclip'}</Text><Pressable style={styles.connect} onPress={requestDisconnect}><Text>Disconnect</Text></Pressable></View> : <>
          <Pressable style={styles.connect} onPress={() => void controller.scan().then(setDevices)}><Text>Connect Hairclip</Text></Pressable>
          {devices.map((device) => <Pressable key={device.id} style={styles.connect} onPress={() => void connect(device)}><Text>{device.name}</Text></Pressable>)}
        </>}
      </View>
      <DevicePreview config={config} />
      <ConfigControls config={config} onChange={(change) => void controller.update(change)} />
      <View style={styles.info}><Text style={styles.infoTitle}>Firmware information</Text><Text>{simulatorDeviceInfo.model}</Text><Text>Firmware: {simulatorDeviceInfo.firmwareVersion}</Text><Text>{simulatorDeviceInfo.source}</Text></View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f3f4f6' }, content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 20, gap: 24 }, header: { gap: 8 }, title: { alignSelf: 'center', fontSize: 25, fontWeight: '700' }, indicator: { alignSelf: 'flex-start', borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden', backgroundColor: '#dbeafe', color: '#1d4ed8', fontWeight: '600' }, connect: { alignSelf: 'flex-start', padding: 8, borderRadius: 6, backgroundColor: '#d1d5db' }, connectedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, info: { gap: 4, padding: 12, backgroundColor: '#e5e7eb', borderRadius: 8 }, infoTitle: { fontWeight: '700' },
});
