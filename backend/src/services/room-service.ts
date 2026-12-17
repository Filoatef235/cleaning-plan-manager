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
  return repository.createSchedule({ room_id: roomId, ...input });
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
  const values = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
  const next = { ...existing, ...values } as Schedule;
  validateSchedule(next);
  if (input.assigned_to) {
    const profile = await repository.getProfile(input.assigned_to);
    if (!profile || profile.role !== 'staff') throw new ApiError(404, 'Not Found', 'Staff profile was not found.');
  }
  if (input.room_id) {
    const room = await repository.getRoom(input.room_id);
    if (!room) throw new ApiError(404, 'Not Found', 'Room was not found.');
  }
  return repository.updateSchedule(scheduleId, input);
}
