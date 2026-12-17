import * as FileSystem from 'expo-file-system/legacy';
import { randomUUID } from 'expo-crypto';

export async function persistPhoto(uri: string): Promise<string> {
  const folder = `${FileSystem.documentDirectory}pending-photos/`;
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  const suffix = uri.split('.').pop()?.split(/[?#]/)[0]?.toLowerCase();
  const extension = suffix && ['jpg', 'jpeg', 'png', 'webp'].includes(suffix) ? suffix : 'jpg';
  const destination = `${folder}${randomUUID()}.${extension}`;
  await FileSystem.copyAsync({ from: uri, to: destination });
  return destination;
}
