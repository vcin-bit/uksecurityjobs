const express = require('express');
const router = express.Router();
const { supabase, getClientForUser, encrypt, decrypt, auditLog } = require('../lib/supabase');
const email = require('../lib/email');
const { refreshBadge } = require('./candidates');
const { parseLicences } = require('../lib/licences');

// GET /api/sia
router.get('/', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate) return res.json({ licences: [] });

    const { data: licences, error } = await db
      .from('sia_licences').select('*').eq('candidate_id', candidate.id);
    if (error) throw error;

    const decrypted = await Promise.all((licences||[]).map(async (lic) => {
      const licence_number = await decrypt(lic.licence_number_encrypted).catch(() => '');
      const { licence_number_encrypted, ...rest } = lic;
      return { ...rest, licence_number };
    }));

    res.json({ licences: decrypted });
  } catch (err) {
    console.error('GET /sia error:', err);
    res.status(500).json({ error: 'Failed to fetch licences' });
  }
});

// PUT /api/sia — upsert all licences for this candidate (replaces POST)
router.put('/', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    const { licences } = req.body;
    if (!Array.isArray(licences)) return res.status(400).json({ error: 'licences must be array' });

    const { rows, error: invalid } = parseLicences(licences);
    if (invalid) return res.status(400).json({ error: invalid });

    // Save the new licences before removing the old ones, so a failed save
    // never leaves the candidate with nothing.
    const { data: existing, error: existingError } = await db
      .from('sia_licences').select('id').eq('candidate_id', candidate.id);
    if (existingError) throw existingError;

    const newRows = await Promise.all(rows.map(async (row) => ({
      candidate_id: candidate.id,
      licence_number_encrypted: await encrypt(row.number),
      licence_type: row.type,
      expiry_date: row.expiry,
      verified: false
    })));

    const { error: insertError } = await db.from('sia_licences').insert(newRows);
    if (insertError) throw insertError;

    if (existing.length > 0) {
      const { error: deleteError } = await db
        .from('sia_licences').delete().in('id', existing.map(l => l.id));
      if (deleteError) throw deleteError;
    }

    await auditLog({ tableName: 'sia_licences', recordId: candidate.id, action: 'UPDATE', performedBy: req.userId, ipAddress: req.ip });

    // Recompute badge — all re-inserted licences are unverified, so badge will flip to false
    // if the candidate held a verified licence before this PUT
    refreshBadge(db, candidate.id).catch(e => console.error('refreshBadge PUT /sia:', e));

    // Notify admin of new verification requests
    const { data: personal } = await db.from('personal_details').select('first_name, last_name').eq('candidate_id', candidate.id).maybeSingle();
    const candidateName = personal ? `${personal.first_name || ''} ${personal.last_name || ''}`.trim() : 'Unknown';
    email.sendAdminSiaRequest({
      candidateName,
      licenceType: rows[0].type,
      licenceNumber: rows[0].number,
    }).catch(e => console.error('Admin SIA email failed:', e));

    res.json({ success: true });
  } catch (err) {
    console.error('PUT /sia error:', err);
    res.status(500).json({ error: 'Failed to save licences' });
  }
});

// Keep POST for backward compatibility
router.post('/', async (req, res) => {
  try {
    const db = getClientForUser(req.token);
    const { data: candidate } = await db
      .from('candidates').select('id').eq('clerk_user_id', req.userId).single();
    if (!candidate) return res.status(404).json({ error: 'Profile not found' });

    const { licence_number, licence_type, expiry_date } = req.body;
    if (!licence_number || !licence_type) return res.status(400).json({ error: 'licence_number and licence_type required' });

    const licence_number_encrypted = await encrypt(licence_number);
    const { data: licence, error } = await db.from('sia_licences').insert({
      candidate_id: candidate.id, licence_number_encrypted, licence_type, expiry_date: expiry_date || null, verified: false
    }).select().single();

    if (error) throw error;
    res.status(201).json({ success: true, id: licence.id });
  } catch (err) {
    console.error('POST /sia error:', err);
    res.status(500).json({ error: 'Failed to add licence' });
  }
});

module.exports = router;
