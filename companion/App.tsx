import { useEffect, useMemo, useState } from 'react';
import { SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';

import { ConfigControls } from './src/components/ConfigControls';
import { DevicePreview } from './src/components/DevicePreview';
import { defaultDeviceConfig, type DeviceConfig } from './src/device/config';
import { SimulatorController } from './src/device/simulatorController';
import { simulatorDeviceInfo } from './src/device/deviceInfo';

export default function App() {
  const controller = useMemo(() => new SimulatorController(), []);
  const [config, setConfig] = useState<DeviceConfig>(defaultDeviceConfig);

  useEffect(() => {
    let active = true;
    controller.load().then((loaded) => active && setConfig(loaded));
    return controller.observe(setConfig);
  }, [controller]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}><Text style={styles.title}>Hairclip companion</Text><Text style={styles.indicator}>Simulator mode</Text></View>
        <DevicePreview config={config} />
        <ConfigControls config={config} onChange={(change) => void controller.update(change)} />
        <View style={styles.info}><Text style={styles.infoTitle}>Firmware information</Text><Text>{simulatorDeviceInfo.model}</Text><Text>Firmware: {simulatorDeviceInfo.firmwareVersion}</Text><Text>{simulatorDeviceInfo.source}</Text></View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f3f4f6' }, content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 20, gap: 24 }, header: { gap: 4 }, title: { fontSize: 25, fontWeight: '700' }, indicator: { alignSelf: 'flex-start', borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden', backgroundColor: '#dbeafe', color: '#1d4ed8', fontWeight: '600' }, info: { gap: 4, padding: 12, backgroundColor: '#e5e7eb', borderRadius: 8 }, infoTitle: { fontWeight: '700' },
});
