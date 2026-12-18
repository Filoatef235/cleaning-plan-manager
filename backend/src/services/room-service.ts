import { ApiError } from '../lib/errors.js';
import { generateQrToken } from '../lib/qr-token.js';
import { calculateCleaningStatus, getBusinessDate, isScheduleDueOn } from '../lib/room-status.js';
import type { ApiRepository, RoomPatch, Schedule, SchedulePatch } from './contracts.js';

export async function getMyRooms(repository: ApiRepository, userId: string, now: Date, timeZone = 'UTC') {
  const date = getBusinessDate(now, timeZone);
  const schedules = await repository.listMyRoomSchedules(userId, date);
  return schedules
    .filter((schedule) => isScheduleDueOn(schedule, now, timeZone))
    .map((schedule) => ({
      room_id: schedule.room_id,
      name: schedule.room_name,
      floor: schedule.floor,
      schedule_id: schedule.schedule_id,
      status: calculateCleaningStatus(schedule, now, timeZone),
      window: { start: schedule.window_start, end: schedule.window_end },
    }));
}

export async function createRoom(repository: ApiRepository, input: { name: string; floor: number }) {
  return repository.createRoom({ ...input, qrToken: generateQrToken() });
}

export async function updateRoom(repository: ApiRepository, roomId: string, input: RoomPatch & { regenerate_qr?: boolean | undefined }) {
  const { regenerate_qr: regenerateQr, ...fields } = input;
  const room = await repository.updateRoom(roomId, {
    ...fields,
    ...(regenerateQr ? { qrToken: generateQrToken() } : {}),
  });
  if (!room) throw new ApiError(404, 'Not Found', 'Room was not found.');
  return room;
}

export async function createSchedule(repository: ApiRepository, roomId: string, input: {
  assigned_to: string;
  frequency: Schedule['frequency'];
  days_of_week: number[] | null;
  window_start: string;
  window_end: string;
}) {
  const [room, profile] = await Promise.all([repository.getRoom(roomId), repository.getProfile(input.assigned_to)]);
  if (!room) throw new ApiError(404, 'Not Found', 'Room was not found.');
  if (!profile || profile.role !== 'staff') throw new ApiError(404, 'Not Found', 'Staff profile was not found.');
  const schedule = {
    room_id: roomId,
    ...input,
    days_of_week: input.days_of_week ? [...input.days_of_week].sort((a, b) => a - b) : null,
  };
  if (await repository.hasExactActiveSchedule(schedule)) {
    throw new ApiError(409, 'Conflict', 'This schedule already exists.');
  }
  return repository.createSchedule(schedule);
}

function validateSchedule(schedule: Schedule): void {
  const daysValid = schedule.frequency === 'daily'
    ? schedule.days_of_week === null
    : schedule.frequency === 'weekly'
      ? schedule.days_of_week?.length === 1
      : schedule.days_of_week !== null && schedule.days_of_week.length > 0;
  if (!daysValid || schedule.window_start >= schedule.window_end) {
    throw new ApiError(400, 'Bad Request', 'The resulting schedule has invalid days or time window.');
  }
}

export async function updateSchedule(repository: ApiRepository, scheduleId: string, input: SchedulePatch) {
  const existing = await repository.getSchedule(scheduleId);
  if (!existing) throw new ApiError(404, 'Not Found', 'Schedule was not found.');
  const normalizedInput = input.days_of_week && Array.isArray(input.days_of_week)
    ? { ...input, days_of_week: [...input.days_of_week].sort((a, b) => a - b) }
    : input;
  const values = Object.fromEntries(Object.entries(normalizedInput).filter(([, value]) => value !== undefined));
  const next = { ...existing, ...values } as Schedule;
  validateSchedule(next);
  if (normalizedInput.assigned_to) {
    const profile = await repository.getProfile(normalizedInput.assigned_to);
    if (!profile || profile.role !== 'staff') throw new ApiError(404, 'Not Found', 'Staff profile was not found.');
  }
  if (normalizedInput.room_id) {
    const room = await repository.getRoom(normalizedInput.room_id);
    if (!room) throw new ApiError(404, 'Not Found', 'Room was not found.');
  }
  if (next.is_active && await repository.hasExactActiveSchedule({
    room_id: next.room_id,
    assigned_to: next.assigned_to,
    frequency: next.frequency,
    days_of_week: next.days_of_week,
    window_start: next.window_start,
    window_end: next.window_end,
  }, scheduleId)) {
    throw new ApiError(409, 'Conflict', 'This schedule already exists.');
  }
  return repository.updateSchedule(scheduleId, normalizedInput);
}
