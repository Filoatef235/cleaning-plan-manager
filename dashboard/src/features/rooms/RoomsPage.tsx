import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { ArrowUpRight, CalendarClock, Check, ChevronDown, DoorOpen, Edit3, Plus, Printer, RefreshCw, RotateCcw, UserRound, UsersRound, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiRequest } from '../../lib/api';
import type { Profile, Room, Schedule } from '../../lib/types';
import type { PageProps } from '../../App';

type RoomsData = { rooms: Room[]; schedules: Schedule[]; staff: Profile[] };
const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function scheduleDays(schedule: Schedule): string {
  if (schedule.frequency === 'daily') return 'Every day';
  const days = schedule.days_of_week?.map((day) => weekdayNames[day]).filter(Boolean) ?? [];
  return days.join(', ') || (schedule.frequency === 'weekly' ? 'Weekly' : 'Custom days');
}

export function RoomsPage({ notify }: PageProps) {
  const [data, setData] = useState<RoomsData>({ rooms: [], schedules: [], staff: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [roomEditor, setRoomEditor] = useState<Room | 'new' | null>(null);
  const [scheduleEditor, setScheduleEditor] = useState<{ roomId: string; schedule?: Schedule } | null>(null);
  const [printing, setPrinting] = useState(false);
  const staffRefreshInFlight = useRef(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [rooms, schedules, staff] = await Promise.all([
        apiRequest<{ rooms: Room[] }>('/rooms'),
        apiRequest<{ schedules: Schedule[] }>('/schedules'),
        apiRequest<{ staff: Profile[] }>('/staff'),
      ]);
      setData({ rooms: rooms.rooms, schedules: schedules.schedules, staff: staff.staff });
    } catch (issue) {
      notify(issue instanceof Error ? issue.message : 'Could not load rooms and schedules.', 'error');
    } finally { setLoading(false); setBusy(false); }
  }, [notify]);

  const refreshStaff = useCallback(async () => {
    if (staffRefreshInFlight.current) return;
    staffRefreshInFlight.current = true;
    try {
      const result = await apiRequest<{ staff: Profile[] }>('/staff');
      setData((current) => {
        const unchanged = current.staff.length === result.staff.length
          && current.staff.every((person, index) => person.id === result.staff[index]?.id
            && person.name === result.staff[index]?.name
            && person.email === result.staff[index]?.email);
        return unchanged ? current : { ...current, staff: result.staff };
      });
    } catch {
      // Keep the current staff list if a background refresh temporarily fails.
    } finally {
      staffRefreshInFlight.current = false;
    }
  }, []);

  useEffect(() => {
    void load();
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshStaff();
    };
    const interval = window.setInterval(refreshWhenVisible, 3000);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [load, refreshStaff]);

  const floors = useMemo(() => [...new Set(data.rooms.map((room) => room.floor))].sort((a, b) => a - b), [data.rooms]);
  const staffById = useMemo(() => new Map(data.staff.map((person) => [person.id, person])), [data.staff]);
  const schedulesByRoom = useMemo(() => {
    const groups = new Map<string, Schedule[]>();
    for (const schedule of data.schedules) groups.set(schedule.room_id, [...(groups.get(schedule.room_id) ?? []), schedule]);
    return groups;
  }, [data.schedules]);

  async function updateRoom(room: Room, patch: Partial<Pick<Room, 'is_active'>>) {
    try {
      await apiRequest<Room>(`/rooms/${room.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      notify(room.is_active ? 'Room deactivated.' : 'Room activated.');
      await load();
    } catch (issue) { notify(issue instanceof Error ? issue.message : 'Room could not be updated.', 'error'); }
  }

  async function regenerateQr(room: Room) {
    if (!window.confirm(`Replace the QR code for ${room.name}? The old code will stop working.`)) return;
    try {
      await apiRequest<Room>(`/rooms/${room.id}`, { method: 'PATCH', body: JSON.stringify({ regenerate_qr: true }) });
      notify(`New QR code created for ${room.name}.`);
      await load();
    } catch (issue) { notify(issue instanceof Error ? issue.message : 'QR code could not be renewed.', 'error'); }
  }

  async function saveRoom(values: { name: string; floor: number }, room?: Room) {
    try {
      if (room) await apiRequest<Room>(`/rooms/${room.id}`, { method: 'PATCH', body: JSON.stringify(values) });
      else await apiRequest<Room>('/rooms', { method: 'POST', body: JSON.stringify(values) });
      notify(room ? 'Room details saved.' : 'Room added to the plan.');
      setRoomEditor(null);
      await load();
    } catch (issue) { notify(issue instanceof Error ? issue.message : 'Room could not be saved.', 'error'); }
  }

  async function saveSchedule(roomId: string, values: Omit<Schedule, 'id' | 'is_active'>, schedule?: Schedule) {
    try {
      if (schedule) await apiRequest<Schedule>(`/schedules/${schedule.id}`, { method: 'PATCH', body: JSON.stringify(values) });
      else {
        // The room is provided by the route parameter. The create schema is strict
        // and intentionally rejects room_id in the request body.
        const { room_id: _roomId, ...body } = values;
        await apiRequest<Schedule>(`/rooms/${roomId}/schedules`, { method: 'POST', body: JSON.stringify(body) });
      }
      notify(schedule ? 'Schedule updated.' : 'Staff assignment saved.');
      setScheduleEditor(null);
      await load();
    } catch (issue) { notify(issue instanceof Error ? issue.message : 'Schedule could not be saved.', 'error'); }
  }

  async function toggleSchedule(schedule: Schedule) {
    try {
      await apiRequest<Schedule>(`/schedules/${schedule.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !schedule.is_active }) });
      notify(schedule.is_active ? 'Schedule paused.' : 'Schedule activated.');
      await load();
    } catch (issue) { notify(issue instanceof Error ? issue.message : 'Schedule could not be updated.', 'error'); }
  }

  function printLabels() {
    flushSync(() => setPrinting(true));
    window.setTimeout(() => window.print(), 0);
  }

  useEffect(() => {
    const finishPrint = () => setPrinting(false);
    window.addEventListener('afterprint', finishPrint);
    return () => window.removeEventListener('afterprint', finishPrint);
  }, []);

  return <div className="page-stack">
    <div className="rooms-toolbar no-print"><div className="toolbar-copy"><span className="section-kicker"><span className="live-dot" />ROOM DIRECTORY</span><p>{data.rooms.length} rooms · {floors.length} {floors.length === 1 ? 'floor' : 'floors'} · {data.schedules.filter((schedule) => schedule.is_active).length} active schedules</p></div><div className="toolbar-actions"><button className="button button-quiet" onClick={() => void load()} disabled={busy}><RefreshCw size={15} className={busy ? 'spin-icon' : ''} />Refresh</button><button className="button button-secondary" onClick={printLabels} disabled={!data.rooms.some((room) => room.is_active)}><Printer size={16} />Print QR labels</button><button className="button button-primary" onClick={() => setRoomEditor('new')}><Plus size={17} />Add room</button></div></div>
    {data.staff.length === 0 && !loading ? <div className="notice-card notice-warn no-print"><UsersRound size={18} /><span>No staff accounts are available to assign yet. Staff can register in the mobile app; refresh this page after registration.</span></div> : null}
    {loading ? <div className="rooms-grid">{[1, 2, 3, 4].map((item) => <div className="panel room-skeleton" key={item}><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>)}</div> : data.rooms.length === 0 ? <div className="empty-state-panel"><div className="empty-icon"><DoorOpen size={22} /></div><h2>No rooms yet</h2><p>Add your first room, then set its schedule and staff assignment.</p><button className="button button-primary" onClick={() => setRoomEditor('new')}><Plus size={16} />Add first room</button></div> : <div className="floor-sections">{floors.map((floor) => <section key={floor} className="floor-section"><div className="floor-heading"><div><span className="section-kicker">ROOM GROUP</span><h2>Floor {floor}</h2></div><span className="floor-count">{data.rooms.filter((room) => room.floor === floor).length} spaces</span></div><div className="rooms-grid">{data.rooms.filter((room) => room.floor === floor).map((room) => {
      const schedules = schedulesByRoom.get(room.id) ?? [];
      return <article key={room.id} className={`panel room-panel rounded-2xl border bg-white ${!room.is_active ? 'room-inactive' : ''}`}>
        <div className="room-panel-top"><div className="room-symbol"><DoorOpen size={19} /></div><span className={`status-pill ${room.is_active ? 'status-active' : 'status-paused'}`}>{room.is_active ? 'Active' : 'Inactive'}</span></div>
        <div className="room-title-row"><div><h3>{room.name}</h3><span className="room-floor-label">Floor {room.floor}</span></div><button title="Edit room" aria-label={`Edit ${room.name}`} className="icon-button" onClick={() => setRoomEditor(room)}><Edit3 size={16} /></button></div>
        <div className="room-qr-mini"><QRCodeSVG value={room.qr_token} size={70} level="M" includeMargin /><div><span className="section-kicker">ROOM QR</span><span className="qr-token-short">{room.qr_token.slice(0, 12)}…</span><button className="text-action" onClick={() => void regenerateQr(room)}><RotateCcw size={13} />Renew code</button></div></div>
        <div className="schedule-list"><div className="schedule-list-head"><span>STAFF SCHEDULES</span><button className="text-action" onClick={() => setScheduleEditor({ roomId: room.id })}><Plus size={14} />Assign</button></div>{schedules.length ? schedules.map((schedule) => {
          const person = staffById.get(schedule.assigned_to);
          return <div className={`schedule-row ${!schedule.is_active ? 'schedule-paused' : ''}`} key={schedule.id}><span className="schedule-avatar"><UserRound size={14} /></span><div className="schedule-details"><strong>{person?.name ?? 'Unknown staff'}</strong><span>{scheduleDays(schedule)} · {schedule.window_start.slice(0, 5)}–{schedule.window_end.slice(0, 5)}</span></div><button className="schedule-menu" aria-label={`${schedule.is_active ? 'Pause' : 'Activate'} schedule`} title={schedule.is_active ? 'Pause schedule' : 'Activate schedule'} onClick={() => void toggleSchedule(schedule)}><span className={`tiny-toggle ${schedule.is_active ? 'toggle-on' : ''}`} /></button><button className="icon-button icon-button-small" aria-label="Edit schedule" onClick={() => setScheduleEditor({ roomId: room.id, schedule })}><Edit3 size={14} /></button></div>;
        }) : <div className="no-schedules"><CalendarClock size={15} />No staff assigned</div>}</div>
        <div className="room-card-footer"><span>{schedules.filter((schedule) => schedule.is_active).length} active assignment{schedules.filter((schedule) => schedule.is_active).length === 1 ? '' : 's'}</span><button className="text-action" onClick={() => void updateRoom(room, { is_active: !room.is_active })}>{room.is_active ? 'Deactivate room' : 'Activate room'}<ArrowUpRight size={14} /></button></div>
      </article>;
    })}</div></section>)}</div>}
    {roomEditor ? createPortal(<RoomEditor room={roomEditor === 'new' ? undefined : roomEditor} onClose={() => setRoomEditor(null)} onSave={saveRoom} onRegenerate={regenerateQr} />, document.body) : null}
    {scheduleEditor ? createPortal(<ScheduleEditor roomId={scheduleEditor.roomId} schedule={scheduleEditor.schedule} rooms={data.rooms} staff={data.staff} onClose={() => setScheduleEditor(null)} onSave={saveSchedule} />, document.body) : null}
    {printing ? createPortal(<div className="print-sheet">{data.rooms.filter((room) => room.is_active).map((room) => <article className="print-qr-card" key={room.id}><QRCodeSVG value={room.qr_token} size={168} level="H" includeMargin /><h2>{room.name}</h2><p>Floor {room.floor} · Cleaning check-in</p></article>)}</div>, document.body) : null}
  </div>;
}

function RoomEditor({ room, onClose, onSave, onRegenerate }: { room?: Room | undefined; onClose: () => void; onSave: (values: { name: string; floor: number }, room?: Room) => Promise<void>; onRegenerate: (room: Room) => Promise<void> }) {
  const [name, setName] = useState(room?.name ?? '');
  const [floor, setFloor] = useState(String(room?.floor ?? 1));
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    await onSave({ name: name.trim(), floor: Number(floor) }, room);
    setBusy(false);
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-labelledby="room-editor-title" className="modal-card"><div className="modal-heading"><div><span className="section-kicker">ROOM SETUP</span><h2 id="room-editor-title">{room ? 'Edit room details' : 'Add a room'}</h2></div><button className="icon-button" aria-label="Close" onClick={onClose}><X size={19} /></button></div><form className="form-grid" onSubmit={(event) => void submit(event)}><label className="field-label">Room name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Conference room" maxLength={120} required autoFocus /></label><label className="field-label">Floor<input type="number" value={floor} onChange={(event) => setFloor(event.target.value)} min={-5} max={300} required /></label><div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? <span className="spinner" /> : <Check size={16} />}{room ? 'Save changes' : 'Create room'}</button></div></form>{room ? <div className="modal-danger-zone"><div><strong>QR code</strong><span>Renewing it disables the printed code currently in use.</span></div><button className="button button-danger-outline" onClick={() => void onRegenerate(room)}><RotateCcw size={15} />Renew QR</button></div> : null}</section></div>;
}

function ScheduleEditor({ roomId, schedule, rooms, staff, onClose, onSave }: { roomId: string; schedule?: Schedule | undefined; rooms: Room[]; staff: Profile[]; onClose: () => void; onSave: (roomId: string, values: Omit<Schedule, 'id' | 'is_active'>, schedule?: Schedule) => Promise<void> }) {
  const [selectedRoom, setSelectedRoom] = useState(schedule?.room_id ?? roomId);
  const [assignedTo, setAssignedTo] = useState(schedule?.assigned_to ?? staff[0]?.id ?? '');
  const [frequency, setFrequency] = useState<Schedule['frequency']>(schedule?.frequency ?? 'daily');
  const [days, setDays] = useState<number[]>(schedule?.days_of_week ?? [1]);
  const [start, setStart] = useState(schedule?.window_start.slice(0, 5) ?? '08:00');
  const [end, setEnd] = useState(schedule?.window_end.slice(0, 5) ?? '18:00');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!assignedTo && staff[0]) setAssignedTo(staff[0].id);
  }, [assignedTo, staff]);
  function toggleDay(day: number) { setDays((current) => current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort()); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assignedTo) return;
    setBusy(true);
    await onSave(selectedRoom, { room_id: selectedRoom, assigned_to: assignedTo, frequency, days_of_week: frequency === 'daily' ? null : frequency === 'weekly' ? days.slice(0, 1) : days, window_start: start, window_end: end }, schedule);
    setBusy(false);
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-labelledby="schedule-editor-title" className="modal-card modal-wide"><div className="modal-heading"><div><span className="section-kicker">STAFF ASSIGNMENT</span><h2 id="schedule-editor-title">{schedule ? 'Edit schedule' : 'Assign staff to a room'}</h2></div><button className="icon-button" aria-label="Close" onClick={onClose}><X size={19} /></button></div>{staff.length ? <form className="form-grid schedule-form" onSubmit={(event) => void submit(event)}>{rooms.length > 1 ? <label className="field-label">Room<select value={selectedRoom} onChange={(event) => setSelectedRoom(event.target.value)}>{rooms.map((room) => <option key={room.id} value={room.id}>{room.name} · Floor {room.floor}</option>)}</select><ChevronDown className="select-icon" size={16} /></label> : null}<label className="field-label">Staff member<select autoFocus value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)}>{staff.map((person) => <option key={person.id} value={person.id}>{person.name}{person.email ? ` · ${person.email}` : ''}</option>)}</select><ChevronDown className="select-icon" size={16} /></label><label className="field-label">Repeat<select value={frequency} onChange={(event) => setFrequency(event.target.value as Schedule['frequency'])}><option value="daily">Every day</option><option value="weekly">Weekly</option><option value="custom">Selected days</option></select><ChevronDown className="select-icon" size={16} /></label>{frequency !== 'daily' ? <fieldset className="days-field"><legend>{frequency === 'weekly' ? 'Choose weekday' : 'Choose days'}</legend><div className="day-picker">{weekdayNames.map((day, index) => <button type="button" key={day} className={`day-chip ${days.includes(index) ? 'day-selected' : ''}`} onClick={() => toggleDay(index)}>{day.slice(0, 3)}</button>)}</div></fieldset> : null}<div className="time-fields"><label className="field-label">Start time<input type="time" value={start} onChange={(event) => setStart(event.target.value)} required /></label><label className="field-label">End time<input type="time" value={end} onChange={(event) => setEnd(event.target.value)} required /></label></div><div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy || !assignedTo || (frequency !== 'daily' && !days.length)}>{busy ? <span className="spinner" /> : <Check size={16} />}{schedule ? 'Save schedule' : 'Assign staff'}</button></div></form> : <div className="empty-inline"><div className="empty-check">!</div><strong>No staff accounts found</strong><span>Create a staff account from the mobile app, then return here to assign rooms.</span><button className="button button-quiet button-small" onClick={onClose}>Close</button></div>}</section></div>;
}
