export const members = Object.freeze([
  { id: 'alex', name: 'Alex' }, { id: 'sam', name: 'Sam' }, { id: 'jo', name: 'Jo' },
]);
export const equipment = Object.freeze([
  { id: 'camera', name: 'Cinema camera' }, { id: 'tripod', name: 'Tripod set' }, { id: 'lights', name: 'Lighting kit' },
]);
const seeded = [
  { id: 'r1', memberId: 'alex', equipmentId: 'camera', day: '2032-05-04', start: 540, end: 600 },
  { id: 'r2', memberId: 'sam', equipmentId: 'camera', day: '2032-05-04', start: 630, end: 690 },
  { id: 'r3', memberId: 'alex', equipmentId: 'tripod', day: '2032-05-04', start: 720, end: 780 },
  { id: 'r4', memberId: 'jo', equipmentId: 'lights', day: '2032-05-04', start: 570, end: 630 },
];

export class ScheduleError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function ensureMember(memberId) {
  if (!members.some(member => member.id === memberId)) throw new ScheduleError(401, 'Choose a studio member.');
  return memberId;
}

function checkedSlot(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ScheduleError(400, 'Enter a reservation slot.');
  const { equipmentId, day, start, end } = value;
  if (!equipment.some(item => item.id === equipmentId)) throw new ScheduleError(400, 'Choose equipment.');
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new ScheduleError(400, 'Enter a valid day.');
  const parsed = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) throw new ScheduleError(400, 'Enter a valid day.');
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 480 || end > 1080 || start >= end || start % 30 || end % 30) {
    throw new ScheduleError(400, 'Choose a valid half-hour interval between 08:00 and 18:00.');
  }
  return { equipmentId, day, start, end };
}

export function createSchedule() {
  const records = new Map(seeded.map(record => [record.id, { ...record }]));
  let next = 5;
  const sorted = () => [...records.values()].sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start || a.id.localeCompare(b.id)).map(value => ({ ...value }));
  return {
    list: sorted,
    reserve(memberId, input) {
      ensureMember(memberId);
      const slot = checkedSlot(input);
      if ([...records.values()].some(other => other.equipmentId === slot.equipmentId && other.day === slot.day && slot.start < other.end && other.start < slot.end)) {
        throw new ScheduleError(409, 'That equipment is already reserved during this time.');
      }
      const record = { id: `r${next++}`, memberId, ...slot };
      records.set(record.id, record);
      return { ...record };
    },
    cancel(memberId, id) {
      ensureMember(memberId);
      const record = records.get(id);
      if (!record) throw new ScheduleError(404, 'Reservation not found.');
      if (record.memberId !== memberId) throw new ScheduleError(403, 'You can only cancel your own reservation.');
      records.delete(id);
      return { ...record };
    },
  };
}
