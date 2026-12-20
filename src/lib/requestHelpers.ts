import { supabase } from './supabase';

const maxYear = Math.max(2030, new Date().getFullYear() + 1);

/** Available year options across filters and forms (2024 through at least 2030). */
export const YEAR_OPTIONS: string[] = Array.from(
  { length: maxYear - 2024 + 1 },
  (_, i) => (2024 + i).toString()
);

/** Generates inclusive YYYY-MM-DD dates between startStr and endStr without local timezone drift. */
export function getDatesInRange(startStr: string, endStr: string): string[] {
  const dates: string[] = [];
  if (!startStr || !endStr) return dates;
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  const current = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  while (current <= end) {
    dates.push(current.toISOString().split('T')[0]);
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

/** Updates an existing attendance row for (employeeId, date) or inserts one if none exists. */
export async function upsertAttendanceStatus(
  employeeId: string,
  date: string,
  status: string,
  notes = 'Disetujui sistem'
) {
  const { data: existing } = await supabase
    .from('attendance')
    .select('id')
    .eq('employee_id', employeeId)
    .eq('date', date)
    .limit(1);

  if (existing && existing.length > 0) {
    await supabase
      .from('attendance')
      .update({ status, notes })
      .eq('id', existing[0].id);
  } else {
    await supabase.from('attendance').insert([{
      employee_id: employeeId,
      date,
      status,
      notes,
    }]);
  }
}

/** Checks if a non-rejected single-date request already exists for the employee and date. */
export async function findDuplicateSingleDateRequest(
  table: string,
  employeeId: string,
  date: string
) {
  const { data, error } = await supabase
    .from(table)
    .select('id, status')
    .eq('employee_id', employeeId)
    .eq('date', date)
    .neq('status', 'Ditolak')
    .limit(1);

  if (error) throw error;
  return data && data.length > 0 ? data[0] : null;
}

const toMinutes = (timeStr: string) => {
  const [h, m] = (timeStr || '00:00').split(':').map(Number);
  return h * 60 + m;
};

/** Checks if a non-rejected request on the same date has identical or overlapping time bounds. */
export async function findDuplicateTimeRequest(
  table: string,
  employeeId: string,
  date: string,
  startTime: string,
  endTime: string,
  allowCrossMidnight = false
) {
  const { data, error } = await supabase
    .from(table)
    .select('id, status, start_time, end_time')
    .eq('employee_id', employeeId)
    .eq('date', date)
    .neq('status', 'Ditolak');

  if (error) throw error;
  if (!data || data.length === 0) return null;

  const newStart = toMinutes(startTime);
  let newEnd = toMinutes(endTime);
  if (allowCrossMidnight && newEnd <= newStart) {
    newEnd += 24 * 60;
  }

  return data.find((row: any) => {
    const rowStart = toMinutes(row.start_time);
    let rowEnd = toMinutes(row.end_time);
    if (allowCrossMidnight && rowEnd <= rowStart) {
      rowEnd += 24 * 60;
    }
    return (
      (row.start_time === startTime && row.end_time === endTime) ||
      (newStart < rowEnd && newEnd > rowStart)
    );
  }) || null;
}

/** Checks if a non-rejected date-range request overlaps with [startDate, endDate]. */
export async function findDuplicateRangeRequest(
  table: string,
  employeeId: string,
  startDate: string,
  endDate: string
) {
  const { data, error } = await supabase
    .from(table)
    .select('id, status, start_date, end_date')
    .eq('employee_id', employeeId)
    .neq('status', 'Ditolak')
    .lte('start_date', endDate)
    .gte('end_date', startDate)
    .limit(1);

  if (error) throw error;
  return data && data.length > 0 ? data[0] : null;
}
