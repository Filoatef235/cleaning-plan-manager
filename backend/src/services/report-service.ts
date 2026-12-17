import PDFDocument from 'pdfkit';
import { verifyAuditEntries } from '../lib/audit-hash.js';
import { calculateCleaningStatus, getBusinessDate, getDateAtLocalNoon, getScheduleWindow, isScheduleDueOn, type ScheduleForStatus } from '../lib/room-status.js';
import type { ApiRepository, ScanWithDetails } from './contracts.js';

function escapeCsv(value: unknown): string {
  const text = value === null || value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function scansToCsv(scans: ScanWithDetails[]): string {
  const columns: Array<[string, (scan: ScanWithDetails) => unknown]> = [
    ['room', (scan) => scan.room_name],
    ['floor', (scan) => scan.floor],
    ['staff', (scan) => scan.staff_name],
    ['staff_email', (scan) => scan.staff_email],
    ['scanned_at', (scan) => scan.scanned_at],
    ['synced_at', (scan) => scan.synced_at],
    ['checklist', (scan) => scan.checklist],
    ['photo_reference', (scan) => scan.photo_url],
    ['audit_hash', (scan) => scan.audit_hash],
  ];
  return [columns.map(([name]) => escapeCsv(name)).join(','), ...scans.map((scan) => columns.map(([, getValue]) => escapeCsv(getValue(scan))).join(','))].join('\r\n');
}

export async function scansToPdf(scans: ScanWithDetails[]): Promise<Buffer> {
  const document = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'Cleaning proof report' } });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
  });
  document.fontSize(18).text('Cleaning proof report', { align: 'left' });
  document.moveDown();
  if (scans.length === 0) document.fontSize(11).text('No scans matched the selected room and period.');
  for (const scan of scans) {
    document.fontSize(13).text(`${scan.room_name} · Floor ${scan.floor}`);
    document.fontSize(10).text(`Staff: ${scan.staff_name} (${scan.staff_email ?? 'no email'})`);
    document.text(`Scanned: ${scan.scanned_at}`);
    document.text(`Synced: ${scan.synced_at}`);
    document.text(`Checklist: ${scan.checklist ? JSON.stringify(scan.checklist) : 'None'}`);
    document.text(`Photo reference: ${scan.photo_url ?? 'None'}`);
    document.text(`Audit hash: ${scan.audit_hash ?? 'Unavailable'}`);
    document.moveDown();
    if (document.y > 700) document.addPage();
  }
  document.end();
  return finished;
}

export async function getOverdueReport(repository: Pick<ApiRepository, 'listOverdueSchedules'>, date: string, now: Date, timeZone = 'UTC') {
  const schedules = await repository.listOverdueSchedules(date);
  const targetDate = getDateAtLocalNoon(date, timeZone);
  const today = getBusinessDate(now, timeZone);
  const rows = schedules.filter((schedule) => schedule.is_active && isScheduleDueOn(schedule, targetDate, timeZone)).flatMap((schedule) => {
    const window = getScheduleWindow(schedule, targetDate, timeZone);
    const reference = date < today ? new Date(window.end.getTime() + 1) : now;
    const status = calculateCleaningStatus(schedule, reference, timeZone);
    return status === 'overdue' ? [{
      schedule_id: schedule.schedule_id,
      room_id: schedule.room_id,
      room: schedule.room_name,
      floor: schedule.floor,
      assigned_to: schedule.assigned_to,
      date,
      window: { start: schedule.window_start, end: schedule.window_end },
      status,
    }] : [];
  });
  return { date, items: rows, total: rows.length };
}

export async function getAuditVerification(repository: ApiRepository) {
  const entries = await repository.listAuditEntries();
  return verifyAuditEntries(entries);
}

export function csvContentDisposition(filename: string): string {
  return `attachment; filename="${filename}"`;
}

export function ensurePeriod(from: string | undefined, to: string | undefined): void {
  if (from && to && from > to) throw new Error('Period start must be before period end.');
}

export type OverdueRow = ReturnType<typeof calculateCleaningStatus>;
export type OverdueSchedule = ScheduleForStatus;
