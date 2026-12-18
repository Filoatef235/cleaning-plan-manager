export type AdminSession = {
  user_id: string;
  email: string | null;
  access_token: string | null;
  refresh_token: string | null;
  expires_in: number | null;
  expires_at: number | null;
};

export type Profile = { id: string; name: string; role: 'staff' | 'admin'; email?: string | null; created_at: string };
export type Room = { id: string; name: string; floor: number; qr_token: string; is_active: boolean; created_at: string };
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
  photo_signed_url: string | null;
  room_name: string;
  floor: number;
  staff_name: string;
  staff_email: string | null;
  audit_hash: string | null;
};
export type Page<T> = { items: T[]; page: number; limit: number; total: number };
export type OverdueItem = { schedule_id: string; room_id: string; room: string; floor: number; assigned_to: string; date: string; window: { start: string; end: string }; status: 'overdue' };
export type AuditResult = { valid: boolean; checked: number; brokenAt?: number };
