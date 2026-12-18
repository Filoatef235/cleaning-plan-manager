import type { Environment } from '../config/env.js';
import type { AuditEntry } from '../lib/audit-hash.js';
import type { ScheduleForStatus } from '../lib/room-status.js';

export type AppRole = 'staff' | 'admin';

export type Identity = {
  id: string;
  email: string | null;
  role: AppRole;
};

export type Profile = {
  id: string;
  name: string;
  role: AppRole;
  created_at: string;
};

export type Room = {
  id: string;
  name: string;
  floor: number;
  qr_token: string;
  is_active: boolean;
  created_at: string;
};

export type Schedule = {
  id: string;
  room_id: string;
  assigned_to: string;
  frequency: 'daily' | 'weekly' | 'custom';
  days_of_week: number[] | null;
  window_start: string;
  window_end: string;
  is_active: boolean;
};

export type Scan = {
  id: string;
  room_id: string;
  user_id: string;
  scanned_at: string;
  synced_at: string;
  checklist: unknown[] | null;
  photo_url: string | null;
};

export type ScanWithDetails = Scan & {
  room_name: string;
  floor: number;
  staff_name: string;
  staff_email: string | null;
  audit_hash: string | null;
};

export type Page<T> = {
  items: T[];
  page: number;
  limit: number;
  total: number;
};

export type ScanInput = {
  scan_id: string;
  qr_token: string;
  scanned_at: string;
  checklist?: unknown[] | undefined;
};

export type RoomPatch = {
  name?: string | undefined;
  floor?: number | undefined;
  is_active?: boolean | undefined;
  qrToken?: string | undefined;
};

export type SchedulePatch = {
  room_id?: string | undefined;
  assigned_to?: string | undefined;
  frequency?: Schedule['frequency'] | undefined;
  days_of_week?: number[] | null | undefined;
  window_start?: string | undefined;
  window_end?: string | undefined;
  is_active?: boolean | undefined;
};

export type AuthSession = {
  user_id: string;
  email: string | null;
  access_token: string | null;
  refresh_token: string | null;
  expires_in: number | null;
  expires_at: number | null;
};

export interface ApiRepository {
  healthCheck(): Promise<void>;
  getProfile(userId: string): Promise<Profile | null>;
  listRooms(): Promise<Room[]>;
  getRoom(roomId: string): Promise<Room | null>;
  getRoomByQrToken(qrToken: string): Promise<Room | null>;
  createRoom(input: { name: string; floor: number; qrToken: string }): Promise<Room>;
  updateRoom(roomId: string, input: RoomPatch): Promise<Room | null>;
  listStaff(): Promise<Profile[]>;
  listSchedules(): Promise<Schedule[]>;
  listMyRoomSchedules(userId: string, date: string): Promise<ScheduleForStatus[]>;
  hasExactActiveSchedule(schedule: Omit<Schedule, 'id' | 'is_active'>, excludingId?: string): Promise<boolean>;
  createSchedule(input: Omit<Schedule, 'id' | 'is_active'>): Promise<Schedule>;
  getSchedule(scheduleId: string): Promise<Schedule | null>;
  updateSchedule(scheduleId: string, input: SchedulePatch): Promise<Schedule | null>;
  recordScan(input: ScanInput, userId: string): Promise<{ scan: Scan; audit_hash: string | null; created: boolean }>;
  getScan(scanId: string): Promise<Scan | null>;
  updateScanPhoto(scanId: string, photoPath: string): Promise<Scan | null>;
  listMyScans(userId: string, page: number, limit: number): Promise<Page<ScanWithDetails>>;
  listScans(filters: { room_id?: string | undefined; staff_id?: string | undefined; from?: string | undefined; to?: string | undefined; page: number; limit: number }): Promise<Page<ScanWithDetails>>;
  listOverdueSchedules(date: string): Promise<ScheduleForStatus[]>;
  listProofScans(filters: { room_id?: string | undefined; staff_id?: string | undefined; from?: string | undefined; to?: string | undefined }): Promise<ScanWithDetails[]>;
  listAuditEntries(): Promise<AuditEntry[]>;
}

export interface AuthGateway {
  register(input: { name: string; email: string; password: string }): Promise<AuthSession>;
  login(input: { email: string; password: string }): Promise<AuthSession>;
  refresh(refreshToken: string): Promise<AuthSession>;
  forgotPassword(email: string): Promise<void>;
  verifyAccessToken(token: string): Promise<Identity>;
}

export interface PhotoStorage {
  upload(path: string, data: Buffer, contentType: string): Promise<void>;
  createSignedUrl(path: string): Promise<string>;
}

export type ApiDependencies = {
  config: Environment;
  repository: ApiRepository;
  auth: AuthGateway;
  photoStorage: PhotoStorage;
  clock?: (() => Date) | undefined;
  close?: () => Promise<void>;
  pushNotifications?: {
    registerDevice(userId: string, input: { device_id: string; expo_push_token: string; platform: 'android' | 'ios' }): Promise<void>;
    removeDevice(userId: string, deviceId: string): Promise<void>;
    sendOverdue(): Promise<{ queued: number; sent: number; failed: number }>;
    checkReceipts(): Promise<void>;
    close?(): void;
  };
};
