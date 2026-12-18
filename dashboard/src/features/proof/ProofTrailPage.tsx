import { useCallback, useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, BadgeCheck, CalendarDays, FileDown, FileText, Filter, Image as ImageIcon, RefreshCw, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { apiRequest, downloadFile } from '../../lib/api';
import { subscribeToScanFeed } from '../../lib/realtime';
import { addDays, businessDate, dateRange, formatDateTime } from '../../lib/dates';
import type { AuditResult, OverdueItem, Page, Profile, Room, Scan } from '../../lib/types';
import type { PageProps } from '../../App';

const pageSize = 25;

export function ProofTrailPage({ notify }: PageProps) {
  const today = businessDate();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [staff, setStaff] = useState<Profile[]>([]);
  const [records, setRecords] = useState<Scan[]>([]);
  const [overdue, setOverdue] = useState<OverdueItem[]>([]);
  const [audit, setAudit] = useState<AuditResult | null>(null);
  const [mode, setMode] = useState<'scans' | 'overdue'>('scans');
  const [roomId, setRoomId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [from, setFrom] = useState(addDays(today, -7));
  const [to, setTo] = useState(today);
  const [overdueDate, setOverdueDate] = useState(today);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [moreLoading, setMoreLoading] = useState(false);
  const [photo, setPhoto] = useState<Scan | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadLookups = useCallback(async () => {
    try {
      const [roomResult, staffResult, auditResult] = await Promise.all([
        apiRequest<{ rooms: Room[] }>('/rooms'),
        apiRequest<{ staff: Profile[] }>('/staff'),
        apiRequest<AuditResult>('/audit/verify'),
      ]);
      setRooms(roomResult.rooms);
      setStaff(staffResult.staff);
      setAudit(auditResult);
    } catch (issue) { notify(issue instanceof Error ? issue.message : 'Could not load proof trail filters.', 'error'); }
  }, [notify]);

  const loadScans = useCallback(async (nextPage = 1, append = false) => {
    setLoading(!append);
    setMoreLoading(append);
    const query = new URLSearchParams({ page: String(nextPage), limit: String(pageSize) });
    if (roomId) query.set('room_id', roomId);
    if (staffId) query.set('staff_id', staffId);
    if (from) query.set('from', dateRange(from, from).from);
    if (to) query.set('to', dateRange(to, to).to);
    try {
      const result = await apiRequest<Page<Scan>>(`/scans?${query}`);
      setRecords((current) => append ? [...current, ...result.items] : result.items);
      setTotal(result.total);
      setPage(result.page);
    } catch (issue) { notify(issue instanceof Error ? issue.message : 'Could not load scan proof.', 'error'); }
    finally { setLoading(false); setMoreLoading(false); }
  }, [from, notify, roomId, staffId, to]);

  const loadOverdue = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<{ items: OverdueItem[]; total: number }>(`/reports/overdue?date=${overdueDate}`);
      setOverdue(result.items);
    } catch (issue) { notify(issue instanceof Error ? issue.message : 'Could not load overdue cleanings.', 'error'); }
    finally { setLoading(false); }
  }, [notify, overdueDate]);

  useEffect(() => { void loadLookups(); }, [loadLookups]);
  useEffect(() => { if (mode === 'scans') void loadScans(); else void loadOverdue(); }, [mode, loadOverdue, loadScans]);
  useEffect(() => {
    if (mode !== 'scans') return;
    return subscribeToScanFeed(() => { void loadScans(); }, () => undefined);
  }, [loadScans, mode]);

  async function exportProof(format: 'pdf' | 'csv') {
    setExporting(true);
    const query = new URLSearchParams({ format });
    if (roomId) query.set('room_id', roomId);
    if (staffId) query.set('staff_id', staffId);
    if (from) query.set('from', dateRange(from, from).from);
    if (to) query.set('to', dateRange(to, to).to);
    try {
      await downloadFile(`/reports/proof?${query}`, `cleaning-proof-${from || 'all'}-${to || 'dates'}.${format}`);
      notify(`${format.toUpperCase()} proof report downloaded.`);
    } catch (issue) { notify(issue instanceof Error ? issue.message : 'The report could not be exported.', 'error'); }
    finally { setExporting(false); }
  }

  return <div className="page-stack">
    <section className={`audit-banner ${audit?.valid ? 'audit-valid' : audit ? 'audit-invalid' : 'audit-loading'}`}><div className="audit-icon">{audit?.valid ? <ShieldCheck size={21} /> : audit ? <ShieldAlert size={21} /> : <RefreshCw size={19} className="spin-icon" />}</div><div className="audit-copy"><strong>{audit?.valid ? 'Audit chain verified' : audit ? 'Audit chain needs review' : 'Verifying audit chain…'}</strong><span>{audit ? `${audit.checked.toLocaleString()} audit entr${audit.checked === 1 ? 'y' : 'ies'} checked${audit.brokenAt ? ` · first mismatch at entry ${audit.brokenAt}` : ''}` : 'Checking the integrity of every recorded cleaning.'}</span></div><span className="audit-status">{audit?.valid ? <><BadgeCheck size={15} /> VERIFIED</> : audit ? 'CHECK REQUIRED' : 'CHECKING'}</span></section>
    <div className="proof-toolbar"><div className="segmented-control"><button className={mode === 'scans' ? 'selected' : ''} onClick={() => setMode('scans')}><FileText size={16} />Scan proof</button><button className={mode === 'overdue' ? 'selected' : ''} onClick={() => setMode('overdue')}><CalendarDays size={16} />Overdue view</button></div>{mode === 'scans' ? <div className="export-actions"><button className="button button-quiet button-small" onClick={() => void exportProof('csv')} disabled={exporting}><ArrowDownToLine size={15} />Export CSV</button><button className="button button-primary button-small" onClick={() => void exportProof('pdf')} disabled={exporting}><FileDown size={15} />Export PDF</button></div> : null}</div>
    {mode === 'scans' ? <>
      <section className="panel filter-panel"><div className="filter-title"><span className="filter-symbol"><Filter size={16} /></span><div><strong>Filter cleaning records</strong><span>Narrow proof by room, staff member, or date range.</span></div></div><div className="filter-fields"><label className="field-label">Room<select value={roomId} onChange={(event) => setRoomId(event.target.value)}><option value="">All rooms</option>{rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label><label className="field-label">Staff<select value={staffId} onChange={(event) => setStaffId(event.target.value)}><option value="">All staff</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label><label className="field-label">From<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></label><label className="field-label">To<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></label><button className="button button-secondary apply-filter" onClick={() => void loadScans()}><Filter size={15} />Apply filters</button></div></section>
      <section className="panel proof-table-panel"><div className="panel-heading"><div><span className="section-kicker">VERIFIED ACTIVITY</span><h2>Scan records</h2></div><span className="panel-subtitle">{total.toLocaleString()} result{total === 1 ? '' : 's'}</span></div>{loading ? <div className="table-skeleton"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div> : <div className="table-wrap"><table className="data-table proof-table"><thead><tr><th>Room & scan</th><th>Staff</th><th>Scanned at</th><th>Checklist</th><th>Photo</th><th>Audit hash</th></tr></thead><tbody>{records.length ? records.map((scan) => <tr key={scan.id}><td><div className="table-primary">{scan.room_name}</div><span className="table-secondary">Floor {scan.floor} · {scan.id.slice(0, 8)}</span></td><td><div className="table-primary">{scan.staff_name}</div><span className="table-secondary">{scan.staff_email ?? 'Staff account'}</span></td><td><div>{formatDateTime(scan.scanned_at)}</div><span className="table-secondary">Synced {formatDateTime(scan.synced_at)}</span></td><td><span className="checklist-count">{scan.checklist?.length ?? 0} checked</span></td><td>{scan.photo_signed_url ? <button className="photo-action" onClick={() => setPhoto(scan)}><ImageIcon size={15} />Preview</button> : <span className="muted-cell">—</span>}</td><td><span className="hash-value" title={scan.audit_hash ?? 'No audit hash'}>{scan.audit_hash ? `${scan.audit_hash.slice(0, 12)}…` : 'Unavailable'}</span></td></tr>) : <tr><td colSpan={6}><div className="table-empty">No scans match these filters.</div></td></tr>}</tbody></table></div>}{!loading && records.length < total ? <div className="table-more"><button className="button button-quiet button-small" disabled={moreLoading} onClick={() => void loadScans(page + 1, true)}>{moreLoading ? <span className="spinner" /> : <ArrowDownToLine size={15} />}Load more records</button><span>Showing {records.length} of {total}</span></div> : null}</section>
    </> : <section className="panel overdue-panel"><div className="overdue-heading"><div><span className="section-kicker">MISSED CLEANINGS</span><h2>Overdue schedules</h2><p>Rooms whose cleaning window ended without a confirmed scan.</p></div><label className="field-label overdue-date">Business date<input type="date" value={overdueDate} max={today} onChange={(event) => setOverdueDate(event.target.value)} /></label></div>{loading ? <div className="table-skeleton"><div className="skeleton" /><div className="skeleton" /></div> : overdue.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Room</th><th>Assigned staff</th><th>Date</th><th>Cleaning window</th><th>Status</th></tr></thead><tbody>{overdue.map((item) => <tr key={item.schedule_id}><td><div className="table-primary">{item.room}</div><span className="table-secondary">Floor {item.floor}</span></td><td>{staff.find((person) => person.id === item.assigned_to)?.name ?? 'Unknown staff'}</td><td>{item.date}</td><td>{item.window.start.slice(0, 5)}–{item.window.end.slice(0, 5)}</td><td><span className="status-pill status-overdue">Overdue</span></td></tr>)}</tbody></table></div> : <div className="empty-inline overdue-empty"><div className="empty-check">✓</div><strong>No overdue rooms for this date</strong><span>All scheduled cleanings have a scan on record.</span></div>}</section>}
    {photo?.photo_signed_url ? <div className="modal-backdrop photo-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPhoto(null); }}><section role="dialog" aria-modal="true" aria-label={`Photo proof for ${photo.room_name}`} className="photo-modal"><div className="photo-modal-heading"><div><strong>{photo.room_name}</strong><span>{photo.staff_name} · {formatDateTime(photo.scanned_at)}</span></div><button className="icon-button" aria-label="Close preview" onClick={() => setPhoto(null)}><X size={19} /></button></div><img src={photo.photo_signed_url} alt={`Cleaning evidence for ${photo.room_name}`} /><a className="text-action" href={photo.photo_signed_url} target="_blank" rel="noreferrer">Open signed image <ArrowUpRight size={15} /></a></section></div> : null}
  </div>;
}
