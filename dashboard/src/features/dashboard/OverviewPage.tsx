import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, CalendarCheck2, Clock3, RefreshCw, UsersRound } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { subscribeToScanFeed, type ScanFeedStatus } from '../../lib/realtime';
import { businessDate, businessWeekday, dateRange, formatDateTime } from '../../lib/dates';
import type { OverdueItem, Page, Profile, Room, Scan, Schedule } from '../../lib/types';
import type { PageProps } from '../../App';

type OverviewData = { cleanings: number; overdue: OverdueItem[]; staffOnDuty: number; scans: Scan[]; rooms: Room[] };

function initials(name: string): string {
  return name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase();
}

export function OverviewPage({ notify }: PageProps) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedStatus, setFeedStatus] = useState<ScanFeedStatus>('connecting');

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const today = businessDate();
      const range = dateRange(today, today);
      const query = new URLSearchParams({ page: '1', limit: '1', from: range.from, to: range.to });
      const recentQuery = new URLSearchParams({ page: '1', limit: '6' });
      const [roomsResult, staffResult, schedulesResult, todayScans, recentScans, overdueResult] = await Promise.all([
        apiRequest<{ rooms: Room[] }>('/rooms'),
        apiRequest<{ staff: Profile[] }>('/staff'),
        apiRequest<{ schedules: Schedule[] }>('/schedules'),
        apiRequest<Page<Scan>>(`/scans?${query}`),
        apiRequest<Page<Scan>>(`/scans?${recentQuery}`),
        apiRequest<{ items: OverdueItem[]; total: number }>(`/reports/overdue?date=${today}`),
      ]);
      const activeRooms = new Set(roomsResult.rooms.filter((room) => room.is_active).map((room) => room.id));
      const weekday = businessWeekday(today);
      const onDuty = new Set(schedulesResult.schedules.filter((schedule) => schedule.is_active && activeRooms.has(schedule.room_id) && (schedule.frequency === 'daily' || schedule.days_of_week?.includes(weekday))).map((schedule) => schedule.assigned_to));
      setData({ cleanings: todayScans.total, overdue: overdueResult.items, staffOnDuty: [...onDuty].filter((id) => staffResult.staff.some((person) => person.id === id)).length, scans: recentScans.items, rooms: roomsResult.rooms });
    } catch (issue) {
      notify(issue instanceof Error ? issue.message : 'Could not load the dashboard.', 'error');
    } finally { setLoading(false); setBusy(false); }
  }, [notify]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => subscribeToScanFeed(() => { void load(); }, setFeedStatus), [load]);

  const totalRooms = data?.rooms.filter((room) => room.is_active).length ?? 0;
  const doneCount = Math.min(data?.cleanings ?? 0, totalRooms);
  const progress = totalRooms ? Math.min(100, Math.round(doneCount / totalRooms * 100)) : 0;

  return <div className="page-stack">
    <div className="overview-toolbar no-print"><span className="section-kicker"><span className="live-dot" />TODAY AT A GLANCE</span><span role="status" aria-live="polite" className="panel-subtitle">{feedStatus === 'connected' ? 'Live scan feed connected' : feedStatus === 'connecting' ? 'Connecting to live scan feed…' : feedStatus === 'disabled' ? 'Live scan feed not configured' : 'Live scan feed reconnecting'}</span><button className="button button-quiet button-small" onClick={() => void load()} disabled={busy}><RefreshCw size={15} className={busy ? 'spin-icon' : ''} />Refresh</button></div>
    <section className="kpi-grid grid gap-4" aria-label="Cleaning metrics">
      <article className="kpi-card kpi-primary rounded-2xl border bg-white"><div className="kpi-top"><span>Cleanings today</span><span className="kpi-icon"><CalendarCheck2 size={18} /></span></div>{loading ? <div className="skeleton skeleton-number" /> : <strong className="kpi-value">{data?.cleanings ?? 0}</strong>}<div className="kpi-foot"><span className="kpi-trend"><ArrowUpRight size={15} />Live count</span><span>verified scans</span></div></article>
      <article className="kpi-card"><div className="kpi-top"><span>Overdue rooms</span><span className="kpi-icon kpi-icon-warn"><Clock3 size={18} /></span></div>{loading ? <div className="skeleton skeleton-number" /> : <strong className={`kpi-value ${(data?.overdue.length ?? 0) ? 'text-warn' : ''}`}>{data?.overdue.length ?? 0}</strong>}<div className="kpi-foot"><span>{data?.overdue.length ? 'Needs attention' : 'All clear so far'}</span><span>today</span></div></article>
      <article className="kpi-card"><div className="kpi-top"><span>Staff on duty</span><span className="kpi-icon kpi-icon-blue"><UsersRound size={18} /></span></div>{loading ? <div className="skeleton skeleton-number" /> : <strong className="kpi-value">{data?.staffOnDuty ?? 0}</strong>}<div className="kpi-foot"><span>Assigned schedules</span><span>today</span></div></article>
      <article className="kpi-card"><div className="kpi-top"><span>Active rooms</span><span className="kpi-icon kpi-icon-violet"><Activity size={18} /></span></div>{loading ? <div className="skeleton skeleton-number" /> : <strong className="kpi-value">{totalRooms}</strong>}<div className="kpi-foot"><span>Across all floors</span><span>{data?.rooms.length ?? 0} total</span></div></article>
    </section>
    <section className="overview-grid">
      <article className="panel progress-panel"><div className="panel-heading"><div><span className="section-kicker">DAILY PROGRESS</span><h2>Today’s cleaning plan</h2></div><span className="date-chip">{new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Africa/Cairo' }).format(new Date())}</span></div><div className="progress-copy"><strong>{loading ? '—' : `${progress}%`}</strong><span>{doneCount} of {totalRooms} assigned rooms cleaned</span></div><div className="progress-track"><div className="progress-fill" style={{ width: `${progress}%` }} /></div><div className="progress-legend"><span><i className="legend-dot done-dot" />Completed <strong>{doneCount}</strong></span><span><i className="legend-dot due-dot" />Remaining <strong>{Math.max(0, totalRooms - doneCount)}</strong></span></div><div className="plan-note"><span className="note-mark"><CalendarCheck2 size={15} /></span><span>Counts update from scans recorded for the current business day.</span><ArrowDownRight size={16} /></div></article>
      <article className="panel attention-panel"><div className="panel-heading"><div><span className="section-kicker">FOLLOW UP</span><h2>Needs attention</h2></div><span className="count-badge">{data?.overdue.length ?? 0}</span></div>{loading ? <div className="skeleton-list"><div className="skeleton" /><div className="skeleton" /></div> : data?.overdue.length ? <div className="attention-list">{data.overdue.slice(0, 4).map((item) => <div className="attention-item" key={item.schedule_id}><div className="attention-symbol"><Clock3 size={17} /></div><div className="attention-info"><strong>{item.room}</strong><span>Floor {item.floor} · window ended {item.window.end.slice(0, 5)}</span></div><span className="status-pill status-overdue">Overdue</span></div>)}</div> : <div className="empty-inline"><div className="empty-check">✓</div><strong>Nothing overdue</strong><span>Scheduled rooms are on track.</span></div>}</article>
    </section>
    <section className="panel recent-panel"><div className="panel-heading"><div><span className="section-kicker">LATEST ACTIVITY</span><h2>Recent cleanings</h2></div><span className="panel-subtitle">Newest verified scans</span></div>{loading ? <div className="table-skeleton"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div> : <div className="table-wrap"><table className="data-table"><thead><tr><th>Room</th><th>Staff member</th><th>Floor</th><th>Scanned at</th><th>Proof</th></tr></thead><tbody>{data?.scans.length ? data.scans.map((scan) => <tr key={scan.id}><td><div className="table-primary">{scan.room_name}</div><span className="table-secondary">{scan.id.slice(0, 8)}</span></td><td><div className="staff-cell"><span className="mini-avatar">{initials(scan.staff_name)}</span><div><div className="table-primary">{scan.staff_name}</div><span className="table-secondary">{scan.staff_email ?? 'Cleaning staff'}</span></div></div></td><td><span className="floor-pill">Floor {scan.floor}</span></td><td>{formatDateTime(scan.scanned_at)}</td><td>{scan.photo_signed_url ? <a className="proof-link" href={scan.photo_signed_url} target="_blank" rel="noreferrer">View photo <ArrowRight size={14} /></a> : <span className="muted-cell">No photo</span>}</td></tr>) : <tr><td colSpan={5}><div className="table-empty">No scans have been recorded yet.</div></td></tr>}</tbody></table></div>}</section>
  </div>;
}
