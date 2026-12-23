'use strict';

// Licence types accepted by the sia_licences_licence_type_check constraint.
const LICENCE_TYPES = [
  'Door Supervisor',
  'CCTV Operator',
  'Close Protection',
  'Security Guard',
  'Vehicle Immobiliser',
  'Cash and Valuables in Transit',
  'Key Holding',
  'Non-Front Line',
];

// The app's label differs from the stored value for this one type.
const TYPE_ALIASES = { 'Cash & Valuables in Transit': 'Cash and Valuables in Transit' };

// Validates the licences sent by the profile form.
// Returns { rows } ready to save, or { error } with a message for the candidate.
function parseLicences(licences) {
  const rows = [];

  for (const lic of licences) {
    const number = String(lic.licence_number || lic.number || '').replace(/\s/g, '');
    const rawType = lic.licence_type || lic.type || '';
    const type = TYPE_ALIASES[rawType] || rawType;
    const expiry = lic.expiry_date || lic.expiry || null;

    if (!number && !type) continue; // untouched blank block
    if (!/^\d{16}$/.test(number)) return { error: 'Please enter a valid 16-digit SIA licence number.' };
    if (!LICENCE_TYPES.includes(type)) return { error: 'Please choose your licence type.' };

    rows.push({ number, type, expiry });
  }

  if (rows.length === 0) return { error: 'Please add your SIA licence.' };
  return { rows };
}

// Compares the saved licences with the ones just sent by the profile form.
// A licence is unchanged only if its number, type and expiry month all match.
// (The form asks for month and year only and always sends the 1st as the day.)
// Returns { added } to insert and { removedIds } to delete.
function diffLicences(saved, rows) {
  const key = l => [l.number, l.type, (l.expiry || '').slice(0, 7)].join('|');
  const unmatched = [...saved];
  const added = [];
  const seen = new Set();

  for (const row of rows) {
    if (seen.has(key(row))) continue; // same licence entered twice
    seen.add(key(row));
    const index = unmatched.findIndex(l => l.number && key(l) === key(row));
    if (index === -1) added.push(row);
    else unmatched.splice(index, 1);
  }

  return { added, removedIds: unmatched.map(l => l.id) };
}

module.exports = { parseLicences, diffLicences, LICENCE_TYPES };
