const express = require('express');
const router = express.Router();
const { countSignupSource } = require('../lib/signupSource');
const { supabase, getClientForUser, encrypt, decrypt, auditLog } = require('../lib/supabase');
const { geocodePostcode } = require('../lib/postcodes');
const { createClerkClient } = require('@clerk/backend');
const { deleteCandidateAccount } = require('../lib/candidateDeletion');
const adminNotify = require('../lib/adminNotify');

// ── Apply gate ───────────────────────────────────────────────────────────────
// Minimum requirement to submit a job application.
// Returns { ok: bool, missing: ('sia' | 'personal')[] }.
async function canApply(db, candidateId) {
  const missing = [];

  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const [siaRes, personalRes] = await Promise.all([
    db.from('sia_licences')
      .select('verified, expiry_date')
      .eq('candidate_id', candidateId),
    db.from('personal_details').select('first_name').eq('candidate_id', candidateId).maybeSingle(),
  ]);

  const hasInDateLicence = (siaRes.data || []).some(
    l => l.verified === true && l.expiry_date >= today
  );
  if (!hasInDateLicence) {
    const hasVerified = (siaRes.data || []).some(l => l.verified === true);
    missing.push(hasVerified ? 'sia_expired' : 'sia');
  }
  if (!personalRes.data?.first_name) missing.push('personal');

  return { ok: missing.length === 0, missing };
}

// ── BS7858 badge ─────────────────────────────────────────────────────────────
// Full profile completeness — all 8 data areas. Used for the badge only;
// does not gate job applications.
// Returns { complete: bool, missing: string[] }.
async function isBS7858Ready(db, candidateId) {
  const missing = [];

  const [siaRes, personalRes, drivingRes, sectorsRes, qualsRes, bgRes, empRes, addrRes] = await Promise.all([
    db.from('sia_licences').select('verified').eq('candidate_id', candidateId),
    db.from('personal_details').select('first_name').eq('candidate_id', candidateId).maybeSingle(),
    db.from('driving_details').select('id').eq('candidate_id', candidateId).maybeSingle(),
    db.from('preferred_sectors').select('id').eq('candidate_id', candidateId).maybeSingle(),
    db.from('qualifications').select('id').eq('candidate_id', candidateId).maybeSingle(),
    db.from('professional_background').select('id').eq('candidate_id', candidateId).maybeSingle(),
    db.from('employment_history').select('id').eq('candidate_id', candidateId),
    db.from('address_history').select('id').eq('candidate_id', candidateId),
  ]);

  const siaVerified = (siaRes.data || []).some(l => l.verified === true);
  if (!siaVerified) missing.push('Verified SIA licence');
  if (!personalRes.data?.first_name) missing.push('Personal details');
  if (!drivingRes.data) missing.push('Driving details');
  if (!sectorsRes.data) missing.push('Preferred sectors');
  if (!qualsRes.data) missing.push('Qualifications');
  if (!bgRes.data) missing.push('Professional background');
  if (!(empRes.data || []).length) missing.push('Employment history');
  if (!(addrRes.data || []).length) missing.push('Address history');

  return { complete: missing.length === 0, missing };
}

// ── Badge refresh helper ──────────────────────────────────────────────────────
// Recomputes isBS7858Ready and persists the result to candidates.profile_complete.
// Call fire-and-forget (.catch()) after any write that touches one of the 8 areas
// so employers always see a current badge without waiting for the candidate to
// reload their dashboard.
async function refreshBadge(db, candidateId) {
  // Read current profile_complete before updating so we can detect the transition.
  const { data: current } = await db
    .from('candidates')
    .select('profile_complete')
    .eq('id', candidateId)
    .single();

  const { complete } = await isBS7858Ready(db, candidateId);
  await db.from('candidates').update({ profile_complete: complete }).eq('id', candidateId);

  // Fire admin alert only on the false → true transition (never repeatedly).
  if (complete && current && current.profile_complete !== true) {
    // Fetch name, city and verified licence types for the alert.
    const [pdRes, licRes] = await Promise.all([
      db.from('personal_details').select('first_name, last_name, city').eq('candidate_id', candidateId).single(),
      db.from('sia_licences').select('licence_type').eq('candidate_id', candidateId).eq('verified', true),
    ]);
    const pd           = pdRes.data || {};
    const firstName    = pd.first_name  || 'Unknown';
    const lastInitial  = pd.last_name   ? pd.last_name.charAt(0).toUpperCase() : '?';
    const city         = pd.city        || 'Unknown';
    const licenceTypes = (licRes.data || []).map(l => l.licence_type).filter(Boolean).join(', ') || 'Unknown';
    adminNotify.sendNewCandidateCompleteAlert({ firstName, lastInitial, city, licenceTypes })
      .catch(err => console.error('[adminNotify] candidate complete alert failed:', err.message));
  }
}


// GET /api/candidates/me — get the current candidate's profile, create if doesn't exist
router.get('/me', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    let { data: candidate, error } = await db
      .from('candidates')
      .select('*')
      .eq('clerk_user_id', req.userId)
      .single();

    // Auto-create candidate record on first login if it doesn't exist
    if (error && error.code === 'PGRST116') {
      // Guard: never auto-create a candidate row for an employer or admin account.
      const { data: existingEmployer } = await supabase
        .from('employers')
        .select('id')
        .eq('clerk_user_id', req.userId)
        .maybeSingle();

      let clerkRole = null;
      try {
        const ck = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
        const clerkUser = await ck.users.getUser(req.userId);
        clerkRole = clerkUser.publicMetadata?.role ?? null;
      } catch { /* non-fatal — if Clerk is unreachable, fall through to create */ }

      if (existingEmployer || clerkRole === 'admin') {
        return res.status(403).json({ error: 'This account is an employer/admin account' });
      }

      // Fetch email from Clerk API — JWT does not include the email claim
      let candidateEmail = req.userEmail || '';
      try {
        const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
        const clerkUser = await clerk.users.getUser(req.userId);
        candidateEmail = clerkUser.emailAddresses?.[0]?.emailAddress || candidateEmail;
      } catch (e) {
        console.error('Clerk email lookup failed for', req.userId, e.message);
      }

      // Auto-create is a fallback for users whose POST /api/candidates failed
      // during signup. Real consent capture happens on the signup form; null here
      // means consent was never recorded (not the same as declined).
      const { data: newCandidate, error: createError } = await db
        .from('candidates')
        .insert({
          clerk_user_id: req.userId,
          email: candidateEmail,
          gdpr_consent: null,
          profile_step: 0
        })
        .select()
        .single();

      if (createError) throw createError;
      candidate = newCandidate;

      await auditLog({
        tableName: 'candidates',
        recordId: candidate.id,
        action: 'INSERT',
        performedBy: req.userId,
        ipAddress: req.ip
      });

      return res.json({ candidate, created: true });
    } else if (error) {
      throw error;
    }

    await auditLog({
      tableName: 'candidates',
      recordId: candidate.id,
      action: 'READ',
      performedBy: req.userId,
      ipAddress: req.ip
    });

    res.json({ candidate });
  } catch (err) {
    console.error('GET /candidates/me error:', err);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// POST /api/candidates — create candidate record after registration
router.post('/', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { email, gdpr_consent, source } = req.body;

    if (!gdpr_consent) {
      return res.status(400).json({ error: 'GDPR consent is required' });
    }

    const { data: candidate, error } = await db
      .from('candidates')
      .insert({
        clerk_user_id: req.userId,
        email,
        gdpr_consent: true,
        gdpr_consent_at: new Date().toISOString(),
        profile_step: 0
      })
      .select()
      .single();

    if (error) throw error;

    await auditLog({
      tableName: 'candidates',
      recordId: candidate.id,
      action: 'INSERT',
      performedBy: req.userId,
      ipAddress: req.ip
    });

    await countSignupSource(supabase, source); // weekly total only, not saved against the officer

    res.status(201).json({ candidate, created: true });
  } catch (err) {
    console.error('POST /candidates error:', err);
    res.status(500).json({ error: 'Failed to create profile' });
  }
});

// PATCH /api/candidates/me/step — update profile step progress
router.patch('/me/step', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { profile_step } = req.body;

    // Get candidate id for completeness check
    const { data: existing } = await db
      .from('candidates')
      .select('id')
      .eq('clerk_user_id', req.userId)
      .single();

    const update = { profile_step };
    if (existing && typeof profile_step === 'number' && profile_step >= 10) {
      const { complete } = await isBS7858Ready(db, existing.id);
      update.profile_complete = complete;
    }

    const { data: candidate, error } = await db
      .from('candidates')
      .update(update)
      .eq('clerk_user_id', req.userId)
      .select()
      .single();

    if (error) throw error;

    res.json({ candidate });
  } catch (err) {
    console.error('PATCH /candidates/me/step error:', err);
    res.status(500).json({ error: 'Failed to update step' });
  }
});

// GET /api/candidates/me/completeness — check profile completeness
router.get('/me/completeness', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates')
      .select('id')
      .eq('clerk_user_id', req.userId)
      .single();

    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    const result = await isBS7858Ready(db, candidate.id);

    // Keep the profile_complete flag in sync
    await db.from('candidates')
      .update({ profile_complete: result.complete })
      .eq('id', candidate.id);

    res.json(result);
  } catch (err) {
    console.error('GET /candidates/me/completeness error:', err);
    res.status(500).json({ error: 'Failed to check completeness' });
  }
});

// PATCH /api/candidates/me/gdpr — record GDPR consent
router.patch('/me/gdpr', async (req, res) => {
  try {
    const { gdpr_consent } = req.body;
    if (gdpr_consent !== true) {
      return res.status(400).json({ error: 'Only gdpr_consent: true is accepted' });
    }

    const db = getClientForUser(req.token);
    const { data: candidate, error } = await db
      .from('candidates')
      .update({ gdpr_consent: true, gdpr_consent_at: new Date().toISOString() })
      .eq('clerk_user_id', req.userId)
      .select('id')
      .single();

    if (error) throw error;

    await auditLog({
      tableName: 'candidates',
      recordId: candidate.id,
      action: 'gdpr_consent_granted',
      performedBy: req.userId,
      ipAddress: req.ip,
    });

    res.json({ success: true });
  } catch (err) {
    console.error('PATCH /candidates/me/gdpr error:', err);
    res.status(500).json({ error: 'Failed to update consent' });
  }
});

// Consent wording version for shift-alert opt-in. Bump when copy changes.
const SHIFT_ALERTS_WORDING_VERSION = 'shift-alerts-v2';

// GET /api/candidates/me/personal — get personal details
router.get('/me/personal', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates')
      .select('id, shift_alerts_opt_in')
      .eq('clerk_user_id', req.userId)
      .single();

    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    const { data: personal, error } = await db
      .from('personal_details')
      .select('*')
      .eq('candidate_id', candidate.id)
      .single();

    if (error && error.code === 'PGRST116') {
      return res.json({ personal: null });
    }
    if (error) throw error;

    await auditLog({
      tableName: 'personal_details',
      recordId: personal.id,
      action: 'READ',
      performedBy: req.userId,
      ipAddress: req.ip
    });

    res.json({ personal, shift_alerts_opt_in: candidate.shift_alerts_opt_in });
  } catch (err) {
    console.error('GET /candidates/me/personal error:', err);
    res.status(500).json({ error: 'Failed to fetch personal details' });
  }
});

// PUT /api/candidates/me/personal — save personal details
router.put('/me/personal', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates')
      .select('id, shift_alerts_opt_in')
      .eq('clerk_user_id', req.userId)
      .single();

    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    const {
      first_name, last_name, date_of_birth, phone,
      address_line1, address_line2, city, county, postcode, move_in_date,
      sia_address_match, dvla_address_match,
      right_to_work_proof, years_experience, shift_alerts_opt_in,
      // right_to_work_status, gender, visa_type, visa_expiry — intentionally omitted; ignored.
    } = req.body;

    // ── Validate right_to_work_proof (optional — omit to leave existing value unchanged) ──
    const VALID_RTW_PROOF = ['british_irish_passport', 'share_code'];
    if (right_to_work_proof !== undefined) {
      if (right_to_work_proof === 'no_right_to_work') {
        return res.status(422).json({
          error: 'Candidates without the right to work in the UK cannot register.',
          code:  'no_right_to_work',
        });
      }
      if (!VALID_RTW_PROOF.includes(right_to_work_proof)) {
        return res.status(422).json({ error: 'Invalid right_to_work_proof value', code: 'rtw_proof_invalid' });
      }
    }

    // ── Validate years_experience (optional — omit to leave existing value unchanged) ──
    const VALID_YEARS_EXP = ['under_1', '1_to_3', '3_to_5', '5_plus'];
    if (years_experience !== undefined && !VALID_YEARS_EXP.includes(years_experience)) {
      return res.status(422).json({ error: 'Invalid years_experience value', code: 'years_experience_invalid' });
    }

    // ── Validate shift_alerts_opt_in ─────────────────────────────────────────
    if (shift_alerts_opt_in !== undefined && typeof shift_alerts_opt_in !== 'boolean') {
      return res.status(422).json({ error: 'shift_alerts_opt_in must be a boolean', code: 'shift_alerts_invalid' });
    }

    const payload = {
      candidate_id: candidate.id,
      first_name, last_name, date_of_birth, phone,
      address_line1, address_line2, city, county, postcode, move_in_date,
      sia_address_match, dvla_address_match,
      ...(right_to_work_proof !== undefined && { right_to_work_proof }),
      ...(years_experience    !== undefined && { years_experience }),
    };

    const { data: personal, error } = await db
      .from('personal_details')
      .upsert(payload, { onConflict: 'candidate_id' })
      .select()
      .single();

    if (error) throw error;

    await auditLog({
      tableName: 'personal_details',
      recordId: personal.id,
      action: 'UPDATE',
      performedBy: req.userId,
      ipAddress: req.ip
    });

    // ── Shift alerts opt-in (after personal_details upsert has succeeded) ────
    // Optional field. Omitting it leaves shift_alerts_opt_in unchanged.
    if (shift_alerts_opt_in !== undefined) {
      const alertsUpdate = shift_alerts_opt_in === true
        ? {
            shift_alerts_opt_in:          true,
            shift_alerts_opt_in_at:       new Date().toISOString(),
            shift_alerts_wording_version: SHIFT_ALERTS_WORDING_VERSION,
          }
        : {
            shift_alerts_opt_in:          false,
            shift_alerts_opt_in_at:       null,
            shift_alerts_wording_version: null,
          };

      const { error: alertsErr } = await db
        .from('candidates')
        .update(alertsUpdate)
        .eq('id', candidate.id);

      if (alertsErr) throw alertsErr;

      // Audit log only when the value actually changes.
      if (candidate.shift_alerts_opt_in !== shift_alerts_opt_in) {
        await auditLog({
          tableName:   'candidates',
          recordId:    candidate.id,
          action:      shift_alerts_opt_in ? 'shift_alerts_opted_in' : 'shift_alerts_opted_out',
          performedBy: req.userId,
          ipAddress:   req.ip,
        });
      }
    }

    refreshBadge(db, candidate.id).catch(e => console.error('refreshBadge /personal:', e));

    // ── Geocode postcode (fire-and-forget — never blocks the save) ────────────
    // Always writes back: coords on success, nulls on failure/not-found, so a
    // stale location never survives a postcode change (Amendment C).
    if (postcode !== undefined) {
      const normPostcode = postcode ? postcode.trim().toUpperCase() : null;
      (normPostcode ? geocodePostcode(normPostcode) : Promise.resolve(null))
        .then(coords => {
          const locationUpdate = coords
            ? {
                postcode_lat:        coords.lat,
                postcode_lng:        coords.lng,
                postcode_located_at: new Date().toISOString(),
              }
            : {
                postcode_lat:        null,
                postcode_lng:        null,
                postcode_located_at: null,
              };
          if (!coords && normPostcode) {
            console.warn(`[postcodes] null for "${normPostcode}" — clearing stale location`);
          }
          return supabase
            .from('personal_details')
            .update(locationUpdate)
            .eq('candidate_id', candidate.id);
        })
        .catch(err => console.error('[postcodes] geocode failed:', err.message));
    }

    res.json({ success: true });
  } catch (err) {
    console.error('PUT /candidates/me/personal error:', err);
    res.status(500).json({ error: 'Failed to save personal details' });
  }
});

// PUT /api/candidates/me/interview
router.put('/me/interview', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { whyHire, proudOf, availability, salary } = req.body;
    const interview_answers = {
      whyHire: whyHire || null,
      proudOf: proudOf || null,
      availability: availability || null,
      salary: salary || null,
    };

    const { data: candidate, error } = await db
      .from('candidates')
      .update({ interview_answers })
      .eq('clerk_user_id', req.userId)
      .select().single();

    if (error) throw error;
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /candidates/me/interview error:', err);
    res.status(500).json({ error: 'Failed to save interview answers' });
  }
});

// GET /api/candidates/me/full — returns all profile data in one call
router.get('/me/full', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates')
      .select('*')
      .eq('clerk_user_id', req.userId)
      .single();

    // New user — return empty profile structure instead of 404
    if (!candidate) return res.json({
      candidate: null,
      licences: [],
      personal: null,
      driving: null,
      sectors: null,
      qualifications: null,
      background: null,
      employment: [],
      addresses: [],
    });

    const [siaRes, personalRes, drivingRes, sectorsRes, qualsRes, bgRes, empRes, addrRes] = await Promise.all([
      db.from('sia_licences').select('*').eq('candidate_id', candidate.id),
      db.from('personal_details').select('*').eq('candidate_id', candidate.id).single(),
      db.from('driving_details').select('*').eq('candidate_id', candidate.id).single(),
      db.from('preferred_sectors').select('*').eq('candidate_id', candidate.id).single(),
      db.from('qualifications').select('*').eq('candidate_id', candidate.id).single(),
      db.from('professional_background').select('*').eq('candidate_id', candidate.id).single(),
      db.from('employment_history').select('*').eq('candidate_id', candidate.id).order('start_date', { ascending: false }),
      db.from('address_history').select('*').eq('candidate_id', candidate.id).order('moved_in_date', { ascending: false }),
    ]);

    const licences = await Promise.all((siaRes.data || []).map(async (lic) => {
      const licence_number = await decrypt(lic.licence_number_encrypted).catch(() => '');
      const { licence_number_encrypted, ...rest } = lic;
      return { ...rest, licence_number };
    }));

    res.json({
      candidate,
      licences,
      personal: personalRes.data || null,
      driving: drivingRes.data || null,
      sectors: sectorsRes.data || null,
      qualifications: qualsRes.data || null,
      background: bgRes.data || null,
      employment: empRes.data || [],
      addresses: addrRes.data || [],
    });
  } catch (err) {
    console.error('GET /me/full error:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// GET /api/candidates/me/applications — get candidate's job applications
router.get('/me/applications', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db.from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate) return res.json({ applications: [] });

    const { data, error } = await db
      .from('job_applications')
      .select(`id, status, applied_at, interview_slot_id,
        jobs(id, title, location, rate_from, rate_to, rate_type, contract_type, employer_id),
        interview_slots(slot_datetime)`)
      .eq('candidate_id', candidate.id)
      .order('applied_at', { ascending: false });

    if (error) throw error;

    // Safe employer lookup — employers_public exposes only non-sensitive columns
    const empIds = [...new Set((data||[]).map(a => a.jobs?.employer_id).filter(Boolean))];
    const { data: emps } = empIds.length
      ? await db.from('employers_public').select('id, company_name, logo_url').in('id', empIds)
      : { data: [] };
    const empMap = Object.fromEntries((emps||[]).map(e => [e.id, e]));

    const applications = (data || []).map(a => ({
      ...a,
      created_at: a.applied_at,
      interview_date: a.interview_slots?.slot_datetime || null,
      jobs: a.jobs ? { ...a.jobs, employers: empMap[a.jobs.employer_id] || {} } : a.jobs,
    }));
    res.json({ applications });
  } catch(err) {
    console.error('GET /candidates/me/applications error:', err);
    res.status(500).json({ error: 'Failed to fetch applications' });
  }
});

// PATCH /api/candidates/me/availability
router.patch('/me/availability', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { availability_status, available_from } = req.body;
    const valid = ['available', 'available_from', 'not_available'];
    if (!valid.includes(availability_status)) return res.status(400).json({ error: 'Invalid status' });

    const { data: candidate } = await db.from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    const { error } = await db.from('candidates').update({
      availability_status,
      available_from: availability_status === 'available_from' ? available_from : null,
      updated_at: new Date().toISOString()
    }).eq('id', candidate.id);

    if (error) throw error;
    res.json({ success: true });
  } catch(err) {
    console.error('PATCH /candidates/me/availability error:', err);
    res.status(500).json({ error: 'Failed to update availability' });
  }
});

// DELETE /api/candidates/me — GDPR right to erasure
router.delete('/me', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    const result = await deleteCandidateAccount(candidate.id, {
      performedBy:  'self-service',
      auditChanges: { reason: 'candidate erasure request' },
    });

    // DB delete succeeded — return 200 regardless of Clerk/Storage outcome.
    // If Clerk action is uncertain, log for manual follow-up in Render logs.
    if (result.clerk_status === 'error' || result.clerk_status === 'kept_check_failed') {
      console.error(
        `ERASURE INCOMPLETE — manual Clerk follow-up required: candidate_id=${candidate.id} clerk_status=${result.clerk_status}`
      );
    }

    res.status(200).json({ success: true });
  } catch (err) {
    console.error('DELETE /candidates/me error:', err);
    res.status(500).json({ error: 'Failed to delete account' });
  }
});

// ── Talent pool: discoverability ─────────────────────────────────────────────

const {
  POOL_WORDING_VERSION, POOL_CONSENT_COPY, POOL_MODE_LABELS,
  POOL_INVITE_WORDING_VERSION, POOL_INVITE_CONSENT_COPY,
  POOL_ACCEPT_CONFIRMATION_TEMPLATE,
} = require('../lib/poolWording');

// Go-live gate for candidate-facing talent pool routes.
//
// TALENT_POOL_CANDIDATE_LIVE=true  → open to all authenticated candidates.
// TALENT_POOL_CANDIDATE_LIVE=false (default) → 404 for everyone except
//   clerk_user_ids listed in TALENT_POOL_CANDIDATE_ALLOWLIST (comma-separated).
//
// Returns { enabled: true } when access is permitted; responds 404 and
// returns false when it is not. The caller must return immediately on false.
//
// Env vars are read per-request so toggling on Render takes effect
// on the next request without a server restart.
function checkTalentPoolGate(req, res) {
  if (process.env.TALENT_POOL_CANDIDATE_LIVE === 'true') return true;
  const allowlist = (process.env.TALENT_POOL_CANDIDATE_ALLOWLIST || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (allowlist.includes(req.userId)) return true;
  res.status(404).json({ error: 'Not found' });
  return false;
}

// GET /me/discoverability — returns candidate opt-in state, visibility rules
// with employer names, current consent copy/wording version, and enabled flag.
router.get('/me/discoverability', async (req, res) => {
  if (!checkTalentPoolGate(req, res)) return;
  try {
    const db = getClientForUser(req.token);

    const { data: candidate, error: cErr } = await db
      .from('candidates')
      .select('id, discoverable, discoverable_mode, discoverable_at, discoverable_wording_version, profile_complete')
      .eq('clerk_user_id', req.userId)
      .single();

    if (cErr) throw cErr;
    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    // Rules readable by the candidate via RLS.
    const { data: rules, error: rErr } = await db
      .from('candidate_employer_visibility')
      .select('employer_id, rule')
      .eq('candidate_id', candidate.id);

    if (rErr) throw rErr;

    // Employer names require service key (candidates cannot read the employers table).
    let enrichedRules = [];
    if (rules && rules.length > 0) {
      const employerIds = rules.map(r => r.employer_id);
      const { data: employers } = await supabase
        .from('employers')
        .select('id, company_name')
        .in('id', employerIds);

      const nameMap = {};
      (employers || []).forEach(e => { nameMap[e.id] = e.company_name; });
      enrichedRules = rules.map(r => ({
        employer_id:  r.employer_id,
        company_name: nameMap[r.employer_id] || null,
        rule:         r.rule,
      }));
    }

    res.json({
      enabled:                         true,
      discoverable:                    candidate.discoverable,
      discoverable_mode:               candidate.discoverable_mode,
      discoverable_at:                 candidate.discoverable_at,
      discoverable_wording_version:    candidate.discoverable_wording_version,
      profile_complete:                candidate.profile_complete,
      rules:                           enrichedRules,
      consent_copy:                    POOL_CONSENT_COPY,
      mode_labels:                     POOL_MODE_LABELS,
      wording_version:                 POOL_WORDING_VERSION,
    });
  } catch (err) {
    console.error('GET /me/discoverability error:', err);
    res.status(500).json({ error: 'Failed to fetch discoverability settings' });
  }
});

// PUT /me/discoverability — update opt-in state and/or mode.
// false→true: validates profile_complete and wording_version first.
// Stamps discoverable_at + discoverable_wording_version on false→true only.
router.put('/me/discoverability', async (req, res) => {
  if (!checkTalentPoolGate(req, res)) return;
  try {
    const { discoverable, discoverable_mode, wording_version } = req.body;
    const db = getClientForUser(req.token);

    const { data: candidate, error: cErr } = await db
      .from('candidates')
      .select('id, discoverable, profile_complete')
      .eq('clerk_user_id', req.userId)
      .single();

    if (cErr) throw cErr;
    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    // Gate checks on false→true transition only.
    if (candidate.discoverable === false && discoverable === true) {
      if (!candidate.profile_complete) {
        return res.status(400).json({
          error: 'Profile must be complete before opting in to the talent pool.',
          code:  'badge_missing',
        });
      }
      if (wording_version !== POOL_WORDING_VERSION) {
        return res.status(409).json({
          error:           'Consent wording has been updated. Please reload and re-read before opting in.',
          code:            'wording_version_mismatch',
          current_version: POOL_WORDING_VERSION,
        });
      }
    }

    const updates = {};

    if (discoverable !== undefined) {
      updates.discoverable = discoverable;
      // Stamp only on the false→true transition. Never re-stamp if already opted in.
      if (candidate.discoverable === false && discoverable === true) {
        updates.discoverable_at              = new Date().toISOString();
        updates.discoverable_wording_version = wording_version;
      }
    }

    if (discoverable_mode !== undefined) {
      if (!['all', 'selected'].includes(discoverable_mode)) {
        return res.status(400).json({ error: 'Invalid discoverable_mode. Must be all or selected.' });
      }
      updates.discoverable_mode = discoverable_mode;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Nothing to update.' });
    }

    const { error: uErr } = await db
      .from('candidates')
      .update(updates)
      .eq('id', candidate.id);

    if (uErr) {
      // Guard trigger exception — surface as 400 badge_missing.
      if (uErr.message && uErr.message.includes('profile_complete is not true')) {
        return res.status(400).json({
          error: 'Profile must be complete before opting in to the talent pool.',
          code:  'badge_missing',
        });
      }
      throw uErr;
    }

    res.json({ success: true });
  } catch (err) {
    console.error('PUT /me/discoverability error:', err);
    res.status(500).json({ error: 'Failed to update discoverability settings' });
  }
});

// PUT /me/visibility-rules — atomic replace of candidate_employer_visibility rows.
// Uses SECURITY DEFINER RPC to validate talent_pool_enabled on all employer_ids.
router.put('/me/visibility-rules', async (req, res) => {
  if (!checkTalentPoolGate(req, res)) return;
  try {
    const { rules } = req.body;

    if (!Array.isArray(rules)) {
      return res.status(400).json({ error: 'rules must be an array' });
    }

    // Resolve candidate id via user-scoped client (enforces candidate is real).
    const db = getClientForUser(req.token);
    const { data: candidate, error: cErr } = await db
      .from('candidates')
      .select('id')
      .eq('clerk_user_id', req.userId)
      .single();

    if (cErr) throw cErr;
    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    // RPC runs as service role — validates employers + replaces atomically.
    const { error: rpcErr } = await supabase.rpc('replace_candidate_visibility_rules', {
      p_candidate_id: candidate.id,
      p_rules:        rules,
    });

    if (rpcErr) {
      if (rpcErr.message && rpcErr.message.includes('not a talent pool employer')) {
        return res.status(400).json({ error: rpcErr.message, code: 'invalid_employer' });
      }
      if (rpcErr.message && rpcErr.message.includes('Invalid rule value')) {
        return res.status(400).json({ error: rpcErr.message, code: 'invalid_rule' });
      }
      throw rpcErr;
    }

    res.json({ success: true });
  } catch (err) {
    console.error('PUT /me/visibility-rules error:', err);
    res.status(500).json({ error: 'Failed to update visibility rules' });
  }
});

// ── Talent pool: candidate invites ───────────────────────────────────────────

// GET /me/invites — list all incoming talent pool invites for this candidate.
router.get('/me/invites', async (req, res) => {
  if (!checkTalentPoolGate(req, res)) return;
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    const { data: invites, error: iErr } = await supabase
      .from('talent_pool_invites')
      .select('id, employer_id, status, invited_at, responded_at, token, token_expires')
      .eq('candidate_id', candidate.id)
      .order('invited_at', { ascending: false });

    if (iErr) throw iErr;

    let result = invites || [];
    if (result.length > 0) {
      const empIds = [...new Set(result.map(i => i.employer_id))];
      const { data: employers } = await supabase
        .from('employers').select('id, company_name').in('id', empIds);
      const nameMap = Object.fromEntries((employers || []).map(e => [e.id, e.company_name]));
      result = result.map(i => ({ ...i, employer_name: nameMap[i.employer_id] || null }));
    }

    res.json({ invites: result });
  } catch (err) {
    console.error('GET /me/invites error:', err);
    res.status(500).json({ error: 'Failed to fetch invites' });
  }
});

// GET /me/invites/:token — get a single invite by token (candidate-facing).
router.get('/me/invites/:token', async (req, res) => {
  if (!checkTalentPoolGate(req, res)) return;
  try {
    const { token } = req.params;
    const { data: invite, error: iErr } = await supabase
      .from('talent_pool_invites')
      .select('id, employer_id, candidate_id, status, invited_at, token_expires')
      .eq('token', token)
      .maybeSingle();

    if (iErr) throw iErr;
    if (!invite) return res.status(404).json({ error: 'Invite not found' });

    if (new Date(invite.token_expires) < new Date()) {
      return res.status(410).json({ error: 'This invitation has expired', code: 'invite_expired' });
    }

    // Verify this invite belongs to the signed-in candidate.
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate || candidate.id !== invite.candidate_id) {
      return res.status(403).json({ error: 'Not authorised' });
    }

    const { data: employer } = await supabase
      .from('employers').select('company_name').eq('id', invite.employer_id).single();

    const employerName = employer?.company_name || 'the employer';
    res.json({
      id:                    invite.id,
      status:                invite.status,
      invited_at:            invite.invited_at,
      token_expires:         invite.token_expires,
      employer_name:         employerName,
      invite_wording_version: POOL_INVITE_WORDING_VERSION,
      invite_consent_copy:   POOL_INVITE_CONSENT_COPY.replace('{Employer}', employerName),
      accept_confirmation:   POOL_ACCEPT_CONFIRMATION_TEMPLATE.replace('{employer_name}', employerName),
    });
  } catch (err) {
    console.error('GET /me/invites/:token error:', err);
    res.status(500).json({ error: 'Failed to fetch invite' });
  }
});

// POST /me/invites/:token/accept — candidate accepts a talent pool invite.
// Validates wording_version before writing; stamps consent_at and
// consent_wording_version. Does NOT create a talent_pool_members row (Phase 3).
router.post('/me/invites/:token/accept', async (req, res) => {
  if (!checkTalentPoolGate(req, res)) return;
  try {
    const { token } = req.params;
    const { wording_version } = req.body;

    const { data: invite, error: iErr } = await supabase
      .from('talent_pool_invites')
      .select('id, candidate_id, status, token_expires')
      .eq('token', token)
      .maybeSingle();

    if (iErr) throw iErr;
    if (!invite) return res.status(404).json({ error: 'Invite not found' });

    if (new Date(invite.token_expires) < new Date()) {
      return res.status(410).json({ error: 'This invitation has expired', code: 'invite_expired' });
    }

    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate || candidate.id !== invite.candidate_id) {
      return res.status(403).json({ error: 'Not authorised' });
    }

    if (invite.status !== 'invited') {
      return res.status(409).json({ error: 'Invite is not in invited status', code: 'invalid_status' });
    }

    if (wording_version !== POOL_INVITE_WORDING_VERSION) {
      return res.status(409).json({
        error:           'Consent wording has been updated. Please reload and re-read before accepting.',
        code:            'wording_version_mismatch',
        current_version: POOL_INVITE_WORDING_VERSION,
      });
    }

    const now = new Date().toISOString();
    const { error: uErr } = await supabase
      .from('talent_pool_invites')
      .update({
        status:                  'accepted',
        responded_at:            now,
        consent_at:              now,
        consent_wording_version: POOL_INVITE_WORDING_VERSION,
      })
      .eq('id', invite.id);

    if (uErr) throw uErr;

    res.json({ success: true });
  } catch (err) {
    console.error('POST /me/invites/:token/accept error:', err);
    res.status(500).json({ error: 'Failed to accept invite' });
  }
});

// GET /me/pool-memberships — list candidate's active pool memberships with employer names.
router.get('/me/pool-memberships', async (req, res) => {
  if (!checkTalentPoolGate(req, res)) return;
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    const { data: members, error: mErr } = await supabase
      .from('talent_pool_members')
      .select('id, employer_id, joined_at, status, paused_reason, paused_at')
      .eq('candidate_id', candidate.id)
      .in('status', ['active', 'paused']);

    if (mErr) throw mErr;
    if (!members || members.length === 0) return res.json({ memberships: [] });

    const empIds = members.map(m => m.employer_id);
    const { data: employers } = await supabase
      .from('employers').select('id, company_name').in('id', empIds);
    const nameMap = Object.fromEntries((employers || []).map(e => [e.id, e.company_name]));

    res.json({
      memberships: members.map(m => ({
        id:            m.id,
        employer_id:   m.employer_id,
        employer_name: nameMap[m.employer_id] || null,
        joined_at:     m.joined_at,
        status:        m.status,
        paused_reason: m.paused_reason || null,
        paused_at:     m.paused_at || null,
      }))
    });
  } catch (err) {
    console.error('GET /me/pool-memberships error:', err);
    res.status(500).json({ error: 'Failed to fetch memberships' });
  }
});

// POST /me/pool-membership/:employer_id/leave — candidate leaves an employer's talent pool.
// Sets status='left' and left_at. The member row remains so re-invite is blocked.
router.post('/me/pool-membership/:employer_id/leave', async (req, res) => {
  if (!checkTalentPoolGate(req, res)) return;
  try {
    const { employer_id } = req.params;

    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    const { data, error: uErr } = await supabase
      .from('talent_pool_members')
      .update({ status: 'left', left_at: new Date().toISOString() })
      .eq('candidate_id', candidate.id)
      .eq('employer_id', employer_id)
      .in('status', ['active', 'paused'])
      .select('id')
      .maybeSingle();

    if (uErr) throw uErr;
    if (!data) return res.status(409).json({ error: 'No active membership found', code: 'not_member' });

    await auditLog({
      tableName:   'talent_pool_members',
      recordId:    data.id,
      action:      'UPDATE',
      performedBy: req.userId,
      ipAddress:   req.ip,
    });

    res.json({ success: true });
  } catch (err) {
    console.error('POST /me/pool-membership/:employer_id/leave error:', err);
    res.status(500).json({ error: 'Failed to leave pool' });
  }
});

// POST /me/invites/:token/decline — candidate declines a talent pool invite.
router.post('/me/invites/:token/decline', async (req, res) => {
  if (!checkTalentPoolGate(req, res)) return;
  try {
    const { token } = req.params;

    const { data: invite, error: iErr } = await supabase
      .from('talent_pool_invites')
      .select('id, candidate_id, status, token_expires')
      .eq('token', token)
      .maybeSingle();

    if (iErr) throw iErr;
    if (!invite) return res.status(404).json({ error: 'Invite not found' });

    if (new Date(invite.token_expires) < new Date()) {
      return res.status(410).json({ error: 'This invitation has expired', code: 'invite_expired' });
    }

    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate || candidate.id !== invite.candidate_id) {
      return res.status(403).json({ error: 'Not authorised' });
    }

    if (invite.status !== 'invited') {
      return res.status(409).json({ error: 'Invite is not in invited status', code: 'invalid_status' });
    }

    const { error: uErr } = await supabase
      .from('talent_pool_invites')
      .update({ status: 'declined', responded_at: new Date().toISOString() })
      .eq('id', invite.id);

    if (uErr) throw uErr;

    res.json({ success: true });
  } catch (err) {
    console.error('POST /me/invites/:token/decline error:', err);
    res.status(500).json({ error: 'Failed to decline invite' });
  }
});

// ── GET /api/candidates/me/shifts ────────────────────────────────────────────
// Returns booked shifts (guard is chosen), open shifts near them, and alert status.
router.get('/me/shifts', async (req, res) => {
  try {
    const { data: cand, error: cErr } = await supabase
      .from('candidates')
      .select('id, shift_alerts_opt_in')
      .eq('clerk_user_id', req.userId)
      .maybeSingle();
    if (cErr) throw cErr;
    if (!cand) return res.status(404).json({ error: 'Candidate not found' });

    const now = new Date().toISOString();

    // Booked: guard is the chosen candidate, shift filled, not yet ended
    const { data: bookedRows, error: bErr } = await supabase
      .from('shifts')
      .select(
        'id, site_town, site_name, site_address, report_to, escalation_contacts, ' +
        'site_tasks, shift_start, shift_end, rate_per_hour, pay_terms, employer_id'
      )
      .eq('chosen_candidate_id', cand.id)
      .eq('status', 'filled')
      .gt('shift_end', now)
      .order('shift_start', { ascending: true });
    if (bErr) throw bErr;

    // Near you: shifts this guard was alerted about that are still open
    const { data: srRows, error: srErr } = await supabase
      .from('shift_responses')
      .select('shift_id, token, distance_miles, response')
      .eq('candidate_id', cand.id);
    if (srErr) throw srErr;

    const srMap = new Map((srRows || []).map(r => [r.shift_id, r]));
    const shiftIds = (srRows || []).map(r => r.shift_id);

    let nearShifts = [];
    if (shiftIds.length > 0) {
      const { data: openShifts, error: osErr } = await supabase
        .from('shifts')
        .select('id, site_town, shift_start, shift_end, rate_per_hour, pay_terms, licence_types, employer_id')
        .in('id', shiftIds)
        .eq('status', 'open')
        .gt('shift_start', now)
        .order('shift_start', { ascending: true });
      if (osErr) throw osErr;
      nearShifts = openShifts || [];
    }

    // Employer names for all shifts
    const empIds = [...new Set([
      ...(bookedRows || []).map(s => s.employer_id),
      ...nearShifts.map(s => s.employer_id),
    ])];
    const empMap = {};
    if (empIds.length > 0) {
      const { data: emps } = await supabase
        .from('employers')
        .select('id, company_name')
        .in('id', empIds);
      for (const e of (emps || [])) empMap[e.id] = e.company_name;
    }

    const booked = (bookedRows || []).map(s => ({
      id:                  s.id,
      site_town:           s.site_town,
      site_name:           s.site_name           || null,
      site_address:        s.site_address,
      report_to:           s.report_to,
      escalation_contacts: s.escalation_contacts || null,
      site_tasks:          s.site_tasks          || null,
      shift_start:         s.shift_start,
      shift_end:           s.shift_end,
      rate_per_hour:       s.rate_per_hour,
      pay_terms:           s.pay_terms,
      employer_name:       empMap[s.employer_id] || null,
    }));

    const near_you = nearShifts.map(s => {
      const sr = srMap.get(s.id);
      return {
        id:             s.id,
        site_town:      s.site_town,
        shift_start:    s.shift_start,
        shift_end:      s.shift_end,
        rate_per_hour:  s.rate_per_hour,
        pay_terms:      s.pay_terms,
        licence_types:  s.licence_types,
        distance_miles: sr ? sr.distance_miles : null,
        response:       sr ? sr.response       : null,
        token:          sr ? sr.token          : null,
        employer_name:  empMap[s.employer_id]  || null,
      };
    });

    res.json({ booked, near_you, alerts: cand.shift_alerts_opt_in || false });
  } catch (err) {
    console.error('GET /api/candidates/me/shifts error:', err);
    res.status(500).json({ error: 'Failed to load shifts' });
  }
});

// ── PATCH /api/candidates/me/shift-alerts ────────────────────────────────────
// { opt_in: boolean }  — turns shift email/SMS/WhatsApp alerts on or off.
router.patch('/me/shift-alerts', async (req, res) => {
  try {
    const { opt_in } = req.body;
    if (typeof opt_in !== 'boolean') {
      return res.status(422).json({ error: 'opt_in must be a boolean' });
    }

    const { data: cand, error: cErr } = await supabase
      .from('candidates')
      .select('id')
      .eq('clerk_user_id', req.userId)
      .maybeSingle();
    if (cErr) throw cErr;
    if (!cand) return res.status(404).json({ error: 'Candidate not found' });

    const now = new Date().toISOString();
    const updates = opt_in
      ? { shift_alerts_opt_in: true,  shift_alerts_opt_in_at: now, shift_alerts_wording_version: 'shift-alerts-v2' }
      : { shift_alerts_opt_in: false, shift_alerts_opt_in_at: null, shift_alerts_wording_version: null };

    const { error: uErr } = await supabase
      .from('candidates')
      .update(updates)
      .eq('id', cand.id);
    if (uErr) throw uErr;

    await auditLog({
      tableName:   'candidates',
      recordId:    cand.id,
      action:      'UPDATE',
      performedBy: req.userId,
      ipAddress:   req.ip,
      changes:     { event: opt_in ? 'shift_alerts_opted_in' : 'shift_alerts_opted_out', source: 'app_toggle' },
    });

    res.json({ ok: true, opt_in });
  } catch (err) {
    console.error('PATCH /api/candidates/me/shift-alerts error:', err);
    res.status(500).json({ error: 'Failed to update alerts' });
  }
});

// ── PATCH /api/candidates/me/member-offers ───────────────────────────────────
// { opt_in: boolean }  — member offers and news emails. Off unless the officer ticks the box.
router.patch('/me/member-offers', async (req, res) => {
  try {
    const { opt_in } = req.body;
    if (typeof opt_in !== 'boolean') {
      return res.status(422).json({ error: 'opt_in must be a boolean' });
    }

    const { data: cand, error: cErr } = await supabase
      .from('candidates')
      .select('id, member_offers_wording_version')
      .eq('clerk_user_id', req.userId)
      .maybeSingle();
    if (cErr) throw cErr;
    if (!cand) return res.status(404).json({ error: 'Candidate not found' });

    const now = new Date().toISOString();
    const updates = opt_in
      ? { member_offers_opt_in: true,  member_offers_opt_in_at: now, member_offers_wording_version: 'member-offers-v1' }
      : { member_offers_opt_in: false, member_offers_opt_in_at: null, member_offers_wording_version: null };

    const { error: uErr } = await supabase
      .from('candidates')
      .update(updates)
      .eq('id', cand.id);
    if (uErr) throw uErr;

    await auditLog({
      tableName:   'candidates',
      recordId:    cand.id,
      action:      'UPDATE',
      performedBy: req.userId,
      ipAddress:   req.ip,
      changes:     {
        event: opt_in ? 'member_offers_opted_in' : 'member_offers_opted_out',
        wording_version: opt_in ? updates.member_offers_wording_version : cand.member_offers_wording_version,
        source: 'app_toggle',
      },
    });

    res.json({ ok: true, opt_in });
  } catch (err) {
    console.error('PATCH /api/candidates/me/member-offers error:', err);
    res.status(500).json({ error: 'Failed to update member offers' });
  }
});

module.exports = router;
module.exports.canApply = canApply;
module.exports.isBS7858Ready = isBS7858Ready;
module.exports.refreshBadge = refreshBadge;
