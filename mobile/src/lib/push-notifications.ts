import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { apiRequest } from './api';

const deviceIdKey = 'cleaning-plan-push-device-id';

async function deviceId(): Promise<string> {
  let value = await SecureStore.getItemAsync(deviceIdKey);
  if (!value) {
    value = Crypto.randomUUID();
    await SecureStore.setItemAsync(deviceIdKey, value);
  }
  return value;
}

export async function registerPushDevice(accessToken: string, askPermission: boolean): Promise<void> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') throw new Error('Push alerts are available on Android and iPhone.');
  if (Constants.appOwnership === 'expo') throw new Error('Remote push alerts need the Android development build; Expo Go does not support them on this SDK.');
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && askPermission) permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) throw new Error('Allow notifications in your phone settings to enable overdue alerts.');
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('overdue', {
    name: 'Overdue room reminders', importance: Notifications.AndroidImportance.HIGH, sound: 'default',
  });
  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId ?? process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (!projectId) throw new Error('The EAS project ID is not configured yet.');
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await apiRequest('/notifications/devices', { method: 'POST', token: accessToken,
    body: { device_id: await deviceId(), expo_push_token: token, platform: Platform.OS } });
}

export async function unregisterPushDevice(accessToken: string): Promise<void> {
  const id = await SecureStore.getItemAsync(deviceIdKey);
  if (id) await apiRequest(`/notifications/devices/${id}`, { method: 'DELETE', token: accessToken });
}
