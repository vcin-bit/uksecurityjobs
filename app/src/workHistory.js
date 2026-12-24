// Work history entries for time when the officer was not in work.
// Saved in employment_history like any other entry: employer_name = NOT_IN_WORK,
// job_title = what they were doing. No employer, address or referee is needed.

export const NOT_IN_WORK = 'Not in work';

export const NOT_IN_WORK_ACTIVITIES = [
  'Looking for work',
  'Studying or training',
  'Caring for family',
  'Living or travelling abroad',
  'Taking a break',
];

export const isNotInWork = (job) => (job?.employer || job?.employer_name) === NOT_IN_WORK;

const filled = (v) => Boolean(v && String(v).trim());

export function isJobIncomplete(j) {
  const datesMissing = !j.fromMonth || !j.fromYear || (!j.current && (!j.toMonth || !j.toYear));
  if (isNotInWork(j)) return !filled(j.role) || datesMissing;
  return datesMissing || !j.sector ||
    [j.employer, j.role, j.address1, j.town, j.postcode, j.contactName, j.contactEmail, j.contactPhone].some(v => !filled(v));
}
