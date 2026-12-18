export type AuthSession = {
  user_id: string;
  email: string | null;
  access_token: string | null;
  refresh_token: string | null;
  expires_in: number | null;
  expires_at: number | null;
};

export type Profile = {
  id: string;
  name: string;
  role: 'staff' | 'admin';
  email: string | null;
  created_at: string;
};

export type CleaningStatus = 'due' | 'done' | 'overdue';

export type AssignedRoom = {
  room_id: string;
  name: string;
  floor: number;
  schedule_id: string;
  status: CleaningStatus;
  window: { start: string; end: string };
};

export type ScanRecord = {
  id: string;
  room_id: string;
  user_id: string;
  scanned_at: string;
  synced_at: string;
  checklist: unknown[] | null;
  photo_url: string | null;
  room_name: string;
  floor: number;
  staff_name: string;
  audit_hash: string | null;
  photo_signed_url: string | null;
};

export type Page<T> = { items: T[]; page: number; limit: number; total: number };

export type ChecklistItem = { item: string; clean: boolean };

export type QueuedScan = {
  user_id: string;
  scan_id: string;
  qr_token: string;
  scanned_at: string;
  checklist: ChecklistItem[];
  photo_uri: string | null;
  status: 'pending' | 'attention';
  attempts: number;
  retry_at: number;
  error_message: string | null;
};
