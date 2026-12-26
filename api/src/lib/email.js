const sgMail = require('@sendgrid/mail');
const { POOL_INVITE_EMAIL_PARA, POOL_CALLOUT_EMAIL_INTRO } = require('./poolWording');

function escHtml(str) {
  return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Same as escHtml, but keeps the line breaks someone typed in a longer note.
function escLines(str) {
  return escHtml(str).replace(/\r\n|\r|\n/g, '<br>');
}

// Subject lines are plain text, so they are not HTML-escaped. Line breaks come out.
function cleanSubject(str) {
  return String(str || '').replace(/[\r\n]+/g, ' ').trim();
}

// Trim whitespace and HTML-escape a display name.  Returns null when input is
// falsy so callers can do: safeName(firstName) || 'there'
function safeName(str) {
  return str ? escHtml(String(str).trim()) : null;
}

const FROM = {
  email: 'admin@uksecurityjobs.co.uk',
  name: 'UKSecurityJobs'
};

// ── BASE TEMPLATE ──
function baseTemplate(content) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<style>
*{box-sizing:border-box;margin:0;padding:0;}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;background:#f9fafb;color:#0b1222;}
.wrap{max-width:580px;margin:0 auto;padding:2rem 1rem;}
.logo{text-align:center;padding:1.5rem 0;}
.logo a{font-size:1.25rem;font-weight:800;text-decoration:none;}
.logo .uk{color:#1a52a8;}.logo .sec{color:#0b1222;}.logo .job{color:#1a52a8;}
.card{background:#fff;border-radius:12px;border:1px solid #e2e8f0;padding:2rem;}
h1{font-size:1.25rem;font-weight:800;color:#0b1222;margin-bottom:0.75rem;line-height:1.3;}
p{font-size:0.92rem;color:#4a5568;line-height:1.75;margin-bottom:1rem;}
p:last-child{margin-bottom:0;}
.btn{display:inline-block;background:#1a52a8;color:#ffffff !important;font-size:0.92rem;font-weight:700;padding:0.75rem 2rem;border-radius:8px;text-decoration:none !important;margin:1.25rem 0;}
.divider{border:none;border-top:1px solid #e2e8f0;margin:1.5rem 0;}
.detail-row{display:flex;justify-content:space-between;padding:0.5rem 0;border-bottom:1px solid #f1f5f9;font-size:0.85rem;}
.detail-row:last-child{border-bottom:none;}
.detail-label{color:#94a3b8;font-weight:600;}
.detail-value{color:#0b1222;font-weight:500;text-align:right;}
.notice{background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:1rem;margin-top:1.25rem;font-size:0.82rem;color:#0369a1;line-height:1.65;}
.footer{text-align:center;padding:1.5rem 0;font-size:0.75rem;color:#94a3b8;line-height:1.7;}
.footer a{color:#94a3b8;}
</style>
</head>
<body>
<div class="wrap">
  <div class="logo"><a href="https://www.uksecurityjobs.co.uk"><span class="uk">UK</span><span class="sec">Security</span><span class="job">Jobs</span></a></div>
  <div class="card">${content}</div>
  <div class="footer">
    &copy; 2026 UKSecurityJobs.co.uk &mdash; Digital Software Group Ltd<br>
    Registered in England &amp; Wales<br>
    <a href="https://www.uksecurityjobs.co.uk/privacy">Privacy Policy</a> &middot; <a href="https://www.uksecurityjobs.co.uk/terms">Terms</a>
  </div>
</div>
</body>
</html>`;
}

// ── SEND HELPER ──
// Click and open tracking are disabled globally — tracked links rewrite to
// sendgrid.net which triggers spam filters until link branding is configured.
async function send(to, rawSubject, html) {
  const subject = cleanSubject(rawSubject);
  try {
    sgMail.setApiKey(process.env.SENDGRID_API_KEY);
    await sgMail.send({
      from: FROM, to, subject, html,
      trackingSettings: {
        clickTracking: { enable: false, enableText: false },
        openTracking:  { enable: false },
      },
    });
    console.log(`Email sent: ${subject} → ${to}`);
    return true;
  } catch (err) {
    console.error(`Email failed: ${subject} → ${to}`, err?.response?.body || err.message);
    return false;
  }
}

// ── 1. SIA LICENCE VERIFIED ──
async function sendSiaVerified({ toEmail, firstName, licenceType }) {
  const html = baseTemplate(`
    <h1>Your SIA Licence Has Been Verified</h1>
    <p>Hi ${safeName(firstName) || 'there'},</p>
    <p>Your <strong>${escHtml(licenceType)}</strong> SIA licence has been verified by our team and your profile is now live to verified security employers on UKSecurityJobs.</p>
    <p>You can now apply for any matching role on the platform with a single click — no more filling in application forms.</p>
    <a href="https://app.uksecurityjobs.co.uk/jobs" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">View Security Jobs →</span></a>
    <hr class="divider"/>
    <p>Make sure your profile is 100% complete to unlock the best roles. A complete profile with full employment history and references is what employers are looking for.</p>
    <a href="https://app.uksecurityjobs.co.uk/dashboard" class="btn" style="background:#0b1222;color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Complete My Profile →</span></a>
  `);
  return send(toEmail, 'Your SIA licence has been verified — UKSecurityJobs', html);
}

// ── 2. APPLICATION SUBMITTED (CANDIDATE) ──
async function sendApplicationConfirmation({ toEmail, firstName, jobTitle, companyName, location }) {
  const html = baseTemplate(`
    <h1>Application Submitted</h1>
    <p>Hi ${safeName(firstName) || 'there'},</p>
    <p>Your application for the following role has been submitted successfully:</p>
    <div style="background:#f8fafc;border-radius:8px;padding:1rem;margin:1rem 0;">
      <div class="detail-row"><span class="detail-label">Role</span><span class="detail-value">${escHtml(jobTitle)}</span></div>
      <div class="detail-row"><span class="detail-label">Company</span><span class="detail-value">${escHtml(companyName)}</span></div>
      <div class="detail-row"><span class="detail-label">Location</span><span class="detail-value">${escHtml(location)}</span></div>
    </div>
    <p>Your full profile — including employment history, licence details and references — has been shared with the employer. You will hear back if you are shortlisted.</p>
    <a href="https://app.uksecurityjobs.co.uk/dashboard" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">View My Applications →</span></a>
    <div class="notice"><strong>Interview reminder:</strong> If you are invited to interview and cannot attend, you must notify the employer in advance. No-shows without prior notice result in a platform ban.</div>
  `);
  return send(toEmail, `Application submitted — ${jobTitle} at ${companyName}`, html);
}

// ── 3. INTERVIEW SCHEDULED (CANDIDATE) ──
async function sendInterviewScheduled({ toEmail, firstName, jobTitle, companyName, interviewDate, interviewLocation, interviewFormat, interviewNotes }) {
  const dateStr = interviewDate ? new Date(interviewDate).toLocaleDateString('en-GB', { weekday:'long', day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit' }) : 'To be confirmed';
  const formatLabel = { in_person: 'In person', video: 'Video call', phone: 'Phone call' }[interviewFormat] || interviewFormat || 'To be confirmed';
  const html = baseTemplate(`
    <h1>Interview Confirmed</h1>
    <p>Hi ${safeName(firstName) || 'there'},</p>
    <p>An interview has been arranged for your application:</p>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:1rem;margin:1rem 0;">
      <div class="detail-row"><span class="detail-label">Role</span><span class="detail-value">${escHtml(jobTitle)}</span></div>
      <div class="detail-row"><span class="detail-label">Company</span><span class="detail-value">${escHtml(companyName)}</span></div>
      <div class="detail-row"><span class="detail-label">Date &amp; Time</span><span class="detail-value">${dateStr}</span></div>
      <div class="detail-row"><span class="detail-label">Format</span><span class="detail-value">${escHtml(formatLabel)}</span></div>
      ${interviewLocation ? `<div class="detail-row"><span class="detail-label">Location</span><span class="detail-value">${escHtml(interviewLocation)}</span></div>` : ''}
    </div>
    ${interviewNotes ? `<p style="font-size:0.88rem;color:#4a5568;background:#f8fafc;border-radius:8px;padding:1rem;border:1px solid #e2e8f0;"><strong>Notes from employer:</strong> ${escLines(interviewNotes)}</p>` : ''}
    <p>Please bring the following documents to your interview:</p>
    <ul style="font-size:0.88rem;color:#4a5568;line-height:1.8;margin:0.5rem 0 1rem 1.25rem;">
      <li>Your SIA licence card</li>
      <li>Proof of right to work (passport or share code)</li>
      <li>Proof of address (bank statement or utility bill)</li>
      <li>Any relevant certificates (first aid, qualifications)</li>
    </ul>
    <div class="notice"><strong>Important:</strong> If you cannot attend, contact the employer immediately and update your application on UKSecurityJobs. Failure to attend without notice will result in a platform ban.</div>
  `);
  return send(toEmail, `Interview confirmed — ${jobTitle} at ${companyName}`, html);
}

// ── 4a. SHORTLISTED (CANDIDATE) ──
async function sendShortlisted({ toEmail, firstName, jobTitle, companyName, profileGaps = [], licencePending = false, rtwStatus = '' }) {
  const gapWarnings = profileGaps.length > 0
    ? `<div class="notice" style="border-left-color:#f59e0b;background:#fefce8;">
        <strong>Before your interview — items to prepare:</strong><br/>
        ${profileGaps.map(g => `&bull; ${escHtml(g)}`).join('<br/>')}
      </div>` : '';

  const licenceNote = licencePending
    ? `<div class="notice" style="border-left-color:#f59e0b;background:#fefce8;"><strong>SIA Licence pending verification:</strong> Bring your physical SIA licence card to the interview. The employer will verify it.</div>` : '';

  const rtwNote = rtwStatus && rtwStatus !== 'uk_irish_citizen'
    ? `<div class="notice" style="border-left-color:#1a52a8;background:#eff6ff;"><strong>Right to work:</strong> Bring your original right to work documents to the interview. Employers are legally required to check them before you start work.</div>` : '';

  const html = baseTemplate(`
    <h1>You have been shortlisted</h1>
    <p>Hi ${safeName(firstName) || 'there'},</p>
    <p>Good news — <strong>${escHtml(companyName)}</strong> has shortlisted you for <strong>${escHtml(jobTitle)}</strong>.</p>
    <p>They will be in touch shortly to arrange an interview. When they do, you will receive time slot options by email — select your preferred time immediately. Do not leave it.</p>

    <div style="background:#f8fafc;border-radius:8px;padding:1rem 1.25rem;margin:1.25rem 0;font-size:14px;color:#334155;line-height:1.75;">
      <strong style="color:#0b1222;display:block;margin-bottom:0.5rem;">Standard documents to bring:</strong>
      &bull; Valid SIA licence card (physical card, not a photo)<br/>
      &bull; Passport or birth certificate (right to work)<br/>
      &bull; National Insurance number<br/>
      &bull; Proof of address documents you declared on your profile
    </div>

    ${gapWarnings}
    ${licenceNote}
    ${rtwNote}

    <div class="notice"><strong>Professional conduct:</strong> Once you confirm an interview slot, you are making a firm commitment to attend. Failure to attend without at least 24 hours notice will result in a no-show recorded against your profile and may lead to suspension.</div>

    <a href="https://app.uksecurityjobs.co.uk/dashboard" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">View My Applications →</span></a>
  `);
  return send(toEmail, `You have been shortlisted — ${jobTitle} at ${companyName}`, html);
}

// ── 4. APPLICATION UNSUCCESSFUL (CANDIDATE) ──
async function sendApplicationUnsuccessful({ toEmail, firstName, jobTitle, companyName }) {
  const html = baseTemplate(`
    <h1>Application Update</h1>
    <p>Hi ${safeName(firstName) || 'there'},</p>
    <p>Thank you for applying for <strong>${escHtml(jobTitle)}</strong> at <strong>${escHtml(companyName)}</strong>.</p>
    <p>On this occasion your application has not been taken forward. This is not a reflection of your suitability for security work — employers have specific requirements for each role and it is often simply a question of availability, location or experience.</p>
    <p>Your profile remains live and active. New security vacancies are added regularly — keep your availability status up to date and you will continue to be matched with suitable roles.</p>
    <a href="https://app.uksecurityjobs.co.uk/jobs" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Browse Current Vacancies →</span></a>
  `);
  return send(toEmail, `Application update — ${jobTitle} at ${companyName}`, html);
}

// ── 5. NEW APPLICANT (EMPLOYER) ──
async function sendNewApplicant({ toEmail, companyName, jobTitle, candidateFirstName, applicationId }) {
  const html = baseTemplate(`
    <h1>New Application Received</h1>
    <p>Hi ${safeName(companyName) || 'there'},</p>
    <p>A new application has been received for <strong>${escHtml(jobTitle)}</strong>.</p>
    <p>We have checked the candidate's SIA licence on the public SIA register. Open the application to see their profile.</p>
    <a href="https://app.uksecurityjobs.co.uk/employer" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">View Application →</span></a>
    <div class="notice"><strong>Right to Work reminder:</strong> You must verify original right to work documents before this candidate starts work. UKSecurityJobs candidate declarations do not constitute a statutory right to work check.</div>
  `);
  return send(toEmail, `New application for ${jobTitle} — UKSecurityJobs`, html);
}

// ── 6. COMPANY REGISTRATION CONFIRMED (EMPLOYER) ──
async function sendEmployerWelcome({ toEmail, companyName, contactName }) {
  const html = baseTemplate(`
    <h1>Company Registration Confirmed</h1>
    <p>Hi ${safeName(contactName) || 'there'},</p>
    <p><strong>${escHtml(companyName)}</strong> has been registered on UKSecurityJobs. We check every company before it can post. We will email you when your account is approved, and you can then post jobs and one-off shifts. It is free to use.</p>
    <p>Officers need an in-date SIA licence, checked on the public SIA register, before they can apply.</p>
    <a href="https://app.uksecurityjobs.co.uk/employer" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Go to Your Dashboard →</span></a>
    <div class="notice"><strong>Right to Work:</strong> You remain legally responsible for verifying right to work for every candidate before they start work. Use the <a href="https://www.gov.uk/check-job-applicant-right-to-work" style="color:#0369a1;">Home Office online service</a> for share code verifications.</div>
  `);
  return send(toEmail, 'Company registration confirmed — UKSecurityJobs', html);
}

// ── 6b. EMPLOYER APPROVED ──
async function sendEmployerApproved({ toEmail, companyName, contactName }) {
  const html = baseTemplate(`
    <h1>Your Company Has Been Approved</h1>
    <p>Hi ${safeName(contactName) || 'there'},</p>
    <p><strong>${escHtml(companyName)}</strong> has been approved on UKSecurityJobs. You can now post jobs and one-off shifts. It is free to use.</p>
    <a href="https://app.uksecurityjobs.co.uk/employer" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Go to Your Dashboard →</span></a>
    <div class="notice"><strong>Right to Work:</strong> You remain legally responsible for checking right to work for every candidate before they start work.</div>
  `);
  return send(toEmail, 'Your company has been approved — UKSecurityJobs', html);
}

// ── 7. ADMIN — NEW SIA VERIFICATION REQUEST ──
// Lists every licence in the save: each one has to be checked against the SIA register.
async function sendAdminSiaRequest({ candidateName, licences }) {
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@uksecurityjobs.co.uk';
  const licenceRows = licences.map((l, i) => {
    const label = licences.length > 1 ? `Licence ${i + 1}` : 'Licence';
    return `
      <div class="detail-row"><span class="detail-label">${label} Type</span><span class="detail-value">${escHtml(l.type)}</span></div>
      <div class="detail-row"><span class="detail-label">${label} Number</span><span class="detail-value">${escHtml(l.number)}</span></div>
      <div class="detail-row"><span class="detail-label">${label} Expiry</span><span class="detail-value">${escHtml(String(l.expiry || 'Not given'))}</span></div>`;
  }).join('');
  const html = baseTemplate(`
    <h1>New SIA Verification Request</h1>
    <div style="background:#f8fafc;border-radius:8px;padding:1rem;margin:1rem 0;">
      <div class="detail-row"><span class="detail-label">Candidate</span><span class="detail-value">${safeName(candidateName) || 'Unknown'}</span></div>${licenceRows}
    </div>
    <a href="https://www.uksecurityjobs.co.uk/admin.html" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Go to Admin Panel →</span></a>
  `);
  return send(adminEmail, `SIA verification required — ${candidateName}`, html);
}

// ── 8. INCOMPLETE PROFILE NUDGE — 24h ──
// blocking = items that prevent applying (verified SIA, personal details)
// badge    = items that prevent the BS7858-ready badge (the other 6 areas)
async function sendNudge24h({ toEmail, firstName, blocking, badge }) {
  let subject, content;

  if (blocking.length > 0) {
    // Case A: candidate cannot apply yet
    const list = blocking.map(m => `<li style="margin-bottom:0.35rem;">${escHtml(m)}</li>`).join('');
    subject = 'Finish your profile to start applying — UKSecurityJobs';
    content = `
      <h1>You're almost ready to apply, ${safeName(firstName) || 'there'}</h1>
      <p>Hi ${safeName(firstName) || 'there'},</p>
      <p>You started building your profile yesterday. A couple of things still need to be in place before you can apply for roles.</p>
      <p><strong>Still needed to apply:</strong></p>
      <ul style="font-size:0.9rem;color:#4a5568;line-height:1.8;margin:0.5rem 0 1.25rem 1.25rem;">${list}</ul>
      <a href="https://app.uksecurityjobs.co.uk/dashboard" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Continue My Profile →</span></a>
      <hr class="divider"/>
      <p style="font-size:0.85rem;color:#64748b;">Once these are in place, you can apply to any role with a single click — no forms to fill in.</p>
    `;
  } else {
    // Case B: candidate can apply, badge sections remaining
    const list = badge.map(m => `<li style="margin-bottom:0.35rem;">${escHtml(m)}</li>`).join('');
    subject = 'You can apply now — complete your profile to earn your badge';
    content = `
      <h1>You can apply now, ${safeName(firstName) || 'there'}</h1>
      <p>Hi ${safeName(firstName) || 'there'},</p>
      <p>Your SIA licence is verified and your profile is ready — you can apply for roles on UKSecurityJobs right now.</p>
      <p>To earn the <strong>BS7858-ready badge</strong> — which shows employers you are ready for security clearance checks — you still need to add:</p>
      <ul style="font-size:0.9rem;color:#4a5568;line-height:1.8;margin:0.5rem 0 1.25rem 1.25rem;">${list}</ul>
      <a href="https://app.uksecurityjobs.co.uk/jobs" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Browse Security Jobs →</span></a>
      <a href="https://app.uksecurityjobs.co.uk/dashboard" class="btn" style="background:#0b1222;color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Add Remaining Details →</span></a>
      <hr class="divider"/>
      <p style="font-size:0.85rem;color:#64748b;">Employers running BS7858 background checks look for a full five-year address and employment history, plus reference contacts.</p>
    `;
  }

  return send(toEmail, subject, baseTemplate(content));
}

// ── 9. INCOMPLETE PROFILE NUDGE — 72h ──
async function sendNudge72h({ toEmail, firstName, blocking, badge }) {
  let subject, content;

  if (blocking.length > 0) {
    // Case A: candidate cannot apply yet
    const list = blocking.map(m => `<li style="margin-bottom:0.35rem;">${escHtml(m)}</li>`).join('');
    subject = 'New roles available — your profile needs attention';
    content = `
      <h1>New roles are live, ${safeName(firstName) || 'there'}</h1>
      <p>Hi ${safeName(firstName) || 'there'},</p>
      <p>Security vacancies are being added to UKSecurityJobs. To apply, you need to complete the following:</p>
      <ul style="font-size:0.9rem;color:#4a5568;line-height:1.8;margin:0.5rem 0 1.25rem 1.25rem;">${list}</ul>
      <a href="https://app.uksecurityjobs.co.uk/dashboard" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Finish My Profile →</span></a>
      <hr class="divider"/>
      <div class="notice"><strong>Verified candidates apply with a single click.</strong> Once your profile is in order, every role on the platform is one click away — no forms to fill in.</div>
    `;
  } else {
    // Case B: candidate can apply, badge sections remaining
    const list = badge.map(m => `<li style="margin-bottom:0.35rem;">${escHtml(m)}</li>`).join('');
    subject = 'New roles available — add your history to earn the BS7858 badge';
    content = `
      <h1>New roles are live and you can apply, ${safeName(firstName) || 'there'}</h1>
      <p>Hi ${safeName(firstName) || 'there'},</p>
      <p>Security vacancies are being added to UKSecurityJobs and you are already set up to apply. Your SIA licence is verified and your basic details are in place.</p>
      <p>To earn the <strong>BS7858-ready badge</strong> — prioritised by employers running security clearance checks — you still need to add:</p>
      <ul style="font-size:0.9rem;color:#4a5568;line-height:1.8;margin:0.5rem 0 1.25rem 1.25rem;">${list}</ul>
      <a href="https://app.uksecurityjobs.co.uk/jobs" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Browse Security Jobs →</span></a>
      <a href="https://app.uksecurityjobs.co.uk/dashboard" class="btn" style="background:#0b1222;color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Add Remaining Details →</span></a>
      <hr class="divider"/>
      <div class="notice"><strong>BS7858-ready candidates are prioritised by employers running background checks.</strong> Adding your history now means you will be at the front of the queue when relevant roles go live.</div>
    `;
  }

  return send(toEmail, subject, baseTemplate(content));
}

// ── 10. FINAL WARNING — NO SIA LICENCE ──
async function sendFinalWarningEmail({ toEmail, firstName, deadlineDate }) {
  const deadline = new Date(deadlineDate).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
  const html = baseTemplate(`
    <h1>Add your SIA licence or your account will be closed</h1>
    <p>Hi ${safeName(firstName) || 'there'},</p>
    <p>You registered on UKSecurityJobs but have not yet added an SIA licence to your profile.</p>
    <p>UKSecurityJobs is a verified platform — every candidate must hold a valid SIA licence. Without one, we cannot make your profile visible to employers.</p>
    <p><strong>If no SIA licence is added by ${deadline}, your account and all associated data will be permanently deleted.</strong></p>
    <p>It takes two minutes. Add your licence, complete your profile, and you can join the talent pool — and let work come to you.</p>
    <a href="https://app.uksecurityjobs.co.uk/profile" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Add My SIA Licence ›</span></a>
    <hr class="divider"/>
    <p style="font-size:0.85rem;color:#64748b;">If you believe this is an error or need help adding your licence, reply to this email or contact <a href="mailto:admin@uksecurityjobs.co.uk" style="color:#1a52a8;">admin@uksecurityjobs.co.uk</a>.</p>
    <p style="font-size:0.85rem;color:#64748b;">If you no longer wish to use UKSecurityJobs, you can ignore this email — your account will be closed automatically on the date above.</p>
  `);
  return send(toEmail, 'Add your SIA licence or your account will be closed — UKSecurityJobs', html);
}

// ── 11. TALENT POOL INVITE (CANDIDATE) ──
// candidateFirstName and employerName are HTML-escaped via safeName/escHtml before insertion.
async function sendPoolInvite({ toEmail, candidateFirstName, employerName, token }) {
  const acceptUrl    = `https://app.uksecurityjobs.co.uk/invite/${token}`;
  const safeEmployer = escHtml(employerName);
  const html = baseTemplate(`
    <h1>You have been invited to a talent pool</h1>
    <p>Hi ${safeName(candidateFirstName) || 'there'},</p>
    <p><strong>${safeEmployer}</strong> ${POOL_INVITE_EMAIL_PARA}</p>
    <a href="${acceptUrl}" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">View Invitation →</span></a>
    <hr class="divider"/>
    <p style="font-size:0.82rem;color:#64748b;">If you did not expect this email, you can safely ignore it. No action is required unless you want to accept.</p>
  `);
  return send(toEmail, `Talent pool invitation from ${employerName} — UKSecurityJobs`, html);
}

// ── 12. SHIFT CALLOUT (CANDIDATE) ──
// Formats a UTC shift range in Europe/London time.
// Same-day:     "Thu 24 Sep, 18:45–22:00"
// Overnight:    "Thu 24 Sep 18:45 – Fri 25 Sep 13:40"
function formatShiftDay(startUtc) {
  return new Date(startUtc).toLocaleString('en-GB', {
    timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short',
  });
}

function formatShiftRange(startUtc, endUtc) {
  const toL = (d, opts) =>
    new Date(d).toLocaleString('en-GB', { timeZone: 'Europe/London', ...opts });
  const startTime = toL(startUtc, { hour: '2-digit', minute: '2-digit', hour12: false });
  const endTime   = toL(endUtc,   { hour: '2-digit', minute: '2-digit', hour12: false });
  // Compare calendar dates in London time using a numeric-only locale string for reliability.
  const startDay = toL(startUtc, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const endDay   = toL(endUtc,   { day: '2-digit', month: '2-digit', year: 'numeric' });
  if (startDay === endDay) {
    const dayPart = toL(startUtc, { weekday: 'short', day: 'numeric', month: 'short' });
    return `${dayPart}, ${startTime}–${endTime}`;
  }
  const startFull = toL(startUtc, { weekday: 'short', day: 'numeric', month: 'short' });
  const endFull   = toL(endUtc,   { weekday: 'short', day: 'numeric', month: 'short' });
  return `${startFull} ${startTime} – ${endFull} ${endTime}`;
}

async function sendPoolCallout({ toEmail, candidateFirstName, employerName, shiftRange, siteTown, jobSummary, rate, respondUrl }) {
  const safeEmp   = escHtml(employerName);
  const safeSite  = escHtml(siteTown);
  const safeJob   = escHtml(jobSummary);
  const safeRange = escHtml(shiftRange);
  const rateRow   = rate ? `<div class="detail-row"><span class="detail-label">Rate</span><span class="detail-value">${escHtml(rate)}</span></div>` : '';
  const html = baseTemplate(`
    <h1>Shift callout from ${safeEmp}</h1>
    <p>Hi ${safeName(candidateFirstName) || 'there'},</p>
    <p><strong>${safeEmp}</strong> ${POOL_CALLOUT_EMAIL_INTRO}</p>
    <div style="background:#f8fafc;border-radius:8px;padding:1rem;margin:1rem 0;">
      <div class="detail-row"><span class="detail-label">Shift</span><span class="detail-value">${safeRange}</span></div>
      <div class="detail-row"><span class="detail-label">Site</span><span class="detail-value">${safeSite}</span></div>
      <div class="detail-row"><span class="detail-label">Role</span><span class="detail-value">${safeJob}</span></div>
      ${rateRow}
    </div>
    <a href="${respondUrl}" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Respond to Callout →</span></a>
    <hr class="divider"/>
    <p style="font-size:0.82rem;color:#64748b;">This link expires when the shift starts. You can change your response at any time before then.</p>
  `);
  return send(toEmail, `Shift callout from ${employerName} — UKSecurityJobs`, html);
}

// ── OPT-OUT CHECK ──
// email_optouts is a token store — a row existing only means an unsubscribe
// token was issued (e.g. the candidate received an email). A person is opted
// out ONLY when opted_out_at IS NOT NULL. Never treat row existence as opted out.
async function isOptedOut(db, email) {
  const { data } = await db
    .from('email_optouts')
    .select('opted_out_at')
    .eq('email', email)
    .not('opted_out_at', 'is', null)
    .maybeSingle();
  return data !== null;
}

// ── SHIFT ALERT OPT-IN ──
/**
 * sendShiftAlertOptIn
 *
 * Sends a one-tap email opt-in invite for shift alerts.
 *
 * @param {object} opts
 * @param {string} opts.to          — candidate email
 * @param {string} opts.firstName   — candidate first name (or null)
 * @param {string} opts.optInUrl    — https://app.uksecurityjobs.co.uk/shift-alerts/:token
 * @param {string} opts.unsubUrl    — https://app.uksecurityjobs.co.uk/unsubscribe/:token
 */
async function sendShiftAlertOptIn({ to, firstName, optInUrl, unsubUrl }) {
  const html = baseTemplate(`
    <h1>Want shifts near you?</h1>
    <p>Hi ${safeName(firstName) || 'there'},</p>
    <p>We're starting shift alerts on UKSecurityJobs. When a security company needs cover near you, we'll let you know, and you tap to say you want it.</p>
    <p>Guards who switch this on hear about shifts first.</p>
    <a href="${optInUrl}" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">Yes, send me shifts</span></a>
    <hr class="divider"/>
    <p style="font-size:0.82rem;color:#64748b;">We'll only contact you about real shifts. No newsletters.</p>
    <p style="font-size:0.75rem;color:#94a3b8;margin-top:1rem;"><a href="${unsubUrl}" style="color:#94a3b8;">Unsubscribe from UKSecurityJobs emails</a></p>
  `);
  return send(to, 'Want shifts near you?', html);
}

// ── 13. SHIFT ALERT (GUARD) ──
async function sendShiftAlert({
  toEmail, firstName, employerName,
  siteTown, shiftRange, shiftStartUtc, shiftEndUtc,
  licenceTypes, ratePerHour, payTerms,
  distanceMiles, notes, respondUrl, stopAlertsPageUrl, unsubUrl,
}) {
  const safeEmp  = escHtml(employerName);
  const safeTown = escHtml(siteTown);

  const durationHours = (new Date(shiftEndUtc) - new Date(shiftStartUtc)) / 3_600_000;
  const estTotal      = Math.round(ratePerHour * durationHours);

  const PAY_LABELS = { next_day: 'next day', weekly: 'weekly', monthly: 'monthly' };
  const payLabel   = PAY_LABELS[payTerms] || escHtml(payTerms);

  const licenceStr = (Array.isArray(licenceTypes) ? licenceTypes : [licenceTypes])
    .map(escHtml).join(', ');

  const distRow = distanceMiles != null
    ? `<div class="detail-row"><span class="detail-label">Distance</span><span class="detail-value">${escHtml(String(Number(distanceMiles).toFixed(1)))} miles from you</span></div>`
    : '';

  const html = baseTemplate(`
    <h1>Shift near you: ${safeTown}</h1>
    <p>Hi ${safeName(firstName) || 'there'},</p>
    <p><strong>${safeEmp}</strong> needs a guard.</p>
    <div style="background:#f8fafc;border-radius:8px;padding:1rem;margin:1rem 0;">
      <div class="detail-row"><span class="detail-label">When</span><span class="detail-value">${escHtml(shiftRange)}</span></div>
      <div class="detail-row"><span class="detail-label">Pay</span><span class="detail-value">£${escHtml(String(ratePerHour))} an hour, est. £${estTotal} total</span></div>
      <div class="detail-row"><span class="detail-label">Paid</span><span class="detail-value">${payLabel}</span></div>
      <div class="detail-row"><span class="detail-label">Licence</span><span class="detail-value">${licenceStr}</span></div>
      ${distRow}
    </div>
    ${notes ? `<p><strong>About this shift:</strong> ${escLines(notes)}</p>` : ''}
    <a href="${respondUrl}" class="btn" style="color:#ffffff;text-decoration:none;"><span style="color:#ffffff;text-decoration:none;">See the shift →</span></a>
    <div class="notice">Have your passport or share code ready. The company will check it before you start.</div>
    <hr class="divider"/>
    <p style="font-size:0.75rem;color:#94a3b8;margin-top:1rem;">
      <a href="${stopAlertsPageUrl}" style="color:#94a3b8;">Stop shift alerts</a>
      &nbsp;&middot;&nbsp;
      <a href="${unsubUrl}" style="color:#94a3b8;">Unsubscribe from all emails</a>
    </p>
  `);

  return send(toEmail, `Shift near you: ${siteTown}, ${shiftRange}`, html);
}

// ── 14. SHIFT FILLED / CANCELLED NOTICE (GUARD) ──
// shiftDay: short date string e.g. "Thu 24 Sep" (from formatShiftDay).
async function sendShiftFilledNotice({ toEmail, firstName, siteTown, shiftRange, shiftDay, filled }) {
  const dayLabel = shiftDay || shiftRange;
  const subject  = filled
    ? `Shift filled: ${siteTown}, ${dayLabel}`
    : `Shift cancelled: ${siteTown}, ${dayLabel}`;
  const heading  = filled ? 'Shift filled' : 'Shift cancelled';
  const body     = filled
    ? `The ${escHtml(siteTown)} shift on ${escHtml(dayLabel)} has been filled. Thanks for replying. More shifts coming soon.`
    : `The ${escHtml(siteTown)} shift on ${escHtml(dayLabel)} has been cancelled. The company no longer needs cover. Sorry, more shifts coming soon.`;

  const html = baseTemplate(`
    <h1>${heading}</h1>
    <p>Hi ${safeName(firstName) || 'there'},</p>
    <p>${body}</p>
    <hr class="divider"/>
    <p style="font-size:0.82rem;color:#64748b;">You're still signed up for shift alerts. We'll be in touch when another shift matches your location.</p>
  `);

  return send(toEmail, subject, html);
}

// ── 15. SHIFT BOOKED CONFIRMATION (CHOSEN GUARD) ──
async function sendShiftBooked({
  toEmail, firstName, employerName,
  siteTown, shiftRange, shiftStartUtc, shiftEndUtc,
  siteName, siteAddress, reportTo, escalationContacts, siteTasks,
  ratePerHour, payTerms,
}) {
  const toL       = (d, opts) => new Date(d).toLocaleString('en-GB', { timeZone: 'Europe/London', ...opts });
  const shiftDay  = formatShiftDay(shiftStartUtc);
  const startTime = toL(shiftStartUtc, { hour: '2-digit', minute: '2-digit', hour12: false });
  const endTime   = toL(shiftEndUtc,   { hour: '2-digit', minute: '2-digit', hour12: false });

  const PAY_LABELS   = { next_day: 'next day', weekly: 'weekly', monthly: 'monthly' };
  const payLabel     = PAY_LABELS[payTerms] || escHtml(payTerms);
  const mapsUrl      = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(siteAddress)}`;

  const siteNameRow     = siteName           ? `<div class="detail-row"><span class="detail-label">Site name</span><span class="detail-value">${escHtml(siteName)}</span></div>` : '';
  const escalationRow   = escalationContacts ? `<div class="detail-row"><span class="detail-label">Escalation</span><span class="detail-value">${escLines(escalationContacts)}</span></div>` : '';
  const tasksRow        = siteTasks          ? `<div class="detail-row"><span class="detail-label">Tasks</span><span class="detail-value">${escLines(siteTasks)}</span></div>` : '';

  const html = baseTemplate(`
    <h1>You're booked</h1>
    <p>Hi ${safeName(firstName) || 'there'},</p>
    <p>You've been selected for this shift. All the details are below.</p>
    <div style="background:#f8fafc;border-radius:8px;padding:1rem;margin:1rem 0;">
      <div class="detail-row"><span class="detail-label">Company</span><span class="detail-value">${escHtml(employerName)}</span></div>
      <div class="detail-row"><span class="detail-label">When</span><span class="detail-value">${escHtml(shiftRange)}</span></div>
      ${siteNameRow}
      <div class="detail-row"><span class="detail-label">Address</span><span class="detail-value"><a href="${mapsUrl}" style="color:#1a52a8;">${escHtml(siteAddress)}</a></span></div>
      <div class="detail-row"><span class="detail-label">Report to</span><span class="detail-value">${escHtml(reportTo)}</span></div>
      ${escalationRow}
      ${tasksRow}
      <div class="detail-row"><span class="detail-label">Pay</span><span class="detail-value">£${escHtml(String(ratePerHour))} an hour, paid ${payLabel}</span></div>
    </div>
    <div class="notice">Bring your SIA badge, and your passport or share code if the company hasn't checked it yet.</div>
  `);

  return send(toEmail, `You're booked: ${siteTown}, ${shiftDay} ${startTime}–${endTime}`, html);
}

module.exports = {
  baseTemplate,
  isOptedOut,
  send,
  escHtml,
  escLines,
  cleanSubject,
  safeName,
  sendSiaVerified,
  sendApplicationConfirmation,
  sendInterviewScheduled,
  sendShortlisted,
  sendApplicationUnsuccessful,
  sendNewApplicant,
  sendEmployerWelcome,
  sendEmployerApproved,
  sendAdminSiaRequest,
  sendNudge24h,
  sendNudge72h,
  sendFinalWarningEmail,
  sendPoolInvite,
  formatShiftRange,
  sendPoolCallout,
  sendShiftAlertOptIn,
  sendShiftAlert,
  sendShiftFilledNotice,
  sendShiftBooked,
  formatShiftDay,
};
