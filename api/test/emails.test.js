'use strict';

// Everything a company or officer types must arrive in our emails as plain
// words, never as working HTML. No email is really sent and no database is used.
// Run with: npm test   (from the api folder)

const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');

const TYPED = 'A & B <b>Test</b>';
const PLAIN = 'A &amp; B &lt;b&gt;Test&lt;/b&gt;';
const NOTES = `${TYPED}\nSecond line`;

const sent = [];

// One made-up row that has every field the emails use.
const person = { first_name: TYPED, last_name: TYPED };
const row = {
  id: 'e1', candidate_id: 'c1', employer_id: 'e1', job_id: 'j1', clerk_user_id: 'u1',
  title: TYPED, company_name: TYPED, contact_name: TYPED, contact_email: 'company@example.com',
  email: 'officer@example.com', first_name: TYPED, verified: true,
  slot_datetime: '2027-01-05T10:00:00Z', format: 'in_person', location: TYPED,
  interviewer_name: TYPED, interviewer_phone: TYPED, interviewer_email: TYPED,
  notes_for_candidate: NOTES,
  interview_token: 'tok', interview_token_expires: '2999-01-01T00:00:00Z',
  jobs: { title: TYPED, employer_id: 'e1', employers: { company_name: TYPED } },
  candidates: { clerk_user_id: 'u1', email: 'officer@example.com', personal_details: person },
  employers: { company_name: TYPED },
};

// Stand-in database: every query answers with the row above.
function query() {
  const one = async () => ({ data: structuredClone(row), error: null });
  const q = new Proxy({}, {
    get(_, key) {
      if (key === 'single' || key === 'maybeSingle') return one;
      if (key === 'then') {
        return (ok, fail) => Promise.resolve({ data: [structuredClone(row)], count: 1, error: null }).then(ok, fail);
      }
      return () => q;
    },
  });
  return q;
}
const db = { from: () => query() };

const realLoad = Module._load;
Module._load = function (name, ...rest) {
  if (name === '@sendgrid/mail') {
    return { setApiKey() {}, send: async (m) => { sent.push(m); } };
  }
  if (/(^|\/)supabase$/.test(name)) {
    return { supabase: db, getClientForUser: () => db, decrypt: (v) => v, encrypt: (v) => v, auditLog: async () => {} };
  }
  return realLoad.call(this, name, ...rest);
};

const email = require('../src/lib/email');

function checkSent(name, { typedInSubject = false, withNotes = false } = {}) {
  assert.ok(sent.length > 0, `${name}: no email was made`);
  for (const m of sent) {
    assert.ok(m.html.includes(PLAIN), `${name}: typed words are missing or changed`);
    assert.ok(!m.html.includes('<b>Test'), `${name}: typed HTML is still working HTML`);
    assert.ok(!m.html.includes('&amp;amp;') && !m.html.includes('&amp;lt;'), `${name}: escaped twice`);
    assert.ok(!/[\r\n]/.test(m.subject), `${name}: line break in the subject`);
    assert.ok(!m.subject.includes('&amp;') && !m.subject.includes('&lt;'), `${name}: subject is escaped`);
    if (typedInSubject) assert.ok(m.subject.includes(TYPED), `${name}: subject changed the typed words`);
    if (withNotes) assert.ok(m.html.includes(`${PLAIN}<br>Second line`), `${name}: line break in the notes was lost`);
  }
}

const shift = {
  shiftRange: TYPED, shiftStartUtc: '2027-01-05T18:00:00Z', shiftEndUtc: '2027-01-06T06:00:00Z',
  siteTown: TYPED, siteName: TYPED, siteAddress: TYPED, reportTo: TYPED,
  escalationContacts: NOTES, siteTasks: NOTES, licenceTypes: [TYPED], ratePerHour: 14, payTerms: TYPED,
  distanceMiles: 3, notes: NOTES, employerName: TYPED,
  respondUrl: 'https://example.com/r', stopAlertsPageUrl: 'https://example.com/s', unsubUrl: 'https://example.com/u',
};
const base = {
  toEmail: 'someone@example.com', to: 'someone@example.com',
  firstName: TYPED, candidateFirstName: TYPED, contactName: TYPED, candidateName: TYPED,
  companyName: TYPED, employerName: TYPED, jobTitle: TYPED, location: TYPED, licenceType: TYPED,
};

const inSubject = { typedInSubject: true };
const CASES = {
  sendSiaVerified: [{}],
  sendApplicationConfirmation: [{}, inSubject],
  sendInterviewScheduled: [{ interviewDate: '2027-01-05T10:00:00Z', interviewLocation: TYPED, interviewFormat: TYPED, interviewNotes: NOTES }, { ...inSubject, withNotes: true }],
  sendShortlisted: [{ profileGaps: [TYPED], licencePending: true, rtwStatus: 'visa' }, inSubject],
  sendApplicationUnsuccessful: [{}, inSubject],
  sendNewApplicant: [{}, inSubject],
  sendEmployerWelcome: [{}],
  sendEmployerApproved: [{}],
  sendAdminSiaRequest: [{ licences: [{ type: TYPED, number: TYPED, expiry: TYPED }] }, inSubject],
  sendNudge24h: [{ blocking: [TYPED], badge: [] }],
  sendNudge72h: [{ blocking: [], badge: [TYPED] }],
  sendFinalWarningEmail: [{ deadlineDate: '2027-01-05' }],
  sendPoolInvite: [{ token: 't' }, inSubject],
  sendPoolCallout: [{ ...shift, jobSummary: TYPED, rate: TYPED }, inSubject],
  sendShiftAlertOptIn: [{ optInUrl: 'https://example.com/o', unsubUrl: 'https://example.com/u' }],
  sendShiftAlert: [shift, { ...inSubject, withNotes: true }],
  sendShiftFilledNotice: [{ ...shift, filled: true }, inSubject],
  sendShiftBooked: [shift, { ...inSubject, withNotes: true }],
};

test('every email in email.js is checked here', () => {
  const senders = Object.keys(email).filter((k) => /^send[A-Z]/.test(k)).sort();
  assert.deepStrictEqual(senders, Object.keys(CASES).sort());
});

for (const [name, [extra, expected]] of Object.entries(CASES)) {
  test(name, async () => {
    sent.length = 0;
    await email[name]({ ...base, ...extra });
    checkSent(name, expected);
  });
}

test('line breaks are taken out of subjects', async () => {
  sent.length = 0;
  await email.send('someone@example.com', 'One\r\nTwo\nThree', '<p>x</p>');
  assert.strictEqual(sent[0].subject, 'One Two Three');
});

// ── Emails built inside the routes ──

async function call(routeFile, path, req) {
  sent.length = 0;
  const router = require(`../src/routes/${routeFile}`);
  const route = router.stack.find((l) => l.route && l.route.path === path && Object.keys(l.route.methods)[0] === req.method);
  assert.ok(route, `${path} not found`);
  const res = { code: 200, status(c) { res.code = c; return res; }, json(b) { res.body = b; return res; }, redirect(u) { res.url = u; } };
  await route.route.stack.at(-1).handle({ body: {}, params: {}, query: {}, userId: 'u1', token: 't', ip: '', ...req }, res);
  await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(res.code, 200, `${path}: ${JSON.stringify(res.body)}`);
  return res;
}

for (const as of ['employer', 'candidate']) {
  test(`message from the ${as}`, async () => {
    await call('messaging', '/:applicationId', { method: 'post', params: { applicationId: 'a1' }, body: { content: NOTES, sender_type: as } });
    checkSent(`message from the ${as}`, { ...inSubject, withNotes: true });
  });
}

test('interview invitation', async () => {
  await call('employers', '/jobs/:jobId/interview-slots', {
    method: 'post', params: { jobId: 'j1' },
    body: { slots: [{ datetime: '2027-01-05T10:00:00Z' }], interviewer_name: TYPED, interviewer_phone: TYPED, location: TYPED, notes_for_candidate: NOTES, application_ids: ['a1'] },
  });
  checkSent('interview invitation', { ...inSubject, withNotes: true });
});

test('no-show notice', async () => {
  await call('employers', '/applications/:id/no-show', { method: 'post', params: { id: 'a1' } });
  checkSent('no-show notice');
});

test('interview confirmed, officer and company', async () => {
  await call('interview-public', '/confirm-slot/:slotId', { method: 'get', params: { slotId: 's1' }, query: { token: 'tok', app: 'a1' } });
  assert.strictEqual(sent.length, 2);
  checkSent('interview confirmed', inSubject);
  assert.ok(sent[0].html.includes(`${PLAIN}<br>Second line`));
});

test('waitlist launch email', async () => {
  await call('admin', '/waitlist/launch-email', { method: 'post' });
  checkSent('waitlist launch email');
});
