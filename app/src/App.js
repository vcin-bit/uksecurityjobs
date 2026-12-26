import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useSearchParams, useParams, useLocation } from 'react-router-dom';
import { ClerkProvider, SignedIn, SignedOut, useUser, useClerk, useAuth, useSignUp, useSignIn } from '@clerk/clerk-react';
import { apiRequest, startApiKeepAlive, getDiscoverability, updateDiscoverability, updateVisibilityRules, getPoolEmployers, getShortlist, sendInvite, getCandidateInvites, getInviteByToken, acceptInvite, declineInvite, getAcceptedInvites, recordOutcome, getPoolMemberships, leavePool, getPoolMembers, sendCallout, getCallouts, getCalloutDetail, closeCallout, getCalloutPublic, respondToCallout } from './api';
import './styles.css';
import { authErrorText, PASSWORD_HINT, SIGN_IN_RESET_MESSAGE } from './authErrors';

startApiKeepAlive();

// ── Analytics helpers ─────────────────────────────────────────────────────────
// Both GA4 (gtag) and Meta Pixel (fbq) are loaded by index.html only after
// cookie consent. These wrappers are no-ops when the libraries are absent.

// Fire a GA4 event. No personal data (no email, name, or IDs) in any call.
function gtagEvent(name, params) {
  if (typeof window.gtag === 'function') {
    window.gtag('event', name, params || {});
  }
}

// ── Meta Pixel — fires PageView on every client-side route change ─────────────
// The initial PageView is already fired by index.html on load, so we skip the
// first effect run to avoid a double-count.
function MetaPixelPageView() {
  const location = useLocation();
  const mounted = React.useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    if (typeof window.fbq === 'function') {
      window.fbq('track', 'PageView');
    }
  }, [location.pathname]);
  return null;
}

// Formats a UTC shift range as a human-readable London-time string.
// Same day:  "Thu 24 Sep, 18:45–22:00"
// Overnight: "Thu 24 Sep 18:45 – Fri 25 Sep 13:40"
function fmtShiftRange(startUtc, endUtc) {
  const toL = (d, opts) => new Date(d).toLocaleString('en-GB', { timeZone: 'Europe/London', ...opts });
  const startTime = toL(startUtc, { hour: '2-digit', minute: '2-digit', hour12: false });
  const endTime   = toL(endUtc,   { hour: '2-digit', minute: '2-digit', hour12: false });
  const startDay  = toL(startUtc, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const endDay    = toL(endUtc,   { day: '2-digit', month: '2-digit', year: 'numeric' });
  if (startDay === endDay) {
    return `${toL(startUtc, { weekday: 'short', day: 'numeric', month: 'short' })}, ${startTime}–${endTime}`;
  }
  return `${toL(startUtc, { weekday: 'short', day: 'numeric', month: 'short' })} ${startTime} – ${toL(endUtc, { weekday: 'short', day: 'numeric', month: 'short' })} ${endTime}`;
}

const CLERK_KEY = 'pk_live_Y2xlcmsudWtzZWN1cml0eWpvYnMuY28udWsk';

// ── LOGO ──
function Logo() {
  return (
    <a href="https://www.uksecurityjobs.co.uk" className="logo">
      <span className="uk">UK</span><span className="sec">Security</span><span className="job">Jobs</span>
    </a>
  );
}

// ── NAV ──
function Nav() {
  const { signOut } = useClerk();
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [isEmployer, setIsEmployer] = React.useState(false);

  React.useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    apiRequest('/api/employers/me', 'GET', null, getToken)
      .then(r => { if (r.employer) setIsEmployer(true); })
      .catch(() => {});
  }, [isLoaded, isSignedIn]);

  return (
    <nav className="nav">
      <div className="nav-inner">
        <Logo />
        <div className="nav-links">
          {!isEmployer && <a className="nav-link nav-link-secondary" href="/jobs">Jobs</a>}
          <a className="nav-link nav-link-secondary" href="mailto:support@uksecurityjobs.co.uk" style={{display:'flex',alignItems:'center',gap:'0.35rem'}}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
            Help
          </a>
          <SignedIn>
            {isEmployer && <a className="nav-link" href="/employer" style={{color:'#1a52a8',fontWeight:700}}>Employer Dashboard</a>}
            {!isEmployer && <a className="nav-link" href="/dashboard">My Profile</a>}
            <button className="nav-btn" onClick={() => signOut({ redirectUrl: '/' })}>Sign out</button>
          </SignedIn>
          <SignedOut>
            <a className="nav-link" href="/sign-in">Sign in</a>
            <a className="nav-btn-link" href="/sign-up">Register free</a>
          </SignedOut>
        </div>
      </div>
    </nav>
  );
}

// ── PROGRESS RINGS ──
function ProgressRings({ sections, onGoToStep }) {
  const total = sections.length;
  const completed = sections.filter(s => s.complete).length;
  const overallPct = Math.round((completed / total) * 100);
  const size = 180;
  const cx = size / 2, cy = size / 2, r = 70;
  const circ = 2 * Math.PI * r;
  const offset = circ - (overallPct / 100) * circ;
  const color = overallPct >= 80 ? '#10b981' : overallPct >= 50 ? '#f59e0b' : '#1a52a8';

  return (
    <div className="rings-wrap">
      <div className="ring-main">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle cx={cx} cy={cy} r={r} stroke="#f3f4f6" strokeWidth="10" fill="none"/>
          <circle cx={cx} cy={cy} r={r} stroke={color} strokeWidth="10" fill="none"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            style={{transform:'rotate(-90deg)',transformOrigin:'center',transition:'stroke-dashoffset 0.6s ease'}}
          />
        </svg>
        <div className="ring-label">
          <div className="ring-pct" style={{color}}>{overallPct}%</div>
          <div className="ring-sub">Complete</div>
        </div>
      </div>
      <div className="ring-sections">
        {sections.map((s,i) => {
          const r2=22, c2=2*Math.PI*r2;
          const sectionColors = ['#1a52a8','#0891b2','#7c3aed','#db2777','#dc2626','#d97706','#059669','#0284c7','#6d28d9'];
          const baseColor = sectionColors[i % sectionColors.length];
          // pending = submitted but awaiting admin verification (SIA)
          const col = s.complete ? baseColor : s.pending ? '#f59e0b' : s.started ? baseColor + 'aa' : '#e2e8f0';
          const pct = s.complete ? 100 : s.pending ? 75 : s.started ? 50 : 0;
          const off2 = c2 - (pct/100)*c2;
          return (
            <div key={i} className="ring-mini" title={s.name} style={{cursor: onGoToStep ? 'pointer' : 'default'}} onClick={() => onGoToStep && onGoToStep(i)}>
              <svg width="56" height="56" viewBox="0 0 56 56">
                <circle cx="28" cy="28" r={r2} stroke="#f3f4f6" strokeWidth="5" fill="none"/>
                <circle cx="28" cy="28" r={r2} stroke={col} strokeWidth="5" fill="none"
                  strokeLinecap="round"
                  strokeDasharray={c2}
                  strokeDashoffset={off2}
                  style={{transform:'rotate(-90deg)',transformOrigin:'center',transition:'stroke-dashoffset 0.4s'}}
                />
                {s.complete && (
                  <path d="M19 28 L25 34 L37 22" stroke={baseColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
                )}
                {s.pending && !s.complete && (
                  <text x="28" y="33" textAnchor="middle" fontSize="12" fill="#f59e0b" fontWeight="700">?</text>
                )}
              </svg>
              <div className="ring-mini-label" style={{color:col}}>{s.short}</div>
            </div>
          );
        })}
      </div>
      {onGoToStep && <div style={{textAlign:'center',fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.5rem'}}>Click any circle above to edit that section</div>}
    </div>
  );
}

// ── STEP SHELL ──
function StepShell({ step, total, title, why, children, onBack, onNext, nextLabel='Save & Continue', saving }) {
  const pct = Math.round((step / total) * 100);
  return (
    <div className="step-shell">
      <div className="step-progress-bar">
        <div className="step-progress-fill" style={{width:`${pct}%`}}></div>
      </div>
      <div className="step-header">
        <div className="step-count">Step {step} of {total}</div>
        <h2 className="step-title">{title}</h2>
        {why && <div className="step-why"><span className="why-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="8"/><line x1="12" y1="12" x2="12" y2="16"/></svg></span>{why}</div>}
      </div>
      <div className="step-body">{children}</div>
      <div className="step-footer">
        {onBack && <button className="btn-back" onClick={onBack}>&#8592; Back</button>}
        <button className="btn-next" onClick={onNext} disabled={saving}>
          {saving ? 'Saving...' : nextLabel}
        </button>
      </div>
    </div>
  );
}

// ── FORM COMPONENTS ──
function Field({ label, hint, children }) {
  return (
    <div className="field">
      <label className="field-label">{label}</label>
      {hint && <div className="field-hint">{hint}</div>}
      {children}
    </div>
  );
}
function Input({ onChange, ...props }) { return <input className="f-input" onChange={e => onChange && onChange(e.target.value)} {...props}/>; }
function Select({ children, onChange, ...props }) { return <select className="f-select" onChange={e => onChange && onChange(e.target.value)} {...props}>{children}</select>; }
function Radio({ name, value, label, checked, onChange }) {
  return (
    <button
      type="button"
      onClick={() => onChange(value)}
      style={{
        padding:'0.45rem 1.1rem',
        borderRadius:'6px',
        border: checked ? '2px solid #1a52a8' : '1.5px solid #e2e8f0',
        background: checked ? '#eff6ff' : '#fff',
        color: checked ? '#1a52a8' : '#4a5568',
        fontWeight: checked ? 700 : 500,
        cursor:'pointer',
        fontSize:'0.88rem',
        fontFamily:'inherit',
        transition:'all 0.15s'
      }}
    >
      {label}
    </button>
  );
}
function Checkbox({ label, checked, onChange }) {
  return (
    <button
      type="button"
      onClick={onChange}
      style={{
        display:'flex',alignItems:'center',gap:'0.5rem',
        padding:'0.4rem 0.75rem',
        borderRadius:'6px',
        border: checked ? '2px solid #1a52a8' : '1.5px solid #e2e8f0',
        background: checked ? '#eff6ff' : '#fff',
        color: checked ? '#1a52a8' : '#4a5568',
        fontWeight: checked ? 600 : 400,
        cursor:'pointer',
        fontSize:'0.85rem',
        fontFamily:'inherit',
        textAlign:'left',
        transition:'all 0.15s',
        width:'100%'
      }}
    >
      <span style={{
        width:'15px',height:'15px',borderRadius:'3px',flexShrink:0,
        border: checked ? '2px solid #1a52a8' : '1.5px solid #cbd5e1',
        background: checked ? '#1a52a8' : '#fff',
        display:'flex',alignItems:'center',justifyContent:'center'
      }}>
        {checked && <svg width="9" height="7" viewBox="0 0 9 7" fill="none"><path d="M1 3.5L3.5 6L8 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>}
      </span>
      {label}
    </button>
  );
}

// ── COMPLETED STEP WRAPPER ──
function CompletedStep({ title, summary, onEdit, onNext, onBack }) {
  return (
    <div className="step-shell">
      <div className="step-progress-bar"><div className="step-progress-fill" style={{width:'100%',background:'#10b981'}}></div></div>
      <div className="step-header" style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:'1rem'}}>
        <div>
          <div style={{display:'flex',alignItems:'center',gap:'0.5rem',marginBottom:'0.4rem'}}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><path d="M9 12l2 2 4-4"/></svg>
            <span style={{fontSize:'0.72rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.15em',color:'#10b981'}}>Completed</span>
          </div>
          <h2 className="step-title" style={{marginBottom:'0'}}>{title}</h2>
        </div>
        <button type="button" onClick={onEdit} style={{flexShrink:0,marginTop:'0.25rem',background:'#f1f5f9',color:'#0b1222',border:'1px solid #e2e8f0',borderRadius:'8px',padding:'0.5rem 1.1rem',fontSize:'0.85rem',fontWeight:600,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap'}}>
          Edit
        </button>
      </div>
      <div className="step-body" style={{paddingTop:'1rem',paddingBottom:'1rem'}}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))',gap:'0.75rem'}}>
          {summary.map((item,i) => item.value ? (
            <div key={i} style={{background:'#f8fafc',borderRadius:'8px',padding:'0.75rem'}}>
              <div style={{fontSize:'0.68rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',color:'#94a3b8',marginBottom:'0.25rem'}}>{item.label}</div>
              <div style={{fontSize:'0.875rem',color:'#0b1222',fontWeight:500}}>{item.value}</div>
            </div>
          ) : null)}
        </div>
      </div>
      <div className="step-footer">
        {onBack && <button className="btn-back" onClick={onBack}>&#8592; Back</button>}
        <button className="btn-next" onClick={onNext}>Continue &#8250;</button>
      </div>
    </div>
  );
}


function StepWelcome({ onNext, name }) {
  return (
    <div className="welcome-screen">
      <div className="welcome-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><path d="M9 12l2 2 4-4"/></svg></div>
      <h1>Welcome, {name}.</h1>
      <p className="welcome-lead">Two minutes to start applying.</p>
      <div className="welcome-cards">
        <div className="wcard">
          <div className="wcard-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg></div>
          <div className="wcard-title">Your SIA licence number</div>
          <div className="wcard-desc">The 16-digit number on your licence card. We check it against the SIA register.</div>
        </div>
        <div className="wcard">
          <div className="wcard-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M12 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/><path d="M2 22c0-5.523 4.477-10 10-10s10 4.477 10 10"/></svg></div>
          <div className="wcard-title">Your personal details</div>
          <div className="wcard-desc">Name, contact details and location.</div>
        </div>
      </div>
      <p style={{fontSize:'0.85rem',color:'#64748b',lineHeight:1.65,marginTop:'1.25rem',marginBottom:0}}>
        That's all you need to start applying. Complete your full profile once to become BS7858 Ready — then join the talent pool and let work come to you. Extra shifts on your days off, without applying.
      </p>
      <button className="btn-next" style={{width:'100%',marginTop:'2rem'}} onClick={onNext}>
        Add my SIA licence &#8250;
      </button>
    </div>
  );
}

// ── STEP 2: SIA LICENCES ──
function StepSIA({ data, onChange, onBack, onNext, isComplete }) {
  const [editing, setEditing] = React.useState(!isComplete);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);
  const normaliseLicence = (l) => ({
    type: l.type || l.licence_type || '',
    number: l.number || l.licence_number || '',
    expiry: l.expiry || l.expiry_date || '',
    expiryMonth: l.expiryMonth || (l.expiry_date ? l.expiry_date.split('-')[1] : l.expiry ? l.expiry.split('-')[1] : '') || '',
    expiryYear: l.expiryYear || (l.expiry_date ? l.expiry_date.split('-')[0] : l.expiry ? l.expiry.split('-')[0] : '') || '',
    verified: l.verified || false,
    id: l.id || null,
  });
  const [licences, setLicences] = useState(
    data.licences?.length ? data.licences.map(normaliseLicence) : [{ type:'', number:'', expiry:'', expiryMonth:'', expiryYear:'' }]
  );
  const addLicence = () => setLicences([...licences, { type:'', number:'', expiry:'', expiryMonth:'', expiryYear:'' }]);
  const updateLicence = (i, field, val) => {
    const updated = licences.map((l,idx) => idx===i ? {...l,[field]:val} : l);
    setLicences(updated);
  };
  const removeLicence = (i) => setLicences(licences.filter((_,idx) => idx!==i));
  const save = () => {
    if (!licences.some(l => l.number?.trim())) {
      alert('Add your SIA licence number to continue.');
      return;
    }
    const invalidLic = licences.find(l => l.number && l.number.replace(/\s/g,'').length !== 16);
    if (invalidLic) { alert('Please enter a valid 16-digit SIA licence number.'); return; }
    if (licences.some(l => l.number?.trim() && !l.type)) { alert('Please choose your licence type.'); return; }
    if (licences.some(l => l.type && !l.number?.trim())) { alert('Please enter the number for each licence you add.'); return; }
    if (licences.some(l => l.number?.trim() && !(l.expiryMonth && l.expiryYear) && !l.expiry)) { alert('Please add the expiry date on your licence.'); return; }
    const mapped = licences.map(l => ({
      ...l,
      expiry: l.expiryYear && l.expiryMonth ? `${l.expiryYear}-${l.expiryMonth}-01` : l.expiry || ''
    }));
    onChange({ licences: mapped }); onNext();
  };
  const licenceTypes = ['Door Supervisor','Security Guard','CCTV Operator','Close Protection','Cash & Valuables in Transit','Key Holding','Non-Front Line'];

  if (isComplete && !editing) {
    return (
      <CompletedStep
        title="SIA Licence(s)"
        summary={licences.map((l,i) => ([
          { label: `Licence ${i+1} Type`, value: l.type || l.licence_type },
          { label: `Licence ${i+1} Status`, value: l.verified ? 'Verified' : 'Pending verification' },
          { label: `Licence ${i+1} Expiry`, value: l.expiry || l.expiry_date },
        ])).flat()}
        onEdit={() => setEditing(true)}
        onBack={onBack}
        onNext={onNext}
      />
    );
  }

  return (
    <StepShell step={2} total={11} title="SIA Licence(s)"
      why="Verifying your SIA licence is the first thing employers check. Once verified here, they can see you are licensed and legal — so they call you first."
      onBack={onBack} onNext={save}>
      {licences.map((lic, i) => (
        <div key={i} className="licence-block">
          {i > 0 && <div className="licence-block-header"><span>Additional Licence {i+1}</span><button className="btn-remove" onClick={()=>removeLicence(i)}>Remove</button></div>}
          <div className="field-row">
            <Field label="Licence Type">
              <Select value={lic.type} onChange={v=>updateLicence(i,"type",v)}>
                <option value="">Select type</option>
                {licenceTypes.map(t=><option key={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="SIA Licence Number" hint="Your 16-digit licence number">
              <Input type="text" placeholder="0000 0000 0000 0000" maxLength={19} value={lic.number}
                onChange={v=>updateLicence(i,"number",v)}/>
            </Field>
            <Field label="Expiry Date">
              <div className="field-row" style={{gap:'0.5rem',marginBottom:0}}>
                <Select value={lic.expiryMonth||''} onChange={v=>updateLicence(i,'expiryMonth',v)}>
                  <option value="">Month</option>
                  {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((m,mi)=><option key={mi} value={String(mi+1).padStart(2,'0')}>{m}</option>)}
                </Select>
                <Input type="number" placeholder="Year" min={new Date().getFullYear()} max={new Date().getFullYear()+10} value={lic.expiryYear||''} onChange={v=>updateLicence(i,'expiryYear',v)} style={{width:'90px'}}/>
              </div>
            </Field>
          </div>
          {lic.number && lic.number.replace(/\s/g,'').length !== 16 && (
            <div className="address-warning" style={{marginTop:'0.5rem'}}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12" y2="16"/></svg>
              SIA licence numbers are 16 digits — you have entered {lic.number.replace(/\s/g,'').length}. Please check and correct.
            </div>
          )}
          {lic.number && lic.number.replace(/\s/g,'').length === 16 && (
            <div className="pending-badge">Pending verification — our team will check this against the SIA register</div>
          )}
        </div>
      ))}
      {licences.length < 3 && (
        <button className="btn-add" onClick={addLicence}>+ Add Another Licence</button>
      )}
    </StepShell>
  );
}

// ── STEP 3: PERSONAL DETAILS ──
function StepPersonal({ data, onChange, onBack, onNext, isComplete }) {
  const [editing, setEditing] = React.useState(!isComplete);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);
  const raw = data.personal;
  const existingMovedIn = raw?.move_in_date || raw?.movedIn || '';
  const [form, setForm] = useState({
    firstName: raw?.first_name || raw?.firstName || '',
    lastName: raw?.last_name || raw?.lastName || '',
    phone: raw?.phone || '',
    dobDay: raw?.date_of_birth ? raw.date_of_birth.split('-')[2] : raw?.dob ? raw.dob.split('-')[2] : '',
    dobMonth: raw?.date_of_birth ? raw.date_of_birth.split('-')[1] : raw?.dob ? raw.dob.split('-')[1] : '',
    dobYear: raw?.date_of_birth ? raw.date_of_birth.split('-')[0] : raw?.dob ? raw.dob.split('-')[0] : '',
    right_to_work_proof: raw?.right_to_work_proof || '',
    years_experience: raw?.years_experience || '',
    shift_alerts_opt_in: raw?.shift_alerts_opt_in ?? false,
    address1: raw?.address_line1 || raw?.address1 || '',
    address2: raw?.address_line2 || raw?.address2 || '',
    town: raw?.city || raw?.town || '',
    county: raw?.county || '',
    postcode: raw?.postcode || '',
    movedIn: existingMovedIn,
    movedInMonth: existingMovedIn ? existingMovedIn.split('-')[1] : '',
    movedInYear: existingMovedIn ? existingMovedIn.split('-')[0] : '',
    currentAddr: 'yes',
    siaAddress: raw?.siaAddress || (raw?.sia_address_match === true ? 'yes' : raw?.sia_address_match === false ? 'no' : ''),
    dvlaAddress: raw?.dvlaAddress || (raw?.dvla_address_match === true ? 'yes' : raw?.dvla_address_match === false ? 'no' : ''),
    prevAddresses: raw?.prevAddresses || [],
  });

  const u = (f,v) => setForm(prev => ({...prev,[f]:v}));

  const addPrevAddress = () => setForm(prev => ({
    ...prev,
    prevAddresses: [...prev.prevAddresses, { line1:'', line2:'', town:'', county:'', postcode:'', from:'', to:'', gapExplanation:'' }]
  }));

  const updatePrevAddr = (i, f, v) => setForm(prev => {
    const arr = [...prev.prevAddresses];
    arr[i] = { ...arr[i], [f]: v };
    return { ...prev, prevAddresses: arr };
  });

  const removePrevAddr = (i) => setForm(prev => ({
    ...prev,
    prevAddresses: prev.prevAddresses.filter((_,idx) => idx !== i)
  }));

  // Calculate months at current address
  const movedInDate = form.movedInYear && form.movedInMonth ? `${form.movedInYear}-${form.movedInMonth}` : form.movedIn || '';
  const monthsAtCurrent = movedInDate
    ? Math.floor((new Date() - new Date(movedInDate + '-01')) / (1000 * 60 * 60 * 24 * 30.5))
    : 0;

  const needs5Year = monthsAtCurrent < 60 && movedInDate;

  // Gap detection — build timeline and find gaps
  const getGaps = () => {
    if (!movedInDate) return [];
    const fiveYearsAgo = new Date();
    fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);

    const periods = [];

    // Current address
    periods.push({
      start: new Date(movedInDate + '-01'),
      end: new Date(),
      label: 'Current address'
    });

    // Previous addresses — use fromYear/fromMonth and toYear/toMonth
    form.prevAddresses.forEach((addr, i) => {
      const from = addr.fromYear && addr.fromMonth ? `${addr.fromYear}-${addr.fromMonth}` : addr.from || '';
      const to = addr.toYear && addr.toMonth ? `${addr.toYear}-${addr.toMonth}` : addr.to || '';
      if (from && to) {
        periods.push({
          start: new Date(from + '-01'),
          end: new Date(to + '-01'),
          label: `Previous address ${i + 1} (${addr.line1 || 'no address entered'})`
        });
      }
    });

    // Sort by start date descending (most recent first)
    periods.sort((a, b) => b.start - a.start);

    const gaps = [];
    for (let i = 0; i < periods.length - 1; i++) {
      const current = periods[i];
      const next = periods[i + 1];
      // Gap exists if current period starts after next period ends (more than 35 days)
      const gapDays = Math.floor((current.start - next.end) / (1000 * 60 * 60 * 24));
      if (gapDays > 35) {
        const gapMonths = Math.round(gapDays / 30.5);
        gaps.push({
          from: next.end,
          to: current.start,
          days: gapDays,
          months: gapMonths,
          afterLabel: next.label,
          beforeLabel: current.label,
          index: i
        });
      }
    }

    // Check if history goes back 5 years
    if (periods.length > 0) {
      const earliest = periods[periods.length - 1];
      if (earliest.start > fiveYearsAgo) {
        const shortfallMonths = Math.round((earliest.start - fiveYearsAgo) / (1000 * 60 * 60 * 24 * 30.5));
        if (shortfallMonths > 1) {
          gaps.push({
            from: fiveYearsAgo,
            to: earliest.start,
            days: Math.floor((earliest.start - fiveYearsAgo) / (1000 * 60 * 60 * 24)),
            months: shortfallMonths,
            afterLabel: '5 years ago',
            beforeLabel: earliest.label,
            index: 99,
            shortfall: true
          });
        }
      }
    }

    return gaps;
  };

  const gaps = needs5Year ? getGaps() : [];
  const hasUnexplainedGaps = gaps.some(g => {
    if (g.shortfall) return true;
    const addr = form.prevAddresses[g.index];
    return !addr?.gapExplanation?.trim();
  });

  const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-GB', { month:'short', year:'numeric' }) : '—';

  const yearLabel = (months) => {
    const y = Math.floor(months/12), m = months%12;
    return y > 0 ? (y + ' yr' + (y>1?'s':'') + (m>0?' '+m+' mo':'')) : (months + ' month' + (months!==1?'s':''));
  };

  // Mandatory field validation
  const missingFields = [];
  if (!form.firstName?.trim()) missingFields.push('First name');
  if (!form.lastName?.trim()) missingFields.push('Last name');
  if (!form.phone?.trim()) missingFields.push('Phone number');
  if (!form.dobDay || !form.dobMonth || !form.dobYear) missingFields.push('Date of birth');
  if (!form.right_to_work_proof) missingFields.push('How will you prove your right to work?');
  if (!form.years_experience) missingFields.push('Years working in security');
  if (!form.address1?.trim()) missingFields.push('Address line 1');
  if (!form.town?.trim()) missingFields.push('Town / City');
  if (!form.postcode?.trim()) missingFields.push('Postcode');
  if (!movedInDate) missingFields.push('Month moved in');
  if (!form.siaAddress) missingFields.push('SIA licence address confirmation');

  const blockedByRtw = form.right_to_work_proof === 'no_right_to_work';
  const canSave = missingFields.length === 0 && !hasUnexplainedGaps && !blockedByRtw;

  const save = () => {
    if (!canSave) return;
    onChange({ personal: form });
    onNext();
  };

  if (isComplete && !editing) {
    const d = data.personal || {};
    return (
      <CompletedStep
        title="Personal Details"
        summary={[
          { label:'Name', value: [d.first_name, d.last_name].filter(Boolean).join(' ') },
          { label:'Phone', value: d.phone || '' },
          { label:'Date of Birth', value: d.date_of_birth || '' },
          { label:'Right to Work', value: { british_irish_passport:'British or Irish passport', share_code:'Share code (gov.uk)' }[d.right_to_work_proof] || '' },
          { label:'Experience', value: { under_1:'Under 1 year', '1_to_3':'1–3 years', '3_to_5':'3–5 years', '5_plus':'5+ years' }[d.years_experience] || '' },
          { label:'Address', value: [d.address_line1, d.city, d.postcode].filter(Boolean).join(', ') },
          { label:'SIA Address', value: d.sia_address_match === true ? 'You confirmed it matches' : d.sia_address_match === false ? 'You said it needs updating' : '' },
        ]}
        onEdit={() => setEditing(true)}
        onBack={onBack}
        onNext={onNext}
      />
    );
  }

  return (
    <StepShell step={3} total={11} title="Personal Details"
      why="Employers need to be able to contact you quickly. A complete personal profile also means vetting can start without any back-and-forth."
      onBack={onBack} onNext={save} nextLabel={!canSave ? 'Complete all required fields' : 'Save & Continue'}>

      {missingFields.length > 0 && (
        <div style={{background:'#fef9c3',border:'1px solid #fde047',borderRadius:'8px',padding:'0.875rem 1rem',marginBottom:'1.25rem'}}>
          <div style={{fontWeight:700,fontSize:'0.82rem',color:'#854d0e',marginBottom:'0.4rem'}}>Required fields missing:</div>
          <div style={{fontSize:'0.8rem',color:'#854d0e'}}>{missingFields.join(' · ')}</div>
        </div>
      )}

      <div className="field-row">
        <Field label="First Name *"><Input type="text" placeholder="John" value={form.firstName} onChange={v=>u('firstName',fmt.titleCase(v))}/></Field>
        <Field label="Last Name *"><Input type="text" placeholder="Smith" value={form.lastName} onChange={v=>u('lastName',fmt.titleCase(v))}/></Field>
      </div>
      <div className="field-row">
        <Field label="Phone Number *"><Input type="tel" placeholder="07700 000000" value={form.phone} onChange={v=>u('phone',fmt.phone(v))}/></Field>
        <Field label="Date of Birth *">
          <div className="field-row" style={{gap:'0.5rem',marginBottom:0}}>
            <Select value={form.dobDay} onChange={v=>u('dobDay',v)}>
              <option value="">Day</option>
              {Array.from({length:31},(_,i)=><option key={i+1} value={String(i+1).padStart(2,'0')}>{i+1}</option>)}
            </Select>
            <Select value={form.dobMonth} onChange={v=>u('dobMonth',v)}>
              <option value="">Month</option>
              {['January','February','March','April','May','June','July','August','September','October','November','December'].map((m,i)=><option key={i} value={String(i+1).padStart(2,'0')}>{m}</option>)}
            </Select>
            <Input type="number" placeholder="Year e.g. 1990" min="1940" max={new Date().getFullYear()-16} value={form.dobYear} onChange={v=>u('dobYear',v)} style={{width:'130px'}}/>
          </div>
        </Field>
      </div>
      <div className="divider"></div>
      <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222',marginBottom:'0.25rem'}}>Right to Work in the UK</div>
      <div style={{background:'#fef9c3',border:'1px solid #fde047',borderRadius:'8px',padding:'0.875rem 1rem',marginBottom:'1rem',fontSize:'0.8rem',color:'#854d0e',lineHeight:1.65}}>
        <strong>Important:</strong> Employers are legally required to verify your right to work using original documents before you start work. Providing false information here is a criminal offence.
      </div>
      <Field label="How will you prove your right to work? *">
        <div style={{display:'flex',flexDirection:'column',gap:'0.5rem'}}>
          <Radio name="right_to_work_proof" value="british_irish_passport" label="British or Irish passport" checked={form.right_to_work_proof==='british_irish_passport'} onChange={v=>u('right_to_work_proof',v)}/>
          <Radio name="right_to_work_proof" value="share_code" label="Share code from gov.uk" checked={form.right_to_work_proof==='share_code'} onChange={v=>u('right_to_work_proof',v)}/>
          <Radio name="right_to_work_proof" value="no_right_to_work" label="I don't have the right to work in the UK" checked={form.right_to_work_proof==='no_right_to_work'} onChange={v=>u('right_to_work_proof',v)}/>
        </div>
      </Field>

      {form.right_to_work_proof === 'no_right_to_work' && (
        <div style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:'8px',padding:'1rem',marginTop:'0.5rem'}}>
          <div style={{fontWeight:700,fontSize:'0.82rem',color:'#dc2626',marginBottom:'0.5rem'}}>Unable to Register</div>
          <div style={{fontSize:'0.8rem',color:'#7f1d1d',lineHeight:1.7}}>
            You must have the legal right to work in the United Kingdom to register as a candidate on this platform. If your immigration status changes in future, you are welcome to apply again.
          </div>
        </div>
      )}

      <Field label="Years working in security *">
        <Select value={form.years_experience} onChange={v=>u('years_experience',v)}>
          <option value="">Select</option>
          <option value="under_1">Under 1 year</option>
          <option value="1_to_3">1 to 3 years</option>
          <option value="3_to_5">3 to 5 years</option>
          <option value="5_plus">5 years or more</option>
        </Select>
      </Field>

      <div style={{display:'flex',alignItems:'flex-start',gap:'0.75rem',padding:'0.875rem 1rem',background:'#f0f9ff',border:'1px solid #bae6fd',borderRadius:'8px',marginTop:'0.5rem',marginBottom:'0.5rem'}}>
        <input type="checkbox" id="shift_alerts_opt_in" checked={form.shift_alerts_opt_in} onChange={e=>u('shift_alerts_opt_in',e.target.checked)} style={{marginTop:'2px',width:'16px',height:'16px',cursor:'pointer',accentColor:'#1a52a8'}}/>
        <label htmlFor="shift_alerts_opt_in" style={{fontSize:'0.85rem',color:'#0b1222',lineHeight:1.5,cursor:'pointer'}}>
          Send me shift alerts by email, text and WhatsApp. I can stop any time.
        </label>
      </div>

      <div className="divider"></div>
      <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222',marginBottom:'0.25rem'}}>Current Address</div>
      <div style={{fontSize:'0.82rem',color:'#64748b',marginBottom:'1rem'}}>We need your current address to verify your SIA licence and begin BS7858 checks.</div>

      <Field label="Address Line 1 *"><Input type="text" placeholder="House number and street name" value={form.address1} onChange={v=>u('address1',fmt.sentenceCase(v))}/></Field>
      <Field label="Address Line 2"><Input type="text" placeholder="Optional" value={form.address2} onChange={v=>u('address2',fmt.sentenceCase(v))}/></Field>
      <div className="field-row">
        <Field label="Town / City *"><Input type="text" placeholder="London" value={form.town} onChange={v=>u('town',fmt.titleCase(v))}/></Field>
        <Field label="County"><Input type="text" placeholder="Greater London" value={form.county} onChange={v=>u('county',fmt.titleCase(v))}/></Field>
        <Field label="Postcode *"><Input type="text" placeholder="SW1A 1AA" value={form.postcode} onChange={v=>u('postcode',fmt.postcode(v))}/></Field>
      </div>

      <Field label="Month moved in *">
        <div className="field-row" style={{gap:'0.5rem',marginBottom:0}}>
          <Select value={form.movedInMonth} onChange={v=>{const y=form.movedInYear; setForm(prev=>({...prev,movedInMonth:v,movedIn:y?y+'-'+v:''}));}}>
            <option value="">Month</option>
            {['January','February','March','April','May','June','July','August','September','October','November','December'].map((m,i)=><option key={i} value={String(i+1).padStart(2,'0')}>{m}</option>)}
          </Select>
          <Input type="number" placeholder="Year e.g. 2020" min="2000" max={new Date().getFullYear()} value={form.movedInYear} onChange={v=>{const m=form.movedInMonth; setForm(prev=>({...prev,movedInYear:v,movedIn:m?v+'-'+m:''}));}} style={{width:'130px'}}/>
        </div>
      </Field>

      {/* SIA question directly under address */}
      <Field label="Is your SIA licence registered to this address?">
        <div className="radio-row">
          <Radio name="siaAddress" value="yes" label="Yes" checked={form.siaAddress==='yes'} onChange={v=>u('siaAddress',v)}/>
          <Radio name="siaAddress" value="no" label="No" checked={form.siaAddress==='no'} onChange={v=>u('siaAddress',v)}/>
          <Radio name="siaAddress" value="na" label="Not applicable" checked={form.siaAddress==='na'} onChange={v=>u('siaAddress',v)}/>
        </div>
      </Field>
      {form.siaAddress === 'no' && (
        <div className="address-warning" style={{marginTop:'0.5rem'}}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12" y2="16"/></svg>
          <span>Your SIA licence address should match your current address. Update it through your <a href="https://services.sia.homeoffice.gov.uk/" target="_blank" rel="noopener noreferrer" className="inline-link">SIA online account</a>.</span>
        </div>
      )}

      {/* How long at current address */}
      {form.movedIn && (() => {
        const y = Math.floor(monthsAtCurrent/12), m = monthsAtCurrent%12;
        const label = y > 0 ? (y+' year'+(y>1?'s':'')+(m>0?' '+m+' month'+(m>1?'s':''):'')) : (monthsAtCurrent+' month'+(monthsAtCurrent!==1?'s':''));
        return monthsAtCurrent < 60 ? (
          <div style={{background:'#fff7ed',border:'1px solid #fed7aa',borderRadius:'10px',padding:'1rem 1.25rem',marginTop:'1rem'}}>
            <div style={{fontWeight:700,fontSize:'0.88rem',color:'#c2410c',marginBottom:'0.35rem'}}>
              You have lived here for <strong>{label}</strong> — address history required
            </div>
            <div style={{fontSize:'0.82rem',color:'#9a3412',lineHeight:'1.5'}}>
              BS7858 requires a full 5-year address history with no gaps. You will need to complete the <strong>Address History step</strong> later in this profile — have your previous addresses and exact move-in/move-out dates ready.
            </div>
          </div>
        ) : (
          <div className="address-ok" style={{marginTop:'1rem'}}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><path d="M9 12l2 2 4-4"/></svg>
            You have lived here for <strong>{label}</strong> — your current address covers your full 5-year BS7858 requirement.
          </div>
        );
      })()}

      {/* PREVIOUS ADDRESSES */}
      {needs5Year && (
        <div style={{marginTop:'1.5rem'}}>
          <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222',marginBottom:'0.25rem'}}>Previous Addresses</div>
          <div style={{fontSize:'0.82rem',color:'#64748b',marginBottom:'1.25rem'}}>
            Add every address going back 5 years. Dates must be exact — from the month you moved in to the month you moved out. Every month must be accounted for.
          </div>

          {form.prevAddresses.map((addr, i) => (
            <div key={i} className="history-block">
              <div className="history-block-header">
                <span>Previous Address {i+1}</span>
                <button className="btn-remove" onClick={()=>removePrevAddr(i)}>Remove</button>
              </div>
              <Field label="Address Line 1"><Input type="text" placeholder="House number and street" value={addr.line1} onChange={v=>updatePrevAddr(i,'line1',fmt.sentenceCase(v))}/></Field>
              <Field label="Address Line 2"><Input type="text" placeholder="Optional" value={addr.line2} onChange={v=>updatePrevAddr(i,'line2',fmt.sentenceCase(v))}/></Field>
              <div className="field-row">
                <Field label="Town / City"><Input type="text" value={addr.town} onChange={v=>updatePrevAddr(i,'town',fmt.titleCase(v))}/></Field>
                <Field label="County"><Input type="text" value={addr.county} onChange={v=>updatePrevAddr(i,'county',fmt.titleCase(v))}/></Field>
                <Field label="Postcode"><Input type="text" value={addr.postcode} onChange={v=>updatePrevAddr(i,'postcode',fmt.postcode(v))}/></Field>
              </div>
              <div className="field-row">
                <Field label="Month Moved In">
                  <div className="field-row" style={{gap:'0.5rem',marginBottom:0}}>
                    <Select value={addr.fromMonth||''} onChange={v=>updatePrevAddr(i,'fromMonth',v)}>
                      <option value="">Month</option>
                      {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((m,mi)=><option key={mi} value={String(mi+1).padStart(2,'0')}>{m}</option>)}
                    </Select>
                    <Input type="number" placeholder="Year" min="2000" max={new Date().getFullYear()} value={addr.fromYear||''} onChange={v=>updatePrevAddr(i,'fromYear',v)} style={{width:'100px'}}/>
                  </div>
                </Field>
                <Field label="Month Moved Out">
                  <div className="field-row" style={{gap:'0.5rem',marginBottom:0}}>
                    <Select value={addr.toMonth||''} onChange={v=>updatePrevAddr(i,'toMonth',v)}>
                      <option value="">Month</option>
                      {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((m,mi)=><option key={mi} value={String(mi+1).padStart(2,'0')}>{m}</option>)}
                    </Select>
                    <Input type="number" placeholder="Year" min="2000" max={new Date().getFullYear()} value={addr.toYear||''} onChange={v=>updatePrevAddr(i,'toYear',v)} style={{width:'100px'}}/>
                  </div>
                </Field>
              </div>
            </div>
          ))}

          <button className="btn-add" onClick={addPrevAddress}>+ Add Previous Address</button>

          {/* GAP DETECTION */}
          {gaps.length > 0 && (
            <div style={{marginTop:'1.5rem'}}>
              {gaps.map((gap, gi) => (
                <div key={gi} style={{background:'#fef2f2',border:'2px solid #dc2626',borderRadius:'10px',padding:'1.1rem 1.25rem',marginBottom:'1rem'}}>
                  <div style={{display:'flex',alignItems:'center',gap:'0.5rem',marginBottom:'0.5rem'}}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12" y2="16"/></svg>
                    <strong style={{color:'#dc2626',fontSize:'0.9rem'}}>
                      {gap.shortfall ? `Address history does not go back far enough — ${gap.months} month${gap.months!==1?'s':''} missing` : `Gap detected — ${gap.months} month${gap.months!==1?'s':''} unaccounted for`}
                    </strong>
                  </div>
                  <div style={{fontSize:'0.82rem',color:'#7f1d1d',marginBottom:'0.75rem'}}>
                    {gap.shortfall
                      ? `Your address history needs to go back to ${fmtDate(gap.from)}. Add more previous addresses above.`
                      : `There is a ${gap.months}-month gap between ${fmtDate(gap.from)} and ${fmtDate(gap.to)}. This is a red flag in BS7858 vetting — it must be explained.`
                    }
                  </div>
                  {!gap.shortfall && (
                    <>
                      <div style={{fontSize:'0.8rem',fontWeight:600,color:'#7f1d1d',marginBottom:'0.4rem'}}>
                        Where were you during this period? Supporting evidence may be required at interview.
                      </div>
                      <textarea
                        className="f-textarea"
                        rows={3}
                        placeholder="e.g. I was living abroad in Nigeria from Jan 2022 to Jun 2022 — I can provide passport stamps and flight records as evidence."
                        value={form.prevAddresses[gap.index]?.gapExplanation || ''}
                        onChange={e=>updatePrevAddr(gap.index,'gapExplanation',e.target.value)}
                        style={{borderColor:'#dc2626'}}
                      />
                      {!form.prevAddresses[gap.index]?.gapExplanation?.trim() && (
                        <div style={{fontSize:'0.75rem',color:'#dc2626',marginTop:'0.3rem',fontWeight:600}}>
                          This explanation is required before you can continue.
                        </div>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          {form.prevAddresses.length > 0 && gaps.length === 0 && (
            <div className="address-ok" style={{marginTop:'1rem'}}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><path d="M9 12l2 2 4-4"/></svg>
              No gaps detected — your address history is complete.
            </div>
          )}
        </div>
      )}

      <div className="divider"></div>
      <div className="prepare-notice">
        <div className="prepare-notice-title">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12" y2="16"/></svg>
          Now is a good time to prepare your proof of address
        </div>
        <p>Later in your profile you will need to upload proof that you live at this address. Start gathering these now so they are ready when you need them — and make sure you have them with you at any interview.</p>
        <div className="prepare-docs">
          <div className="prepare-doc"><span className="pd-check">✓</span> Bank statement — no older than 3 months</div>
          <div className="prepare-doc"><span className="pd-check">✓</span> Utility bill (gas, electric, water) — no older than 3 months</div>
          <div className="prepare-doc"><span className="pd-check">✓</span> Council tax letter — current year</div>
          <div className="prepare-doc"><span className="pd-check">✓</span> HMRC correspondence — dated within 12 months</div>
        </div>
        <p className="prepare-note">Documents must show your full name and current address. Screenshots are not accepted — originals or clear photos of originals only.</p>
      </div>
    </StepShell>
  );
}
// ── STEP 4: DRIVING LICENCE & TRANSPORT ──
function StepDriving({ data, onChange, onBack, onNext, isComplete }) {
  const [editing, setEditing] = React.useState(!isComplete);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);
  const raw = data.driving || {};
  const [form, setForm] = useState({
    hasLicence: raw.hasLicence || (raw.has_driving_licence ? 'yes' : raw.has_driving_licence === false ? 'no' : ''),
    licenceType: (raw.licenceType || raw.licence_type || '') === 'Full' ? 'Full UK' : (raw.licenceType || raw.licence_type || ''),
    licenceNumber: raw.licenceNumber || '',
    yearsHeld: raw.yearsHeld || '',
    points: raw.points || '',
    endorsements: raw.endorsements || raw.endorsement_codes || [],
    hasTransport: raw.hasTransport || (raw.has_own_vehicle ? 'yes' : raw.has_own_vehicle === false ? 'no' : ''),
    vehicleType: raw.vehicleType || '',
    taxed: raw.taxed || (raw.vehicle_taxed ? 'yes' : ''),
    moted: raw.moted || (raw.vehicle_mot_valid ? 'yes' : ''),
    insured: raw.insured || (raw.vehicle_insured ? 'yes' : ''),
    travelRadius: raw.travelRadius || (raw.travel_radius_miles ? String(raw.travel_radius_miles) : ''),
    dvlaAddress: raw.dvlaAddress || '',
  });
  const u = (f,v) => setForm({...form,[f]:v});
  const toggleEndorsement = (code) => {
    const list = form.endorsements.includes(code) ? form.endorsements.filter(c=>c!==code) : [...form.endorsements,code];
    setForm({...form, endorsements:list});
  };
  const endorsementCodes = ['SP30','SP50','IN10','CU80','CD10','CD30','DD40','DR10','DR20','MS10','TS10','TT99'];
  const save = () => { onChange({ driving: form }); onNext(); };

  if (isComplete && !editing) {
    return (
      <CompletedStep
        title="Driving & Transport"
        summary={(() => { const d=data.driving||{}; return [{label:"Driving Licence",value:d.hasLicence=="yes"||d.has_driving_licence?"Yes":"No"},{label:"Licence Type",value:d.licenceType||d.licence_type||""},{label:"Own Transport",value:d.hasTransport=="yes"||d.has_own_vehicle?"Yes":"No"},{label:"Travel Radius",value:d.travelRadius||d.travel_radius_miles?d.travelRadius||d.travel_radius_miles+" miles":""},{label:"DVLA Address",value:d.dvlaAddress=="yes"?"You confirmed it matches":d.dvlaAddress=="no"?"You said it doesn't match":""}]; })()}
        onEdit={() => setEditing(true)}
        onBack={onBack}
        onNext={onNext}
      />
    );
  }

  return (
    <StepShell step={4} total={11} title="Driving Licence & Transport"
      why="Having your own transport and a clean licence opens up significantly more roles — including higher-paying mobile patrol and response positions that candidates without transport cannot access."
      onBack={onBack} onNext={save}>
      <Field label="Do you hold a driving licence?">
        <div className="radio-row">
          <Radio name="hasLicence" value="yes" label="Yes" checked={form.hasLicence==='yes'} onChange={v=>u('hasLicence',v)}/>
          <Radio name="hasLicence" value="no" label="No" checked={form.hasLicence==='no'} onChange={v=>u('hasLicence',v)}/>
        </div>
      </Field>
      {form.hasLicence === 'yes' && <>
        <div className="field-row">
          <Field label="Licence Type">
            <Select value={form.licenceType} onChange={v=>u('licenceType',v)}>
              <option value="">Select</option><option>Full UK</option><option>Provisional</option><option>EU</option><option>International</option><option>None</option>
            </Select>
          </Field>
          <Field label="Licence Number"><Input type="text" placeholder="SMITH701234AB9CD" value={form.licenceNumber} onChange={v=>u('licenceNumber',fmt.uppercase(v))}/></Field>
          <Field label="Years Held">
            <Select value={form.yearsHeld} onChange={v=>u('yearsHeld',v)}>
              <option value="">Select</option>
              {['Less than 1','1–2','3–5','6–10','10+'].map(y=><option key={y}>{y}</option>)}
            </Select>
          </Field>
        </div>
        <div className="field-row">
          <Field label="Penalty Points">
            <Select value={form.points} onChange={v=>u('points',v)}>
              <option value="">Select</option>
              {['0','1–3','4–6','7–9','9+'].map(p=><option key={p}>{p}</option>)}
            </Select>
          </Field>
        </div>
        {form.points !== '0' && form.points !== '' && <>
          <Field label="Endorsement Codes" hint="Select all that apply">
            <div className="check-grid">
              {endorsementCodes.map(c=><Checkbox key={c} label={c} checked={form.endorsements.includes(c)} onChange={()=>toggleEndorsement(c)}/>)}
            </div>
          </Field>
        </>}
      </>}
      <div className="divider"></div>
      <Field label="Do you have your own transport?">
        <div className="radio-row">
          <Radio name="hasTransport" value="yes" label="Yes" checked={form.hasTransport==='yes'} onChange={v=>u('hasTransport',v)}/>
          <Radio name="hasTransport" value="no" label="No" checked={form.hasTransport==='no'} onChange={v=>u('hasTransport',v)}/>
        </div>
      </Field>
      {form.hasTransport === 'yes' && <>
        <div className="field-row">
          <Field label="Vehicle Type">
            <Select value={form.vehicleType} onChange={v=>u('vehicleType',v)}>
              <option value="">Select</option>
              {['Car','Motorcycle','Van','Other'].map(v=><option key={v}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Currently Taxed?">
            <div className="radio-row"><Radio name="taxed" value="yes" label="Yes" checked={form.taxed==='yes'} onChange={v=>u('taxed',v)}/><Radio name="taxed" value="no" label="No" checked={form.taxed==='no'} onChange={v=>u('taxed',v)}/></div>
          </Field>
          <Field label="Current MOT?">
            <div className="radio-row"><Radio name="moted" value="yes" label="Yes" checked={form.moted==='yes'} onChange={v=>u('moted',v)}/><Radio name="moted" value="no" label="No" checked={form.moted==='no'} onChange={v=>u('moted',v)}/></div>
          </Field>
        </div>
        <div className="field-row">
          <Field label="Insured for business use?">
            <div className="radio-row"><Radio name="insured" value="yes" label="Yes" checked={form.insured==='yes'} onChange={v=>u('insured',v)}/><Radio name="insured" value="no" label="No" checked={form.insured==='no'} onChange={v=>u('insured',v)}/></div>
          </Field>
          <Field label="Willing to travel">
            <Select value={form.travelRadius} onChange={v=>u('travelRadius',v)}>
              <option value="">Select radius</option>
              {[{l:'Up to 10 miles',v:'10'},{l:'Up to 25 miles',v:'25'},{l:'Up to 50 miles',v:'50'},{l:'Up to 100 miles',v:'100'},{l:'Nationwide',v:'999'}].map(r=><option key={r.v} value={r.v}>{r.l}</option>)}
            </Select>
          </Field>
        </div>
      </>}

      <div className="divider"></div>
      <Field label="Is your driving licence registered to your current address?" hint="If you hold a driving licence">
        <div className="radio-row">
          <Radio name="dvlaAddress" value="yes" label="Yes" checked={form.dvlaAddress==='yes'} onChange={v=>u('dvlaAddress',v)}/>
          <Radio name="dvlaAddress" value="no" label="No" checked={form.dvlaAddress==='no'} onChange={v=>u('dvlaAddress',v)}/>
          <Radio name="dvlaAddress" value="na" label="No driving licence" checked={form.dvlaAddress==='na'} onChange={v=>u('dvlaAddress',v)}/>
        </div>
      </Field>
      {form.dvlaAddress === 'no' && (
        <div className="address-warning" style={{marginTop:'0.5rem'}}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12" y2="16"/></svg>
          <span>Your driving licence must show your current address by law — £1,000 DVLA fine if not updated within 3 months of moving.{' '}
            <a href="https://www.gov.uk/change-address-driving-licence" target="_blank" rel="noopener noreferrer" className="inline-link">Update on GOV.UK — free, takes 5 minutes</a>
          </span>
        </div>
      )}
    </StepShell>
  );
}

// ── STEP 5: PREFERRED SECTORS & AVAILABILITY ──
function StepSectors({ data, onChange, onBack, onNext, isComplete }) {
  const [editing, setEditing] = React.useState(!isComplete);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);
  const raw = data.sectors;
  const [form, setForm] = useState({
    sectors: Array.isArray(raw?.sectors) ? raw.sectors : [],
    availability: Array.isArray(raw?.availability) ? raw.availability : [],
    availabilityAll: false,
    shiftType: Array.isArray(raw?.shiftType) ? raw.shiftType : [],
    employmentType: raw?.employmentType || '',
    roleType: raw?.roleType || '',
    yearsInIndustry: raw?.yearsInIndustry || '',
    employmentStatus: raw?.employmentStatus || '',
  });
  const allSectors = ['Shopping Centres / Retail','Distribution / Logistics / Warehousing','Construction Sites','Corporate / Commercial','Nightlife / Licensed Premises','Events / Festivals','Close Protection / Private','Transport Hubs (airports, stations)','Healthcare / Hospital','Education','Government / MOD','Residential / Concierge','Cash & Valuables in Transit','Control Room / CCTV','BID / Town Centre Rangers'];
  const toggleSector = (s) => {
    const list = form.sectors.includes(s) ? form.sectors.filter(x=>x!==s) : [...form.sectors,s];
    setForm({...form,sectors:list});
  };
  const toggleShift = (s) => {
    const list = form.shiftType.includes(s) ? form.shiftType.filter(x=>x!==s) : [...form.shiftType,s];
    setForm({...form,shiftType:list});
  };
  const save = () => { onChange({ sectors: form }); onNext(); };

  if (isComplete && !editing) {
    return (
      <CompletedStep
        title="Sectors & Availability"
        summary={(() => { const d=data.sectors||{}; return [{label:"Sectors",value:(d.sectors||[]).slice(0,3).join(", ")||"None selected"},{label:"Employment Type",value:d.employmentType||""},{label:"Availability",value:Array.isArray(d.availability)?d.availability.join(", "):d.preferred_shift||""}]; })()}
        onEdit={() => setEditing(true)}
        onBack={onBack}
        onNext={onNext}
      />
    );
  }

  return (
    <StepShell step={5} total={11} title="Preferred Sectors & Availability"
      why="The more specific you are, the better the roles we match you with — and the less time you waste on applications that are not right for you."
      onBack={onBack} onNext={save}>
      <Field label="Preferred Sectors" hint="Select all that apply. More sectors = more opportunities.">
        <div className="check-grid-2">
          {allSectors.map(s=><Checkbox key={s} label={s} checked={form.sectors.includes(s)} onChange={()=>toggleSector(s)}/>)}
          <Checkbox label="Any / All Sectors" checked={form.sectors.length===allSectors.length} onChange={()=>setForm({...form,sectors:form.sectors.length===allSectors.length?[]:allSectors})}/>
        </div>
      </Field>
      <div className="divider"></div>
      <div className="field-row">
        <Field label="Continuous years in the security industry *" hint="Count from when you first started working continuously in security or a related field">
          <Select value={form.yearsInIndustry} onChange={v=>setForm({...form,yearsInIndustry:v})}>
            <option value="">Select</option>
            <option>Less than 1 year</option>
            <option>1 year</option>
            <option>2 years</option>
            <option>3 years</option>
            <option>4 years</option>
            <option>5 years</option>
            <option>6 years</option>
            <option>7 years</option>
            <option>8 years</option>
            <option>9 years</option>
            <option>10 years</option>
            <option>11–15 years</option>
            <option>16–20 years</option>
            <option>20+ years</option>
          </Select>
        </Field>
        <Field label="Current employment status">
          <Select value={form.employmentStatus} onChange={v=>setForm({...form,employmentStatus:v})}>
            <option value="">Select</option>
            <option>Employed — security industry</option>
            <option>Employed — other sector</option>
            <option>Self-employed / contracting</option>
            <option>Unemployed — seeking work</option>
            <option>Between contracts</option>
          </Select>
        </Field>
      </div>

      <Field label="What type of role are you looking for?">
        <Select value={form.roleType} onChange={v=>setForm({...form,roleType:v})}>
          <option value="">Select role type</option>
          <option>Operational — Door Supervisor / Manned Guarding</option>
          <option>Operational — CCTV / Control Room</option>
          <option>Operational — Close Protection</option>
          <option>Operational — Mobile Patrol / Key Holding</option>
          <option>Operational — Retail Security</option>
          <option>Operational — Events Security</option>
          <option>Supervisory — Team Leader / Supervisor</option>
          <option>Management — Security Manager</option>
          <option>Management — Operations Manager</option>
          <option>Management — Contract Manager</option>
          <option>Training — SIA Trainer / Assessor</option>
          <option>Consultancy / Risk Management</option>
          <option>Any / Open to opportunities</option>
        </Select>
      </Field>

      <Field label="Employment Type">
        <div className="radio-row">
          {['Full Time','Part Time','Either'].map(t=><Radio key={t} name="employmentType" value={t} label={t} checked={form.employmentType===t} onChange={v=>setForm({...form,employmentType:v})}/>)}
        </div>
      </Field>
      <Field label="Prepared to work" hint="Select all that apply">
        <div className="check-grid">
          {['Days','Nights','Weekends','Bank Holidays'].map(t=>(
            <Checkbox key={t} label={t}
              checked={(form.availability||[]).includes(t)}
              onChange={()=>{
                const list = (form.availability||[]).includes(t)
                  ? (form.availability||[]).filter(x=>x!==t)
                  : [...(form.availability||[]),t];
                const isAll = ['Days','Nights','Weekends','Bank Holidays'].every(x=>list.includes(x));
                setForm({...form, availability: list, availabilityAll: isAll});
              }}
            />
          ))}
          <Checkbox label="All of the above"
            checked={form.availabilityAll||false}
            onChange={()=>{
              const all = ['Days','Nights','Weekends','Bank Holidays'];
              const willCheck = !form.availabilityAll;
              setForm({...form, availability: willCheck ? all : [], availabilityAll: willCheck});
            }}
          />
        </div>
      </Field>
      <Field label="Preferred Shift Length" hint="Select all that apply">
        <div className="radio-row">
          {['8 hour','10 hour','12 hour','Any'].map(s=><Checkbox key={s} label={s} checked={form.shiftType.includes(s)} onChange={()=>toggleShift(s)}/>)}
        </div>
      </Field>
    </StepShell>
  );
}

// ── STEP 6: QUALIFICATIONS & FIRST AID ──
function StepQualifications({ data, onChange, onBack, onNext, isComplete }) {
  const [editing, setEditing] = React.useState(!isComplete);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);
  const raw = data.qualifications || {};
  const [form, setForm] = useState({
    hasFirstAid: raw.hasFirstAid || (raw.has_efaw || raw.has_faw ? 'yes' : raw.frec_level && raw.frec_level !== 'None' ? 'yes' : ''),
    certType: raw.certType || raw.frec_level || '',
    issuingBody: raw.issuingBody || '',
    certNumber: raw.certNumber || '',
    dateAchieved: raw.dateAchieved || '',
    expiry: raw.expiry || raw.first_aid_expiry || '',
    hasUniform: raw.hasUniform || '',
    hasPPE: raw.hasPPE || '',
    languages: raw.languages || [],
    isSIATrainer: raw.isSIATrainer || (raw.is_sia_trainer ? 'yes' : ''),
    trainerDetails: raw.trainerDetails || '',
    hasClearance: raw.hasClearance || (raw.security_clearance && raw.security_clearance !== 'None' ? 'yes' : ''),
    clearanceLevel: raw.clearanceLevel || raw.security_clearance || '',
    clearanceActive: raw.clearanceActive || '',
  });
  const u = (f,v) => setForm({...form,[f]:v});
  const allLangs = ['Welsh','French','Spanish','Portuguese','Polish','Romanian','Arabic','Urdu','Hindi','Punjabi','Somali','Other'];
  const toggleLang = (l) => {
    const list = form.languages.includes(l) ? form.languages.filter(x=>x!==l) : [...form.languages,l];
    setForm({...form,languages:list});
  };
  const save = () => { onChange({ qualifications: form }); onNext(); };

  if (isComplete && !editing) {
    return (
      <CompletedStep
        title="Qualifications"
        summary={(() => { const d=data.qualifications||{}; return [{label:"First Aid",value:d.has_efaw||d.has_faw||d.hasFirstAid=="yes"?"Yes":"No"},{label:"SIA Trainer",value:d.is_sia_trainer||d.isSIATrainer=="yes"?"Yes":"No"},{label:"Security Clearance",value:d.security_clearance||d.clearanceLevel||"None"}]; })()}
        onEdit={() => setEditing(true)}
        onBack={onBack}
        onNext={onNext}
      />
    );
  }

  return (
    <StepShell step={6} total={11} title="Qualifications & Capabilities"
      why="Additional qualifications like First Aid can make you the standout candidate — especially for roles where a medical response capability is valued."
      onBack={onBack} onNext={save}>
      <Field label="Do you hold a First Aid certificate?">
        <div className="radio-row">
          <Radio name="hasFirstAid" value="yes" label="Yes" checked={form.hasFirstAid==='yes'} onChange={v=>u('hasFirstAid',v)}/>
          <Radio name="hasFirstAid" value="no" label="No" checked={form.hasFirstAid==='no'} onChange={v=>u('hasFirstAid',v)}/>
        </div>
      </Field>
      {form.hasFirstAid === 'yes' && <>
        <div className="field-row">
          <Field label="Certificate Type">
            <Select value={form.certType} onChange={v=>u('certType',v)}>
              <option value="">Select</option>
              {['FREC Level 3','FREC Level 4','Emergency First Aid at Work (EFAW)','First Aid at Work (FAW)','BTEC First Aid','Other'].map(t=><option key={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Issuing Body"><Input type="text" placeholder="e.g. Qualsafe, Highfield" value={form.issuingBody} onChange={v=>u('issuingBody',fmt.titleCase(v))}/></Field>
        </div>
        <div className="field-row">
          <Field label="Certificate Number"><Input type="text" value={form.certNumber} onChange={v=>u('certNumber',fmt.uppercase(v))}/></Field>
          <Field label="Date Achieved"><div className="field-row" style={{gap:"0.5rem",marginBottom:0}}><Select value={form.dateAchievedMonth||""} onChange={v=>u("dateAchievedMonth",v)}><option value="">Month</option>{["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].map((m,mi)=><option key={mi} value={String(mi+1).padStart(2,"0")}>{m}</option>)}</Select><Input type="number" placeholder="Year" min="2000" max={new Date().getFullYear()} value={form.dateAchievedYear||""} onChange={v=>u("dateAchievedYear",v)} style={{width:"90px"}}/></div></Field>
          <Field label="Expiry Date"><div className="field-row" style={{gap:"0.5rem",marginBottom:0}}><Select value={form.expiryMonth||""} onChange={v=>u("expiryMonth",v)}><option value="">Month</option>{["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].map((m,mi)=><option key={mi} value={String(mi+1).padStart(2,"0")}>{m}</option>)}</Select><Input type="number" placeholder="Year" min={new Date().getFullYear()} max={new Date().getFullYear()+10} value={form.expiryYear||""} onChange={v=>u("expiryYear",v)} style={{width:"90px"}}/></div></Field>
        </div>
      </>}
      <div className="divider"></div>
      <div className="field-row">
        <Field label="Own uniform?">
          <div className="radio-row"><Radio name="hasUniform" value="yes" label="Yes" checked={form.hasUniform==='yes'} onChange={v=>u('hasUniform',v)}/><Radio name="hasUniform" value="no" label="No" checked={form.hasUniform==='no'} onChange={v=>u('hasUniform',v)}/></div>
        </Field>
        <Field label="Own PPE? (boots, torch, gloves)">
          <div className="radio-row"><Radio name="hasPPE" value="yes" label="Yes" checked={form.hasPPE==='yes'} onChange={v=>u('hasPPE',v)}/><Radio name="hasPPE" value="no" label="No" checked={form.hasPPE==='no'} onChange={v=>u('hasPPE',v)}/></div>
        </Field>
      </div>
      <div className="divider"></div>
      <Field label="Languages spoken (besides English)" hint="Select all that apply">
        <div className="check-grid">
          {allLangs.map(l=><Checkbox key={l} label={l} checked={form.languages.includes(l)} onChange={()=>toggleLang(l)}/>)}
        </div>
      </Field>
      <div className="divider"></div>
      <Field label="Are you a qualified SIA trainer or assessor?">
        <div className="radio-row"><Radio name="isSIATrainer" value="yes" label="Yes" checked={form.isSIATrainer==='yes'} onChange={v=>u('isSIATrainer',v)}/><Radio name="isSIATrainer" value="no" label="No" checked={form.isSIATrainer==='no'} onChange={v=>u('isSIATrainer',v)}/></div>
      </Field>
      {form.isSIATrainer==='yes' && <Field label="Trainer qualification details"><Input type="text" placeholder="Qualification, awarding body and year" value={form.trainerDetails} onChange={v=>u('trainerDetails',v)}/></Field>}
      <div className="divider"></div>
      <Field label="Do you hold or have you previously held SC or DV security clearance?">
        <div className="radio-row"><Radio name="hasClearance" value="yes" label="Yes" checked={form.hasClearance==='yes'} onChange={v=>u('hasClearance',v)}/><Radio name="hasClearance" value="no" label="No" checked={form.hasClearance==='no'} onChange={v=>u('hasClearance',v)}/></div>
      </Field>
      {form.hasClearance==='yes' && <div className="field-row">
        <Field label="Clearance Level">
          <Select value={form.clearanceLevel} onChange={v=>u('clearanceLevel',v)}>
            <option value="">Select</option><option>SC</option><option>DV</option><option>CTC</option><option>BPSS</option>
          </Select>
        </Field>
        <Field label="Still Active?">
          <div className="radio-row"><Radio name="clearanceActive" value="yes" label="Yes" checked={form.clearanceActive==='yes'} onChange={v=>u('clearanceActive',v)}/><Radio name="clearanceActive" value="no" label="No — lapsed" checked={form.clearanceActive==='no'} onChange={v=>u('clearanceActive',v)}/></div>
        </Field>
      </div>}
    </StepShell>
  );
}

// ── STEP 7: BACKGROUND ──
function StepBackground({ data, onChange, onBack, onNext, isComplete }) {
  const [editing, setEditing] = React.useState(!isComplete);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);
  const raw = data.background || {};
  const [form, setForm] = useState({
    hasForces: raw.hasForces || (raw.served_in_forces ? 'yes' : raw.served_in_forces === false ? 'no' : ''),
    forcesBranch: raw.forcesBranch || raw.forces_branch || '',
    forcesYears: raw.forcesYears || raw.forces_years || '',
    hasPolice: raw.hasPolice || (raw.served_in_police ? 'yes' : raw.served_in_police === false ? 'no' : ''),
    policeYears: raw.policeYears || raw.police_years || '',
  });
  const u = (f,v) => setForm({...form,[f]:v});
  const save = () => { onChange({ background: form }); onNext(); };

  if (isComplete && !editing) {
    return (
      <CompletedStep
        title="Professional Background"
        summary={(() => {
          const d = data.background || {};
          const mil = d.served_in_forces || d.hasForces === 'yes';
          const pol = d.served_in_police || d.hasPolice === 'yes';
          return [
            { label: 'Military', value: mil ? (d.forces_branch || d.forcesBranch || 'Yes') : 'No' },
            { label: 'Police', value: pol ? 'Yes' : 'No' },
          ];
        })()}
        onEdit={() => setEditing(true)}
        onBack={onBack}
        onNext={onNext}
      />
    );
  }

  return (
    <StepShell step={7} total={11} title="Professional Background"
      why="Armed forces and police backgrounds are highly valued by security employers and help you stand out. This section is optional."
      onBack={onBack} onNext={save}>
      <Field label="Have you served in the UK armed forces?">
        <div className="radio-row"><Radio name="hasForces" value="yes" label="Yes" checked={form.hasForces==='yes'} onChange={v=>u('hasForces',v)}/><Radio name="hasForces" value="no" label="No" checked={form.hasForces==='no'} onChange={v=>u('hasForces',v)}/></div>
      </Field>
      {form.hasForces==='yes' && <div className="field-row">
        <Field label="Branch">
          <Select value={form.forcesBranch} onChange={v=>u('forcesBranch',v)}>
            <option value="">Select</option>
            {['British Army','Royal Navy','Royal Air Force','Royal Marines','Other'].map(b=><option key={b}>{b}</option>)}
          </Select>
        </Field>
        <Field label="Years Served"><Input type="text" placeholder="e.g. 8" value={form.forcesYears} onChange={v=>u('forcesYears',v)}/></Field>
      </div>}
      <div className="divider"></div>
      <Field label="Have you served as a UK police officer?">
        <div className="radio-row"><Radio name="hasPolice" value="yes" label="Yes" checked={form.hasPolice==='yes'} onChange={v=>u('hasPolice',v)}/><Radio name="hasPolice" value="no" label="No" checked={form.hasPolice==='no'} onChange={v=>u('hasPolice',v)}/></div>
      </Field>
      {form.hasPolice==='yes' && <div className="field-row">
        <Field label="Years Served"><Input type="text" placeholder="e.g. 5" value={form.policeYears} onChange={v=>u('policeYears',v)}/></Field>
      </div>}
    </StepShell>
  );
}

// ── STEP 8: INTERVIEW QUESTIONS ──
function StepInterview({ data, onChange, onBack, onNext, isComplete }) {
  const [editing, setEditing] = React.useState(!isComplete);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);
  const raw = data.interview || {};
  const [form, setForm] = useState({
    whyHire: raw.whyHire || '',
    proudOf: raw.proudOf || '',
    availability: raw.availability || '',
    salary: raw.salary || '',
  });
  const u = (f,v) => setForm(prev=>({...prev,[f]:v}));
  const save = () => { onChange({ interview: form }); onNext(); };

  if (isComplete && !editing) {
    return (
      <CompletedStep title="Interview Questions"
        summary={[
          { label:'Why hire you', value: form.whyHire ? form.whyHire.substring(0,60)+'...' : '' },
          { label:'Salary expectation', value: form.salary },
          { label:'Availability', value: form.availability },
        ]}
        onEdit={()=>setEditing(true)} onBack={onBack} onNext={onNext}/>
    );
  }

  return (
    <StepShell step={8} total={12} title="About You"
      why="These answers are shown to employers when you apply for a role. A strong, honest answer here sets you apart from candidates who leave these blank."
      onBack={onBack} onNext={save}>

      <div style={{background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:'8px',padding:'0.875rem 1rem',marginBottom:'1.5rem',fontSize:'0.82rem',color:'#1e40af'}}>
        These questions will be shown to employers when you apply. Take your time — your answers help employers understand who you are before they even meet you.
      </div>

      <Field label="Why should an employer hire you?" hint="2–3 sentences. Be specific — mention your licence, experience, and reliability.">
        <textarea className="f-textarea" rows={3} placeholder="e.g. I am a licenced Close Protection officer with 6 years experience across corporate and residential sectors. I have a clean record, valid SIA licence and never missed a shift in my career." value={form.whyHire} onChange={e=>u('whyHire',e.target.value)}/>
      </Field>

      <Field label="What are you most proud of in your security career?" hint="A specific situation, achievement or moment that shows your character.">
        <textarea className="f-textarea" rows={3} placeholder="e.g. Successfully managing a hostile situation at a licensed premises without escalation or police involvement." value={form.proudOf} onChange={e=>u('proudOf',e.target.value)}/>
      </Field>

      <div className="divider"></div>
      <div className="field-row">
        <Field label="When can you start?">
          <Select value={form.availability} onChange={v=>u('availability',v)}>
            <option value="">Select</option>
            <option>Immediately</option>
            <option>Within 1 week</option>
            <option>Within 2 weeks</option>
            <option>Within 1 month</option>
            <option>I am currently employed</option>
          </Select>
        </Field>
        <Field label="Salary / Rate expectation">
          <Select value={form.salary} onChange={v=>u('salary',v)}>
            <option value="">Select</option>
            <option>£11–£12/hr</option>
            <option>£12–£13/hr</option>
            <option>£13–£15/hr</option>
            <option>£15–£18/hr</option>
            <option>£18–£22/hr</option>
            <option>£22+/hr</option>
            <option>£25,000–£30,000/yr</option>
            <option>£30,000–£35,000/yr</option>
            <option>£35,000–£45,000/yr</option>
            <option>£45,000+/yr</option>
            <option>Negotiable</option>
          </Select>
        </Field>
      </div>
    </StepShell>
  );
}

// ── STEP 9: EMPLOYMENT HISTORY ──
function StepEmployment({ data, onChange, onBack, onNext, isComplete }) {
  const [editing, setEditing] = React.useState(!isComplete);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);
  const emptyJob = () => ({
    employer:'', role:'', sector:'', duties:'',
    address1:'', address2:'', town:'', county:'', postcode:'', website:'', companyPhone:'', companyEmail:'',
    contactName:'', contactTitle:'', contactEmail:'', contactPhone:'',
    fromMonth:'', fromYear:'', toMonth:'', toYear:'', current:false, reason:''
  });

  // Normalize API data (DB uses employer_name, job_title, start_date etc)
  const normalizeJob = (j) => ({
    employer: j.employer || j.employer_name || '',
    role: j.role || j.job_title || '',
    sector: j.sector || '',
    duties: j.duties || '',
    address1: j.address1 || j.employer_address || '',
    address2: j.address2 || '',
    town: j.town || '',
    county: j.county || '',
    postcode: j.postcode || j.employer_postcode || '',
    website: j.website || '',
    companyPhone: j.companyPhone || '',
    companyEmail: j.companyEmail || '',
    contactName: j.contactName || j.reference_name || '',
    contactTitle: j.contactTitle || j.reference_job_title || '',
    contactEmail: j.contactEmail || j.reference_email || '',
    contactPhone: j.contactPhone || j.reference_phone || '',
    fromMonth: j.fromMonth || (j.start_date ? j.start_date.split('-')[1] : '') || '',
    fromYear: j.fromYear || (j.start_date ? j.start_date.split('-')[0] : '') || '',
    toMonth: j.toMonth || (j.end_date ? j.end_date.split('-')[1] : '') || '',
    toYear: j.toYear || (j.end_date ? j.end_date.split('-')[0] : '') || '',
    current: j.current || j.is_current || false,
    reason: j.reason || j.reason_for_leaving || '',
  });

  const [jobs, setJobs] = useState(
    data.employment?.length ? data.employment.map(normalizeJob) : [emptyJob()]
  );
  const [saved, setSaved] = useState(new Set());

  const addJob = () => setJobs([...jobs, emptyJob()]);
  const update = (i,f,v) => setJobs(jobs.map((j,idx)=>idx===i?{...j,[f]:v}:j));
  const remove = (i) => { setJobs(jobs.filter((_,idx)=>idx!==i)); setSaved(s=>{const n=new Set(s);n.delete(i);return n;}); };

  const saveJob = (i) => setSaved(s => new Set([...s, i]));

  const sectors = ['Door Supervisor / Manned Guarding','CCTV / Control Room','Close Protection','Retail Security','Shopping Centre','Events / Festivals','Corporate / Commercial','Distribution / Logistics / Warehousing','Construction','Healthcare / Hospital','Education','Government / MOD','Residential / Concierge','Transport Hub','Cash in Transit','Key Holding / Mobile Patrol','Nightlife / Licensed Premises','Self Employed','Unemployed / Career Break','Other'];
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  const isIncomplete = (j) => !j.employer?.trim() || !j.role?.trim() || !j.sector || !j.address1?.trim() || !j.town?.trim() || !j.postcode?.trim() || !j.contactName?.trim() || !j.contactEmail?.trim() || !j.contactPhone?.trim() || !j.fromMonth || !j.fromYear || (!j.current && (!j.toMonth || !j.toYear));
  const anyIncomplete = jobs.some(isIncomplete);

  // Gap calculator — how many months covered vs 60 needed
  const getCoverage = () => {
    const now = new Date();
    const fiveYearsAgo = new Date(now.getFullYear()-5, now.getMonth(), 1);
    let totalDays = 0;
    jobs.forEach(j => {
      const from = j.fromYear && j.fromMonth ? new Date(j.fromYear+'-'+j.fromMonth+'-01') : null;
      const to = j.current ? now : (j.toYear && j.toMonth ? new Date(j.toYear+'-'+j.toMonth+'-01') : null);
      if (!from || !to) return;
      const start = from < fiveYearsAgo ? fiveYearsAgo : from;
      const end = to > now ? now : to;
      if (end > start) totalDays += (end - start) / (1000*60*60*24);
    });
    const coveredMonths = Math.min(60, Math.round(totalDays / 30.5));
    const remainingMonths = Math.max(0, 60 - coveredMonths);
    return { coveredMonths, remainingMonths };
  };

  const { coveredMonths, remainingMonths } = getCoverage();

  const save = () => {
    if (anyIncomplete) return;
    const mapped = jobs.map(j => ({...j, from: j.fromYear&&j.fromMonth ? j.fromYear+'-'+j.fromMonth : '', to: j.toYear&&j.toMonth ? j.toYear+'-'+j.toMonth : ''}));
    onChange({ employment: mapped }); onNext();
  };

  if (isComplete && !editing) {
    return (
      <CompletedStep
        title="Work History"
        summary={[
          { label:'Positions recorded', value: jobs.length + ' position' + (jobs.length!==1?'s':'') },
          { label:'Coverage', value: coveredMonths + ' of 60 months' },
          { label:'Status', value: remainingMonths === 0 ? '5-year history complete' : remainingMonths + ' months still needed' },
        ]}
        onEdit={() => setEditing(true)}
        onBack={onBack}
        onNext={onNext}
      />
    );
  }

  return (
    <StepShell step={8} total={11} title="Work History"
      why={<span>
        <strong style={{display:'block',marginBottom:'0.35rem'}}>Why your work history matters</strong>
        Many security companies check your last five years before you start work. The check is called BS 7858 vetting. The company does it, not UK Security Jobs.
        <span style={{display:'block',marginTop:'0.5rem'}}>If your dates and contacts are ready here, a company can start its checks sooner. Companies on this site can also choose to see only officers with a full profile, so finishing this page can put you in front of more of them.</span>
        <span style={{display:'block',marginTop:'0.5rem'}}>Take your time, and be honest about any gaps.</span>
      </span>}
      onBack={onBack} onNext={save} nextLabel={anyIncomplete ? 'Complete all required fields' : 'Save & Continue'}>

      {/* Gap calculator */}
      <div style={{background: remainingMonths === 0 ? '#dcfce7' : '#fef9c3', border: `1px solid ${remainingMonths === 0 ? '#bbf7d0' : '#fde047'}`, borderRadius:'10px', padding:'1rem 1.25rem', marginBottom:'1.5rem'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:'0.5rem'}}>
          <div>
            <div style={{fontWeight:700,fontSize:'0.9rem',color: remainingMonths === 0 ? '#15803d' : '#854d0e'}}>
              {remainingMonths === 0 ? '5-year work history complete' : `${remainingMonths} month${remainingMonths!==1?'s':''} still to account for`}
            </div>
            <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.2rem'}}>
              {coveredMonths} of 60 months covered — BS7858 requires a full 5 years with no unexplained gaps
            </div>
          </div>
          <div style={{display:'flex',gap:'0.5rem',alignItems:'center'}}>
            <div style={{height:'8px',width:'160px',background:'#e2e8f0',borderRadius:'999px',overflow:'hidden'}}>
              <div style={{height:'100%',width:`${(coveredMonths/60)*100}%`,background: remainingMonths === 0 ? '#10b981' : '#f59e0b',borderRadius:'999px',transition:'width 0.4s'}}/>
            </div>
            <span style={{fontSize:'0.78rem',fontWeight:700,color:'#64748b'}}>{Math.round((coveredMonths/60)*100)}%</span>
          </div>
        </div>
      </div>

      <div className="history-note" style={{marginBottom:'1.25rem'}}>
        Start with your <strong>current or most recent employer</strong> and work backwards. Include every position — self-employment, agency work, unemployment and career breaks all count.
      </div>

      {jobs.map((job, i) => (
        <div key={i} className="history-block" style={{border: saved.has(i) && !isIncomplete(job) ? '2px solid #10b981' : isIncomplete(job) ? '2px solid #e2e8f0' : '2px solid #e2e8f0'}}>
          <div className="history-block-header">
            <div>
              <span style={{fontWeight:700}}>Position {i+1}{job.employer ? ' — '+job.employer : ''}</span>
              {saved.has(i) && !isIncomplete(job) && <span style={{marginLeft:'0.5rem',fontSize:'0.75rem',color:'#10b981',fontWeight:700}}>Saved</span>}
            </div>
            {i>0 && <button className="btn-remove" onClick={()=>remove(i)}>Remove</button>}
          </div>

          <div style={{background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:'8px',padding:'0.75rem 1rem',marginBottom:'1rem',fontSize:'0.82rem',color:'#166534'}}>
            <strong>Tip:</strong> Fill in your outline of duties accurately and in detail — this information will be used to build your CV automatically when you apply for roles. The more detail you provide, the stronger your application.
          </div>

          <div className="field-row">
            <Field label="Employer / Organisation Name *"><Input type="text" placeholder="Company name" value={job.employer} onChange={v=>update(i,'employer',fmt.titleCase(v))}/></Field>
            <Field label="Your Job Title *"><Input type="text" placeholder="e.g. Door Supervisor" value={job.role} onChange={v=>update(i,'role',fmt.titleCase(v))}/></Field>
          </div>
          <Field label="Sector *">
            <Select value={job.sector||''} onChange={v=>update(i,'sector',v)}>
              <option value="">Select sector</option>
              {sectors.map(s=><option key={s}>{s}</option>)}
            </Select>
          </Field>
          <Field label="Outline of duties *" hint="Be specific — this builds your CV. Include responsibilities, equipment used, team size, site type.">
            <textarea className="f-textarea" rows={3} placeholder="e.g. Manned guarding of 3 distribution warehouses across shift patterns. Responsibilities included access control, CCTV monitoring (16 camera system), lone working protocols, daily incident logging and emergency response. Worked within a 4-person team." value={job.duties||''} onChange={e=>update(i,'duties',e.target.value)}/>

          </Field>

          <div className="divider" style={{margin:'1rem 0 0.75rem'}}></div>
          <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.75rem'}}>Employer Address *</div>
          <Field label="Address Line 1 *"><Input type="text" placeholder="Building/street" value={job.address1||''} onChange={v=>update(i,'address1',fmt.sentenceCase(v))}/></Field>
          <Field label="Address Line 2"><Input type="text" placeholder="Optional" value={job.address2||''} onChange={v=>update(i,'address2',fmt.sentenceCase(v))}/></Field>
          <div className="field-row">
            <Field label="Town / City *"><Input type="text" value={job.town||''} onChange={v=>update(i,'town',fmt.titleCase(v))}/></Field>
            <Field label="County"><Input type="text" value={job.county||''} onChange={v=>update(i,'county',fmt.titleCase(v))}/></Field>
            <Field label="Postcode *"><Input type="text" value={job.postcode||''} onChange={v=>update(i,'postcode',fmt.postcode(v))}/></Field>
          </div>
          <div className="field-row">
            <Field label="Company Website"><Input type="text" placeholder="www.company.com" value={job.website||''} onChange={v=>update(i,'website',v)}/></Field>
            <Field label="Main Company Phone"><Input type="tel" placeholder="01234 567890" value={job.companyPhone||''} onChange={v=>update(i,'companyPhone',fmt.phone(v))}/></Field>
          </div>
          <Field label="Generic HR Email" hint="e.g. hr@company.com or info@company.com"><Input type="email" placeholder="hr@company.com" value={job.companyEmail||''} onChange={v=>update(i,'companyEmail',fmt.lowercase(v))}/></Field>

          <div className="divider" style={{margin:'1rem 0 0.75rem'}}></div>
          <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.25rem'}}>Reference Contact *</div>
          <div style={{fontSize:'0.78rem',color:'#64748b',marginBottom:'0.75rem'}}>The HR manager, Operations manager or direct line manager who can verify your employment. Their details are shared with employers you apply to, who may contact them as part of BS7858 vetting. Please make sure they are happy for you to give their details.</div>
          <div className="field-row">
            <Field label="Contact Name *"><Input type="text" placeholder="Full name" value={job.contactName||''} onChange={v=>update(i,'contactName',fmt.titleCase(v))}/></Field>
            <Field label="Job Title"><Input type="text" placeholder="e.g. HR Manager" value={job.contactTitle||''} onChange={v=>update(i,'contactTitle',fmt.titleCase(v))}/></Field>
          </div>
          <div className="field-row">
            <Field label="Direct Phone Number *" hint="Mobile or direct line — not a switchboard"><Input type="tel" placeholder="01234 567890" value={job.contactPhone||''} onChange={v=>update(i,'contactPhone',fmt.phone(v))}/></Field>
            <Field label="Reference Email *"><Input type="email" placeholder="e.g. anna@company.com" value={job.contactEmail||''} onChange={v=>update(i,'contactEmail',fmt.lowercase(v))}/></Field>
          </div>

          <div className="divider" style={{margin:'1rem 0 0.75rem'}}></div>
          <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.75rem'}}>Dates of Employment *</div>
          <div className="field-row">
            <Field label="Start Date *">
              <div className="field-row" style={{gap:'0.5rem',marginBottom:0}}>
                <Select value={job.fromMonth||''} onChange={v=>update(i,'fromMonth',v)}>
                  <option value="">Month</option>
                  {months.map((m,mi)=><option key={mi} value={String(mi+1).padStart(2,'0')}>{m}</option>)}
                </Select>
                <Input type="number" placeholder="Year" min="2000" max={new Date().getFullYear()} value={job.fromYear||''} onChange={v=>update(i,'fromYear',v)} style={{width:'90px'}}/>
              </div>
            </Field>
            {!job.current && <Field label="End Date *">
              <div className="field-row" style={{gap:'0.5rem',marginBottom:0}}>
                <Select value={job.toMonth||''} onChange={v=>update(i,'toMonth',v)}>
                  <option value="">Month</option>
                  {months.map((m,mi)=><option key={mi} value={String(mi+1).padStart(2,'0')}>{m}</option>)}
                </Select>
                <Input type="number" placeholder="Year" min="2000" max={new Date().getFullYear()} value={job.toYear||''} onChange={v=>update(i,'toYear',v)} style={{width:'90px'}}/>
              </div>
            </Field>}
            <Field label=" "><div style={{paddingTop:'1.8rem'}}>
              <Checkbox label="Current employer" checked={job.current} onChange={()=>update(i,'current',!job.current)}/>
            </div></Field>
          </div>
          {!job.current && <Field label="Reason for leaving">
            <Input type="text" placeholder="e.g. Contract ended, career progression, redundancy" value={job.reason||''} onChange={v=>update(i,'reason',v)}/>
          </Field>}

          {/* Per-entry coverage */}
          {job.fromMonth && job.fromYear && (() => {
            const from = new Date(job.fromYear+'-'+job.fromMonth+'-01');
            const to = job.current ? new Date() : (job.toMonth && job.toYear ? new Date(job.toYear+'-'+job.toMonth+'-01') : null);
            if (!to || to <= from) return null;
            const totalMonths = Math.round((to - from) / (1000*60*60*24*30.5));
            const y = Math.floor(totalMonths/12), m = totalMonths%12;
            const label = y > 0 ? y+' year'+(y>1?'s':'')+(m>0?' '+m+' month'+(m>1?'s':''):'') : totalMonths+' month'+(totalMonths!==1?'s':'');
            return (
              <div style={{marginTop:'0.75rem',background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:'8px',padding:'0.6rem 0.875rem',fontSize:'0.78rem',color:'#15803d',fontWeight:500}}>
                This position covers <strong>{label}</strong> of your 5-year requirement
              </div>
            );
          })()}

          {/* Save this position button */}
          <div style={{marginTop:'1.25rem',paddingTop:'1rem',borderTop:'1px solid #f1f5f9',display:'flex',alignItems:'center',gap:'1rem'}}>
            {!isIncomplete(job) ? (
              <button type="button" onClick={()=>saveJob(i)} style={{background:'#10b981',color:'#fff',border:'none',borderRadius:'8px',padding:'0.65rem 1.5rem',fontSize:'0.88rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                {saved.has(i) ? 'Position saved' : 'Save this position'}
              </button>
            ) : (
              <div style={{fontSize:'0.78rem',color:'#dc2626',fontWeight:600}}>Complete all required fields * to save this position</div>
            )}
          </div>
        </div>
      ))}

      <button className="btn-add" onClick={addJob}>+ Add Another Position</button>
    </StepShell>
  );
}

// ── STEP 9: ADDRESS HISTORY ──
function StepAddress({ data, onChange, onBack, onNext, isComplete }) {
  const [editing, setEditing] = React.useState(!isComplete);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);

  const PROOF_TYPES = [
    'Bank or building society statement',
    'Utility bill (gas, electric, water)',
    'Council tax bill',
    'Tenancy agreement or lease',
    'Mortgage statement',
    'Electoral roll registration',
    'HMRC or DWP letter',
    'NHS or GP letter',
    'Mobile phone bill',
    'Insurance documents',
  ];

  const emptyAddr = () => ({ line1:'', line2:'', town:'', county:'', postcode:'', country:'United Kingdom', fromMonth:'', fromYear:'', toMonth:'', toYear:'', current:false, occupancy_type:'', proof_types:[], electoral_roll:true });

  const normaliseAddr = (a) => ({
    line1: a.line1 || a.address_line1 || '',
    line2: a.line2 || a.address_line2 || '',
    town: a.town || a.city || '',
    county: a.county || '',
    postcode: a.postcode || '',
    country: a.country || 'United Kingdom',
    fromMonth: a.fromMonth || (a.moved_in_date ? a.moved_in_date.split('-')[1] : '') || '',
    fromYear: a.fromYear || (a.moved_in_date ? a.moved_in_date.split('-')[0] : '') || '',
    toMonth: a.toMonth || (a.moved_out_date ? a.moved_out_date.split('-')[1] : '') || '',
    toYear: a.toYear || (a.moved_out_date ? a.moved_out_date.split('-')[0] : '') || '',
    current: a.current || a.is_current || false,
    occupancy_type: a.occupancy_type || '',
    proof_types: a.proof_types || [],
    electoral_roll: a.electoral_roll !== undefined ? a.electoral_roll : true,
  });

  const [addresses, setAddresses] = useState(
    data.addresses?.length ? data.addresses.map(normaliseAddr) : [emptyAddr()]
  );
  const add = () => setAddresses([...addresses, emptyAddr()]);
  const update = (i,f,v) => setAddresses(addresses.map((a,idx)=>idx===i?{...a,[f]:v}:a));
  const remove = (i) => setAddresses(addresses.filter((_,idx)=>idx!==i));
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  const getCoveredMonths = () => {
    const now = new Date();
    const fiveYearsAgo = new Date(now.getFullYear()-5, now.getMonth(), 1);
    let total = 0;
    addresses.forEach(a => {
      const from = a.fromYear && a.fromMonth ? new Date(a.fromYear+'-'+a.fromMonth+'-01') : null;
      const to = (a.current || a.is_current) ? now : (a.toYear && a.toMonth ? new Date(a.toYear+'-'+a.toMonth+'-01') : null);
      if (!from || !to || to <= from) return;
      const start = from < fiveYearsAgo ? fiveYearsAgo : from;
      const end = to > now ? now : to;
      if (end > start) total += (end - start) / (1000*60*60*24*30.5);
    });
    return Math.min(60, Math.round(total));
  };


  const coveredMonths = getCoveredMonths();
  const remainingMonths = Math.max(0, 60 - coveredMonths);
  const isFiveYearsCovered = remainingMonths === 0;

  const save = () => {
    if (!isFiveYearsCovered) return;
    const mapped = addresses.map(a => ({
      ...a,
      from: a.fromYear && a.fromMonth ? `${a.fromYear}-${a.fromMonth}` : a.from || '',
      to: a.toYear && a.toMonth ? `${a.toYear}-${a.toMonth}` : a.to || '',
    }));
    onChange({ addresses: mapped });
    onNext();
  };

  if (isComplete && !editing) {
    return (
      <CompletedStep
        title="Address History"
        summary={[
          { label:'Addresses recorded', value: (data.addresses?.length||0)+' address(es)' },
          { label:'Coverage', value: coveredMonths+' of 60 months' },
          { label:'Status', value: isFiveYearsCovered ? '5-year history complete' : remainingMonths+' months still needed' },
        ]}
        onEdit={() => setEditing(true)}
        onBack={onBack}
        onNext={isFiveYearsCovered ? onNext : () => { setEditing(true); }}
      />
    );
  }

  return (
    <StepShell step={9} total={11} title="Address History"
      why="A complete 5-year address history with no gaps is a core BS7858 requirement. You cannot proceed until all 5 years are accounted for."
      onBack={onBack} onNext={save}
      nextLabel={!isFiveYearsCovered ? `Add addresses to cover last ${remainingMonths} months` : 'Save & Continue'}>

      {/* Coverage bar */}
      <div style={{background: isFiveYearsCovered ? '#dcfce7' : '#fef9c3', border: `1px solid ${isFiveYearsCovered ? '#bbf7d0' : '#fde047'}`, borderRadius:'10px', padding:'1rem 1.25rem', marginBottom:'1.5rem'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:'0.5rem'}}>
          <div>
            <div style={{fontWeight:700,fontSize:'0.9rem',color: isFiveYearsCovered ? '#15803d' : '#854d0e'}}>
              {isFiveYearsCovered ? '5-year address history complete' : `Add your most recent address to cover the last ${remainingMonths} month${remainingMonths!==1?'s':''}`}
            </div>
            <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.2rem'}}>
              Your addresses cover {coveredMonths} of the last 60 months. Only the last 5 years count for BS7858 — older addresses are not required.
            </div>
          </div>
          <div style={{display:'flex',gap:'0.5rem',alignItems:'center'}}>
            <div style={{height:'8px',width:'160px',background:'#e2e8f0',borderRadius:'999px',overflow:'hidden'}}>
              <div style={{height:'100%',width:`${(coveredMonths/60)*100}%`,background: isFiveYearsCovered ? '#10b981' : '#f59e0b',borderRadius:'999px',transition:'width 0.4s'}}/>
            </div>
            <span style={{fontSize:'0.78rem',fontWeight:700,color:'#64748b'}}>{Math.round((coveredMonths/60)*100)}%</span>
          </div>
        </div>
      </div>

      <div className="history-note">Every address for the last <strong>5 years</strong>. Exact dates. No gaps.</div>
      {addresses.map((addr, i) => (
        <div key={i} className="history-block">
          <div className="history-block-header">
            <span>Address {i+1}</span>
            {i>0 && <button className="btn-remove" onClick={()=>remove(i)}>Remove</button>}
          </div>
          <div className="field-row">
            <Field label="Address Line 1"><Input type="text" placeholder="House number and street" value={addr.line1} onChange={v=>update(i,'line1',fmt.sentenceCase(v))}/></Field>
            <Field label="Address Line 2"><Input type="text" placeholder="Optional" value={addr.line2} onChange={v=>update(i,'line2',fmt.sentenceCase(v))}/></Field>
          </div>
          <div className="field-row">
            <Field label="Town / City"><Input type="text" value={addr.town} onChange={v=>update(i,'town',fmt.titleCase(v))}/></Field>
            <Field label="County"><Input type="text" placeholder="e.g. Greater Manchester" value={addr.county||''} onChange={v=>update(i,'county',fmt.titleCase(v))}/></Field>
            <Field label="Postcode"><Input type="text" value={addr.postcode} onChange={v=>update(i,'postcode',fmt.postcode(v))}/></Field>
          </div>
          <div className="field-row">
            <Field label="Country">
              <Select value={addr.country||'United Kingdom'} onChange={v=>update(i,'country',v)}>
                <option>United Kingdom</option>
                <option>Republic of Ireland</option>
                <option>Other — please specify in notes</option>
              </Select>
            </Field>
            <Field label="Occupancy Type">
              <Select value={addr.occupancy_type||''} onChange={v=>update(i,'occupancy_type',v)}>
                <option value="">Select</option>
                <option>Owner occupier</option>
                <option>Private rented</option>
                <option>Social / council rented</option>
                <option>Living with family</option>
                <option>Living with partner</option>
                <option>Student accommodation</option>
                <option>Employer provided</option>
                <option>Other</option>
              </Select>
            </Field>
          </div>
          <div className="field-row">
            <Field label="Move-in Date">
              <div className="field-row" style={{gap:'0.5rem',marginBottom:0}}>
                <Select value={addr.fromMonth||''} onChange={v=>update(i,'fromMonth',v)}>
                  <option value="">Month</option>
                  {months.map((m,mi)=><option key={mi} value={String(mi+1).padStart(2,'0')}>{m}</option>)}
                </Select>
                <Input type="number" placeholder="Year" min="2000" max={new Date().getFullYear()} value={addr.fromYear||''} onChange={v=>update(i,'fromYear',v)} style={{width:'90px'}}/>
              </div>
            </Field>
            {!addr.current && <Field label="Move-out Date">
              <div className="field-row" style={{gap:'0.5rem',marginBottom:0}}>
                <Select value={addr.toMonth||''} onChange={v=>update(i,'toMonth',v)}>
                  <option value="">Month</option>
                  {months.map((m,mi)=><option key={mi} value={String(mi+1).padStart(2,'0')}>{m}</option>)}
                </Select>
                <Input type="number" placeholder="Year" min="2000" max={new Date().getFullYear()} value={addr.toYear||''} onChange={v=>update(i,'toYear',v)} style={{width:'90px'}}/>
              </div>
            </Field>}
            <Field label=" "><div style={{paddingTop:'1.8rem'}}>
              <Checkbox label="Current address" checked={addr.current} onChange={()=>update(i,'current',!addr.current)}/>
            </div></Field>
          </div>

          {/* BS7858 Evidence Declaration */}
          <div style={{background:'#f0f9ff',border:'1px solid #bae6fd',borderRadius:'8px',padding:'1rem 1.25rem',marginTop:'0.75rem'}}>
            <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0369a1',marginBottom:'0.25rem'}}>Supporting evidence declaration</div>
            <div style={{fontSize:'0.78rem',color:'#0369a1',marginBottom:'0.875rem',lineHeight:1.6}}>
              For BS7858 vetting, recruiters will need to verify this address. Tick the documents you currently hold that can evidence you lived here. You are not uploading anything — this is a declaration only.
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(240px,1fr))',gap:'0.4rem',marginBottom:'0.875rem'}}>
              {PROOF_TYPES.map(pt => (
                <label key={pt} style={{display:'flex',alignItems:'center',gap:'0.5rem',fontSize:'0.82rem',color:'#334155',cursor:'pointer'}}>
                  <input type="checkbox"
                    checked={(addr.proof_types||[]).includes(pt)}
                    onChange={() => {
                      const current = addr.proof_types || [];
                      const updated = current.includes(pt) ? current.filter(x=>x!==pt) : [...current, pt];
                      update(i,'proof_types',updated);
                    }}
                    style={{width:'15px',height:'15px'}}
                  />
                  {pt}
                </label>
              ))}
            </div>
            <div style={{borderTop:'1px solid #bae6fd',paddingTop:'0.75rem',marginTop:'0.25rem'}}>
              <label style={{display:'flex',alignItems:'flex-start',gap:'0.625rem',fontSize:'0.82rem',color:'#334155',cursor:'pointer'}}>
                <input type="checkbox"
                  checked={addr.electoral_roll !== false}
                  onChange={() => update(i,'electoral_roll', addr.electoral_roll === false ? true : false)}
                  style={{width:'15px',height:'15px',marginTop:'2px'}}
                />
                <span>I was registered on the electoral roll at this address <span style={{color:'#94a3b8'}}>(if not registered, additional evidence will be required during vetting)</span></span>
              </label>
            </div>
          </div>
        </div>
      ))}
      <button className="btn-add" onClick={add}>+ Add Another Address</button>
    </StepShell>
  );
}


// ── STEP PHOTO ──
function StepPhoto({ data, onChange, onBack, onNext, isComplete }) {
  const [editing, setEditing] = React.useState(!isComplete);
  React.useEffect(() => { if (isComplete) setEditing(false); }, [isComplete]);
  const [preview, setPreview] = React.useState(data.photo?.preview || null);
  const [uploaded, setUploaded] = React.useState(data.photo?.uploaded || false);

  const handleFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setPreview(ev.target.result);
      setUploaded(true);
      onChange({ photo: { uploaded: true, preview: ev.target.result } });
    };
    reader.readAsDataURL(file);
  };

  if (isComplete && !editing) {
    return (
      <CompletedStep title="Profile Photo"
        summary={[
          { label:'Status', value: 'Photo uploaded' },
          { label:'Visibility', value: 'Never shown to employers' },
        ]}
        onEdit={() => setEditing(true)} onBack={onBack} onNext={onNext}/>
    );
  }

  return (
    <StepShell step={7} total={12} title="Profile Photo"
      why="A clear photo helps our team verify your identity. This is the only reason we ask for it."
      onBack={onBack} onNext={() => { onChange({ photo: { uploaded, preview } }); onNext(); }} nextLabel={uploaded ? 'Save & Continue' : 'Skip for now'}>
      <div className="photo-upload-wrap">
        <div className="photo-preview">
          {preview
            ? <img src={preview} alt="Profile" className="photo-img"/>
            : <div className="photo-placeholder"><svg viewBox="0 0 24 24" width="40" height="40" stroke="currentColor" fill="none" strokeWidth="1.2" strokeLinecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></div>
          }
        </div>
        <label className="photo-btn">
          {uploaded ? 'Change Photo' : 'Upload Photo'}
          <input type="file" accept="image/*" onChange={handleFile} style={{display:'none'}}/>
        </label>
        <div className="photo-policy">
          <div className="photo-policy-title">Your photo is never shown to employers</div>
          <p>We made this decision deliberately. Employers on this platform hire based on your SIA licence, your BS7858 Ready badge status, your employment history and your professional record — not how you look.</p>
          <p>This protects you from unconscious bias and keeps every hiring decision focused on what actually matters: your credentials and your character.</p>
          <p><strong>This is how professional recruitment should work.</strong></p>
        </div>
      </div>
    </StepShell>
  );
}

// ── STEP 10: COMPLETE ──
function StepComplete({ name, sections, onGoToStep }) {
  const incomplete = sections.filter(s => !s.complete && !s.pending);
  const allDone = incomplete.length === 0;

  if (!allDone) {
    return (
      <div className="complete-screen">
        <div style={{fontSize:'2rem',marginBottom:'0.5rem'}}>👋</div>
        <h2>Almost there, {name}</h2>
        <p>You have {incomplete.length} section{incomplete.length!==1?'s':''} still to complete before your profile can go live.</p>
        <div className="complete-next" style={{textAlign:'left'}}>
          {sections.map((s,i) => (
            <div key={i} className="cn-item" style={{cursor:'pointer'}}
              onClick={() => onGoToStep && onGoToStep(i)}>
              <div className="cn-n" style={{background: s.complete ? '#10b981' : s.pending ? '#f59e0b' : '#e2e8f0', color: s.complete||s.pending ? '#fff' : '#64748b'}}>
                {s.complete ? '✓' : s.pending ? '?' : i+1}
              </div>
              <div>
                <strong style={{color: s.complete ? '#15803d' : '#0b1222'}}>{s.name}</strong>
                <p style={{margin:'0.1rem 0 0',fontSize:'0.78rem',color:'#64748b'}}>
                  {s.complete ? 'Complete — click to edit' : s.pending ? 'Pending verification' : 'Not yet completed — click to complete'}
                </p>
              </div>
            </div>
          ))}
        </div>
        <a href="/dashboard" className="btn-next" style={{display:'block',textAlign:'center',marginTop:'2rem'}}>Go to My Dashboard</a>
      </div>
    );
  }

  return (
    <div className="complete-screen">
      <div className="complete-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><path d="M9 12l2 2 4-4"/></svg></div>
      <h2>Profile Submitted</h2>
      <p>Well done, {name}. Your profile is now being reviewed by our team.</p>
      <div className="complete-next">
        <div className="cn-item"><div className="cn-n">1</div><div><strong>SIA Verification</strong><p>We will verify your SIA licence against the public register.</p></div></div>
        <div className="cn-item"><div className="cn-n">2</div><div><strong>Profile Review</strong><p>Our team reviews your profile for completeness. We may be in touch if anything needs clarifying.</p></div></div>
        <div className="cn-item"><div className="cn-n">3</div><div><strong>Apply for Roles</strong><p>Once verified, you can apply for jobs on the platform. Employers will be able to see your BS7858 Ready badge status and verified profile when you apply.</p></div></div>
      </div>
      <a href="/dashboard" className="btn-next" style={{display:'block',textAlign:'center',marginTop:'2rem'}}>Go to My Dashboard</a>
    </div>
  );
}



// ── COVER LETTER BUILDER ──
function CoverLetterBuilder({ profileData, userName }) {
  const [form, setForm] = React.useState({ role:'', employer:'', strength:'', extra:'' });
  const [letter, setLetter] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [generated, setGenerated] = React.useState(false);

  const p = profileData?.personal || {};
  const licences = profileData?.licences || [];
  const employment = profileData?.employment || [];
  const qualifications = profileData?.qualifications || {};
  const driving = profileData?.driving || {};
  const background = profileData?.background || {};

  const generate = async () => {
    setLoading(true);
    setGenerated(false);
    try {
      const profile = {
        name: userName || [p.first_name, p.last_name].filter(Boolean).join(' ') || 'the candidate',
        licences: licences.map(l => l.licence_type||l.type).join(', '),
        employment: employment.slice(0,3).map(j => `${j.role||j.job_title} at ${j.employer||j.employer_name} (${j.sector||'security'})`).join('; '),
        firstAid: qualifications.has_efaw || qualifications.has_faw ? 'First Aid certified' : '',
        driving: driving.hasLicence === 'yes' ? 'Full UK driving licence' : '',
        forces: background.served_in_forces ? `Former ${background.forces_branch}` : '',
        clearance: qualifications.security_clearance && qualifications.security_clearance !== 'None' ? `${qualifications.security_clearance} security clearance` : '',
      };

      const res = await fetch('https://uksecurityjobs-api.onrender.com/api/ai/improve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'generate_cover_letter', text: `Write a professional cover letter for a UK security officer.\nName: ${profile.name}\nLicences: ${profile.licences}\nExperience: ${profile.employment}\nRole: ${form.role || 'Security Officer'}\nEmployer: ${form.employer || 'the organisation'}\nStrongest quality: ${form.strength}\nExtra: ${form.extra}\n\nWrite a 3-paragraph professional cover letter in UK English. Start with Dear Hiring Manager, end with Yours sincerely, and the candidate name. No preamble.` })
      });
      const data = await res.json();
      const text = data.result;
      if (text) { setLetter(text); setGenerated(true); }
    } catch(e) { console.error(e); }
    setLoading(false);
  };

  const polish = async () => {
    if (!letter) return;
    setLoading(true);
    try {
      const res = await fetch('https://uksecurityjobs-api.onrender.com/api/ai/improve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'cover_letter', text: letter })
      });
      const data = await res.json();
      const text = data.result;
      if (text) setLetter(text);
    } catch(e) { console.error(e); }
    setLoading(false);
  };

  return (
    <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:'12px',padding:'1.75rem',marginTop:'1.5rem'}}>
      <div style={{display:'flex',alignItems:'center',gap:'0.75rem',marginBottom:'0.5rem'}}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="2" strokeLinecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222'}}>Cover Letter Builder</div>
        <span style={{background:'#eff6ff',color:'#1a52a8',fontSize:'0.68rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',letterSpacing:'0.05em'}}>AI</span>
      </div>
      <div style={{fontSize:'0.82rem',color:'#64748b',marginBottom:'1.25rem'}}>Answer 4 quick questions and get a professional cover letter instantly. Your profile data is used automatically.</div>

      <div style={{display:'grid',gap:'0.875rem',marginBottom:'1.25rem'}}>
        <Field label="Role you are applying for *">
          <Input type="text" placeholder="e.g. Door Supervisor, CCTV Operator, Security Manager" value={form.role} onChange={v=>setForm({...form,role:v})}/>
        </Field>
        <Field label="Company or employer name">
          <Input type="text" placeholder="e.g. Securitas, G4S, or the venue name" value={form.employer} onChange={v=>setForm({...form,employer:v})}/>
        </Field>
        <Field label="Your strongest quality for this role">
          <Input type="text" placeholder="e.g. 10 years experience in retail security, calm under pressure" value={form.strength} onChange={v=>setForm({...form,strength:v})}/>
        </Field>
        <Field label="Anything else you want to highlight?" hint="Optional">
          <Input type="text" placeholder="e.g. Available immediately, willing to work nights and weekends" value={form.extra} onChange={v=>setForm({...form,extra:v})}/>
        </Field>
      </div>

      <button type="button" onClick={generate} disabled={loading || !form.role}
        style={{background:form.role?'#1a52a8':'#e2e8f0',color:form.role?'#fff':'#94a3b8',border:'none',borderRadius:'8px',padding:'0.75rem 1.5rem',fontSize:'0.9rem',fontWeight:700,cursor:form.role?'pointer':'not-allowed',fontFamily:'inherit',width:'100%',marginBottom:'1rem'}}>
        {loading ? 'Generating...' : generated ? 'Regenerate Cover Letter' : 'Generate Cover Letter'}
      </button>

      {letter && (
        <div>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'0.75rem'}}>
            <div style={{fontWeight:600,fontSize:'0.85rem',color:'#0b1222'}}>Your Cover Letter</div>
            <div style={{display:'flex',gap:'0.5rem'}}>
              <button type="button" onClick={polish} disabled={loading} style={{background:'#f0f4ff',color:'#1a52a8',border:'1px solid #bfdbfe',borderRadius:'6px',padding:'0.35rem 0.75rem',fontSize:'0.75rem',fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
                ✦ Polish
              </button>
              <button type="button" onClick={()=>navigator.clipboard.writeText(letter)} style={{background:'#f1f5f9',color:'#334155',border:'1px solid #e2e8f0',borderRadius:'6px',padding:'0.35rem 0.75rem',fontSize:'0.75rem',fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
                Copy
              </button>
            </div>
          </div>
          <textarea
            className="f-textarea"
            rows={14}
            value={letter}
            onChange={e=>setLetter(e.target.value)}
            style={{fontFamily:'Georgia,serif',fontSize:'0.82rem',lineHeight:'1.7',color:'#1a1a2e'}}
          />
          <div style={{fontSize:'0.72rem',color:'#94a3b8',marginTop:'0.4rem'}}>You can edit this letter directly. Click Polish to fix grammar and improve impact.</div>
        </div>
      )}
    </div>
  );
}

// ── PROFILE BUILDER ──
function ProfileBuilder() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const [searchParams] = useSearchParams();
  const [step, setStep] = useState(0);
  const [forceEditKey, setForceEditKey] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [completedSteps, setCompletedSteps] = useState(new Set());
  const [cvMobileOpen, setCvMobileOpen] = React.useState(false);

  const [profileData, setProfileData] = useState({
    licences: null, personal: null, driving: null, sectors: null,
    qualifications: null, background: null, employment: null,
    photo: null, addresses: null,
  });

  // Load profile from API on mount
  useEffect(() => {
    async function loadProfile() {
      try {
        // Ensure candidate record exists (auto-creates on first access)
        await apiRequest('/api/candidates/me', 'GET', null, getToken);
        const full = await apiRequest('/api/candidates/me/full', 'GET', null, getToken);

        const licences = full.licences || null;
        const personal = full.personal || null;
        const driving = full.driving || null;
        const sectors = full.sectors || null;
        const qualifications = full.qualifications || null;
        const background = full.background || null;
        const employment = full.employment || null;
        const addresses = full.addresses || null;
        const interviewAnswers = full.candidate?.interview_answers || null;

        setProfileData({ licences, personal: {
          ...(personal || {
            // Pre-populate from Clerk on first registration so name is not asked twice
            first_name: user?.firstName || '',
            last_name: user?.lastName || '',
          }),
          // A guard is only opted in if they tick it themselves, or have already opted in.
          shift_alerts_opt_in: Boolean(full.candidate?.shift_alerts_opt_in),
        }, driving, sectors, qualifications, background, employment, photo: null, addresses, interview: interviewAnswers });

        // Infer which steps are already complete from API data
        const completed = new Set();
        if (licences?.length) completed.add('licences');
        if (personal?.phone && personal?.first_name && personal?.postcode &&
            personal?.right_to_work_proof && personal?.years_experience) completed.add('personal');
        if (driving) completed.add('driving');
        if (sectors) completed.add('sectors');
        if (qualifications) completed.add('qualifications');
        if (background) completed.add('background');
        if (employment?.length) completed.add('employment');
        if (interviewAnswers?.whyHire) completed.add('interview');
        if (addresses?.length) {
          const now = new Date();
          const fiveYearsAgo = new Date(now.getFullYear()-5, now.getMonth(), 1);
          let total = 0;
          addresses.forEach(a => {
            const from = a.moved_in_date ? new Date(a.moved_in_date) : null;
            const to = a.is_current ? now : (a.moved_out_date ? new Date(a.moved_out_date) : null);
            if (!from || !to) return;
            const start = from < fiveYearsAgo ? fiveYearsAgo : from;
            const end = to > now ? now : to;
            if (end > start) total += (end - start) / (1000*60*60*24*30.5);
          });
          if (Math.round(total) >= 60) completed.add('addresses');
        }
        setCompletedSteps(completed);
        const stepParam = parseInt(searchParams.get('step'), 10);
        setStep(Number.isFinite(stepParam) && stepParam > 0 ? stepParam : (full.candidate?.profile_step || 0));

      } catch(err) {
        console.error('Failed to load profile:', err);
      }
      setLoading(false);
    }
    loadProfile();
  }, []);

  const sections = [
    { name:'SIA Licence', short:'SIA', complete: profileData.licences?.[0]?.verified === true, pending: completedSteps.has('licences') && !profileData.licences?.[0]?.verified, started: completedSteps.has('licences') || !!profileData.licences?.[0] },
    { name:'Personal Details', short:'Personal', complete: completedSteps.has('personal'), started: completedSteps.has('personal') || !!profileData.personal },
    { name:'Driving & Transport', short:'Drive', complete: completedSteps.has('driving'), started: completedSteps.has('driving') || !!profileData.driving },
    { name:'Sectors & Availability', short:'Work', complete: completedSteps.has('sectors'), started: completedSteps.has('sectors') || !!profileData.sectors },
    { name:'Qualifications', short:'Quals', complete: completedSteps.has('qualifications'), started: completedSteps.has('qualifications') || !!profileData.qualifications },
    { name:'Professional Background', short:'Background', complete: completedSteps.has('background'), started: completedSteps.has('background') || !!profileData.background },
    { name:'About You', short:'About', complete: completedSteps.has('interview'), started: completedSteps.has('interview') || !!profileData.interview },
    { name:'Work History', short:'Work H', complete: completedSteps.has('employment'), started: completedSteps.has('employment') || !!profileData.employment?.length },
    { name:'Address History', short:'Addr', complete: completedSteps.has('addresses'), started: completedSteps.has('addresses') || !!profileData.addresses?.length },
  ];

  const update = async (d) => {
    const merged = { ...profileData, ...d };
    setProfileData(merged);
    const stepKey = Object.keys(d)[0];

    // Mark complete and advance immediately — don't wait for API
    if (stepKey) setCompletedSteps(prev => new Set([...prev, stepKey]));

    setSaving(true);
    try {
      if (d.personal) {
        const p = d.personal;
        const dob = p.dobYear && p.dobMonth && p.dobDay ? `${p.dobYear}-${p.dobMonth}-${p.dobDay}` : p.date_of_birth || null;
        const movedIn = p.movedInYear && p.movedInMonth ? `${p.movedInYear}-${p.movedInMonth}-01` : p.move_in_date || null;
        try { await apiRequest('/api/candidates/me/personal', 'PUT', {
          first_name: p.firstName || p.first_name || user?.firstName || '',
          last_name: p.lastName || p.last_name || user?.lastName || '',
          date_of_birth: dob || null,
          phone: p.phone || '',
          address_line1: p.address_line1 || p.address1 || '',
          address_line2: p.address_line2 || p.address2 || null,
          city: p.city || p.town || '',
          county: p.county || null,
          postcode: p.postcode || '',
          move_in_date: movedIn || null,
          sia_address_match: p.siaAddress === 'yes' || p.sia_address_match === true,
          dvla_address_match: p.dvlaAddress === 'yes' || p.dvla_address_match === true,
          ...(p.right_to_work_proof && { right_to_work_proof: p.right_to_work_proof }),
          ...(p.years_experience    && { years_experience:    p.years_experience }),
          ...(p.shift_alerts_opt_in !== undefined && { shift_alerts_opt_in: Boolean(p.shift_alerts_opt_in) }),
        }, getToken); } catch(e) { console.error("Failed to save personal details:", e.message); }
      }
      if (d.licences) {
        try { await apiRequest('/api/sia', 'PUT', { licences: d.licences }, getToken);
          if (typeof window.fbq === 'function') window.fbq('trackCustom', 'LicenceSubmitted');
          gtagEvent('sia_licence_added');
        } catch(e) {
          // Without a saved licence the rest of the profile can't be used, so
          // take the candidate back to the licence step instead of carrying on.
          console.error("Failed to save SIA licences:", e.message);
          setCompletedSteps(prev => { const reverted = new Set(prev); reverted.delete('licences'); return reverted; });
          setStep(1);
          setSaving(false);
          alert('Your SIA licence was not saved: ' + e.message + '\n\nPlease try again. If it keeps happening, email admin@uksecurityjobs.co.uk.');
          return;
        }
      }
      if (d.driving) {
        const dr = d.driving;
        try { await apiRequest('/api/profile/driving', 'PUT', {
          has_driving_licence: dr.hasLicence === 'yes',
          licence_type: dr.licenceType === 'Full' ? 'Full UK' : dr.licenceType || null,
          endorsement_codes: dr.endorsements || [],
          has_own_vehicle: dr.hasTransport === 'yes',
          vehicle_insured: dr.insured === 'yes',
          vehicle_taxed: dr.taxed === 'yes',
          vehicle_mot_valid: dr.moted === 'yes',
          travel_radius_miles: parseInt(dr.travelRadius) || null,
          willing_to_relocate: false,
        }, getToken); } catch(e) { console.error("Failed to save driving details:", e.message); }
      }
      if (d.sectors) {
        const s = d.sectors;
        const avail = Array.isArray(s.availability) ? s.availability : [];
        let preferredShift = null;
        if (avail.includes('Days') && avail.includes('Nights')) preferredShift = 'Either';
        else if (avail.includes('Days')) preferredShift = 'Days';
        else if (avail.includes('Nights')) preferredShift = 'Nights';
        else if (avail.length > 0) preferredShift = 'Either';
        try { await apiRequest('/api/profile/sectors', 'PUT', {
          sectors: s.sectors || [],
          preferred_shift: preferredShift,
          available_from: null,
          min_hourly_rate: null,
        }, getToken); } catch(e) { console.error('Failed to save sectors:', e.message); }
      }
      if (d.qualifications) {
        const q = d.qualifications;
        // frec_level only allows 'None', 'FREC 3', 'FREC 4'
        // Map certType to DB values
        const certType = q.certType || '';
        const hasEfaw = q.hasFirstAid === 'yes' && certType.includes('EFAW');
        const hasFaw = q.hasFirstAid === 'yes' && certType.includes('FAW');
        // frec_level: map display values to DB values
        let frecLevel = 'None';
        if (certType.includes('FREC Level 3') || certType === 'FREC 3') frecLevel = 'FREC 3';
        else if (certType.includes('FREC Level 4') || certType === 'FREC 4') frecLevel = 'FREC 4';
        else if (q.frec_level && q.frec_level !== 'None') frecLevel = q.frec_level;
        const validClearance = ['None','BPSS','SC','DV','CTC','Other'];
        const clearance = validClearance.includes(q.clearanceLevel||q.security_clearance) ? (q.clearanceLevel||q.security_clearance) : 'None';
        try { await apiRequest('/api/profile/qualifications', 'PUT', {
          frec_level: frecLevel,
          has_efaw: hasEfaw || q.has_efaw || false,
          has_faw: hasFaw || q.has_faw || false,
          first_aid_expiry: q.expiryYear && q.expiryMonth ? q.expiryYear+'-'+q.expiryMonth+'-01' : q.first_aid_expiry || null,
          languages: q.languages || [],
          is_sia_trainer: q.isSIATrainer === 'yes' || q.is_sia_trainer || false,
          security_clearance: clearance,
          security_clearance_ref: q.trainerDetails || q.security_clearance_ref || null,
          other_qualifications: q.otherQuals || q.issuingBody || q.other_qualifications || null,
        }, getToken); } catch(e) { console.error('Failed to save qualifications:', e.message); }
      }
      if (d.background) {
        const b = d.background;
        try { await apiRequest('/api/profile/background', 'PUT', {
          served_in_forces: b.hasForces === 'yes' || b.served_in_forces || false,
          forces_branch: b.forcesBranch || b.forces_branch || null,
          forces_years: parseInt(b.forcesYears || b.forces_years || 0) || null,
          served_in_police: b.hasPolice === 'yes' || b.served_in_police || false,
          police_years: parseInt(b.policeYears || b.police_years || 0) || null,
        }, getToken); } catch(e) { console.error('Failed to save background:', e.message); }
      }
      if (d.photo) {
        // Photo upload handled separately via Supabase Storage
        // Mark step complete in profile_step only
      }
      if (d.interview) {
        try { await apiRequest('/api/candidates/me/interview', 'PUT', d.interview, getToken);
        } catch(e) { console.error('Failed to save interview answers:', e.message); }
      }
      if (d.employment) {
        await apiRequest('/api/profile/employment/clear', 'DELETE', null, getToken);
        for (const job of d.employment) {
          if (!job.employer && !job.role) continue;
          if (!job.from) continue; // start_date required
          await apiRequest('/api/profile/employment', 'POST', {
            employer_name: job.employer || '',
            job_title: job.role || '',
            employer_address: [job.address1, job.address2, job.town, job.county, job.postcode].filter(Boolean).join(', ') || null,
            employer_postcode: job.postcode || null,
            reference_name: job.contactName || null,
            reference_job_title: job.contactTitle || null,
            reference_email: job.contactEmail || null,
            reference_phone: job.contactPhone || null,
            start_date: job.from ? job.from + '-01' : null,
            end_date: job.to ? job.to + '-01' : null,
            is_current: job.current || false,
            reason_for_leaving: job.reason || null,
          }, getToken);
        }
      }
      if (d.addresses) {
        await apiRequest('/api/profile/addresses/clear', 'DELETE', null, getToken);
        for (const addr of d.addresses) {
          if (!addr.line1 && !addr.town) continue;
          await apiRequest('/api/profile/addresses', 'POST', {
            address_line1: addr.line1 || addr.address_line1 || '',
            address_line2: addr.line2 || addr.address_line2 || null,
            city: addr.town || addr.city || '',
            postcode: addr.postcode || '',
            moved_in_date: addr.from ? addr.from + '-01' : addr.moved_in_date || null,
            moved_out_date: addr.to ? addr.to + '-01' : addr.moved_out_date || null,
            is_current: addr.current || addr.is_current || false,
          }, getToken);
        }
      }
      await apiRequest('/api/candidates/me/step', 'PATCH', { profile_step: step + 1 }, getToken);
    } catch(err) {
      console.error('Save error:', err);
      alert('Some data could not be saved: ' + err.message + '\n\nYour progress has been recorded. Please try again or contact support.');
    }
    setSaving(false);
  };

  if (loading) return <div style={{textAlign:'center',padding:'4rem',color:'#64748b'}}>Loading your profile...</div>;

  const addressesCoverFiveYears = () => {
    const addrs = profileData.addresses || [];
    if (!addrs.length) return false;
    const now = new Date();
    const fiveYearsAgo = new Date(now.getFullYear()-5, now.getMonth(), 1);
    let total = 0;
    addrs.forEach(a => {
      const from = a.moved_in_date ? new Date(a.moved_in_date) : (a.from ? new Date(a.from+'-01') : null);
      const to = (a.is_current || a.current) ? now : (a.moved_out_date ? new Date(a.moved_out_date) : (a.to ? new Date(a.to+'-01') : null));
      if (!from || !to) return;
      const start = from < fiveYearsAgo ? fiveYearsAgo : from;
      const end = to > now ? now : to;
      if (end > start) total += (end - start) / (1000*60*60*24*30.5);
    });
    return Math.round(total) >= 60;
  };

  const next = () => {
    if (step === 9 && !addressesCoverFiveYears()) {
      alert('You must cover a full 5-year address history before continuing. Add your previous addresses below.');
      return;
    }
    setStep(s => s + 1);
  };
  const back = () => setStep(s => s - 1);

  // Steps that require completion before advancing
  const stepKeys = ['licences','personal','driving','sectors','qualifications','background','employment','addresses'];
  const stepForIndex = { 1:'licences', 2:'personal', 3:'driving', 4:'sectors', 5:'qualifications', 6:'background', 8:'employment', 9:'addresses' };

  // Gated next — only advances if current step is complete
  const gatedNext = () => {
    if (step === 9 && !completedSteps.has('addresses') && !addressesCoverFiveYears()) {
      alert('You must cover a full 5-year address history before continuing. Add your previous addresses below.');
      return;
    }
    setStep(s => s + 1);
  };

  const sectionToStep = [1,2,3,4,5,6,7,8,9];
  const sectionKeys = ['licences','personal','driving','sectors','qualifications','background','interview','employment','addresses'];
  const goToSection = (i) => { setForceEditKey(sectionKeys[i]||null); setStep(sectionToStep[i]||1); };

  const stepContent = (() => {
    // Render-level licence guard — covers ?step=N URL, ProgressRings and StepComplete
    // navigation bypasses. Candidates who just saved a licence are safe: update()
    // schedules both setCompletedSteps and setStep in the same React 18 batch, so
    // completedSteps already contains 'licences' on the first post-save render.
    if (step > 1 && !completedSteps.has('licences')) {
      return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepSIA data={profileData} onChange={update} onBack={back} onNext={gatedNext} isComplete={completedSteps.has('licences') && forceEditKey !== 'licences'}/></>;
    }
    if(step === 0) return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepWelcome onNext={next} name={user?.firstName || 'there'}/></>;
    if(step === 1) return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepSIA data={profileData} onChange={update} onBack={back} onNext={gatedNext} isComplete={completedSteps.has('licences') && forceEditKey !== 'licences'}/></>;
    if(step === 2) return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepPersonal data={profileData} onChange={update} onBack={back} onNext={gatedNext} isComplete={completedSteps.has('personal') && forceEditKey !== 'personal'}/></>;
    if(step === 3) return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepDriving data={profileData} onChange={update} onBack={back} onNext={gatedNext} isComplete={completedSteps.has('driving') && forceEditKey !== 'driving'}/></>;
    if(step === 4) return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepSectors data={profileData} onChange={update} onBack={back} onNext={gatedNext} isComplete={completedSteps.has('sectors') && forceEditKey !== 'sectors'}/></>;
    if(step === 5) return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepQualifications data={profileData} onChange={update} onBack={back} onNext={gatedNext} isComplete={completedSteps.has('qualifications') && forceEditKey !== 'qualifications'}/></>;
    if(step === 6) return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepBackground data={profileData} onChange={update} onBack={back} onNext={gatedNext} isComplete={completedSteps.has('background') && forceEditKey !== 'background'}/></>;
    if(step === 7) return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepInterview data={profileData} onChange={update} onBack={back} onNext={next} isComplete={completedSteps.has('interview') && forceEditKey !== 'interview'}/></>;
    if(step === 8) return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepEmployment data={profileData} onChange={update} onBack={back} onNext={gatedNext} isComplete={completedSteps.has('employment') && forceEditKey !== 'employment'}/></>;
    if(step === 9) return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepAddress data={profileData} onChange={update} onBack={back} onNext={gatedNext} isComplete={completedSteps.has('addresses') && forceEditKey !== 'addresses'}/></>;
    if(step === 10) {
      return <><ProgressRings sections={sections} onGoToStep={goToSection}/><StepComplete name={user?.firstName || "there"} sections={sections} onGoToStep={goToSection}/></>;
    }
    return <StepComplete name={user?.firstName || 'there'} sections={sections} onGoToStep={i=>{const m=[1,2,3,4,5,6,7,8,9];setStep(m[i]||1);}}/>;
  })();

  return (
    <>
      <div className="profile-layout">
        <div className="profile-form">{stepContent}</div>
        <CVPanel
          profileData={profileData}
          userName={user?.firstName ? user.firstName + ' ' + (user.lastName||'') : ''}
          mobileOpen={cvMobileOpen}
          onMobileClose={() => setCvMobileOpen(false)}
        />
      </div>
      <button className="cv-mobile-toggle" onClick={() => setCvMobileOpen(true)}>
        View my CV
      </button>
    </>
  );
}

// ── CV PANEL ──
function CVPanel({ profileData, userName, mobileOpen, onMobileClose }) {
  const [activeTab, setActiveTab] = React.useState('cv');
  const p = profileData.personal || {};
  const licences = profileData.licences || [];
  const employment = profileData.employment || [];
  const qualifications = profileData.qualifications || {};
  const driving = profileData.driving || {};
  const background = profileData.background || {};
  const addresses = profileData.addresses || [];
  const interview = profileData.interview || {};
  const sectors = profileData.sectors || {};

  const name = userName?.trim() || [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Your Name';
  const phone = p.phone || '';
  const town = p.city || p.town || '';
  const postcode = p.postcode || '';

  const fmtDate = (d) => {
    if (!d) return '';
    const parts = String(d).split('-');
    if (parts.length >= 2) {
      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      const m = parseInt(parts[1]) - 1;
      return (months[m] || '') + ' ' + parts[0];
    }
    return d;
  };

  const sectionStyle = { marginBottom:'1.25rem' };
  const titleStyle = { fontSize:'0.62rem', fontWeight:800, textTransform:'uppercase', letterSpacing:'0.12em', color:'#1a52a8', borderBottom:'1.5px solid #1a52a8', paddingBottom:'0.2rem', marginBottom:'0.6rem' };
  const jobStyle = { marginBottom:'0.75rem', paddingBottom:'0.75rem', borderBottom:'1px solid #f1f5f9' };

  const CandidateCV = () => (
    <div className="cv-doc">
      {/* Header */}
      <div style={{marginBottom:'1rem',paddingBottom:'0.875rem',borderBottom:'2px solid #0b1222'}}>
        <div style={{fontSize:'1.25rem',fontWeight:900,color:'#0b1222',letterSpacing:'-0.02em'}}>{name}</div>
        <div style={{fontSize:'0.75rem',color:'#64748b',marginTop:'0.2rem'}}>
          {[phone, town && postcode ? town+', '+postcode : town||postcode].filter(Boolean).join(' · ')}
          {licences.length > 0 && ' · SIA Licensed'}
        </div>
        {licences.length > 0 && (
          <div style={{marginTop:'0.4rem',display:'flex',flexWrap:'wrap',gap:'0.3rem'}}>
            {licences.map((l,i) => (
              <span key={i} style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:l.verified?'#dcfce7':'#fef9c3',color:l.verified?'#15803d':'#854d0e',border:`1px solid ${l.verified?'#bbf7d0':'#fde047'}`}}>
                {l.verified?'✓ ':'⏳ '}{l.licence_type||l.type}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Personal Statement */}
      {(interview.whyHire || employment.length > 0) && (
        <div style={sectionStyle}>
          <div style={titleStyle}>Professional Profile</div>
          <div style={{fontSize:'0.78rem',lineHeight:'1.65',color:'#374151'}}>
            {interview.whyHire || (
              `${name} is a${licences.length > 0 ? ` SIA licensed ${licences.map(l=>l.licence_type||l.type).filter(Boolean).join(' and ')} professional` : ' security professional'}${sectors.yearsInIndustry ? ` with ${sectors.yearsInIndustry} of continuous security industry experience` : ` with experience`} across ${(sectors.sectors||[]).slice(0,2).join(' and ') || 'the security sector'}. ${driving.has_driving_licence||driving.hasLicence==='yes'?'Full UK driving licence held. ':''}${qualifications.has_efaw||qualifications.has_faw?'First Aid certified. ':''}${background.served_in_forces?'Former '+background.forces_branch+'. ':''}Available and ready to deploy.`
            )}
          </div>
        </div>
      )}

      {/* Core Competencies */}
      {(licences.length > 0 || (sectors.sectors||[]).length > 0 || qualifications.security_clearance) && (
        <div style={sectionStyle}>
          <div style={titleStyle}>Core Competencies</div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.25rem 1rem',fontSize:'0.75rem',color:'#374151'}}>
            {licences.map((l,i) => <div key={'l'+i} style={{display:'flex',alignItems:'center',gap:'0.3rem'}}><span style={{color:'#1a52a8',fontWeight:700}}>›</span>{l.licence_type||l.type}</div>)}
            {(sectors.sectors||[]).map((s,i) => <div key={'s'+i} style={{display:'flex',alignItems:'center',gap:'0.3rem'}}><span style={{color:'#1a52a8',fontWeight:700}}>›</span>{s}</div>)}
            {(qualifications.has_efaw) && <div style={{display:'flex',alignItems:'center',gap:'0.3rem'}}><span style={{color:'#1a52a8',fontWeight:700}}>›</span>Emergency First Aid (EFAW)</div>}
            {(qualifications.has_faw) && <div style={{display:'flex',alignItems:'center',gap:'0.3rem'}}><span style={{color:'#1a52a8',fontWeight:700}}>›</span>First Aid at Work (FAW)</div>}
            {qualifications.security_clearance && qualifications.security_clearance !== 'None' && <div style={{display:'flex',alignItems:'center',gap:'0.3rem'}}><span style={{color:'#1a52a8',fontWeight:700}}>›</span>{qualifications.security_clearance} Clearance</div>}
            {(driving.has_driving_licence||driving.hasLicence==='yes') && <div style={{display:'flex',alignItems:'center',gap:'0.3rem'}}><span style={{color:'#1a52a8',fontWeight:700}}>›</span>Full UK Driving Licence</div>}
            {(driving.has_own_vehicle||driving.hasTransport==='yes') && <div style={{display:'flex',alignItems:'center',gap:'0.3rem'}}><span style={{color:'#1a52a8',fontWeight:700}}>›</span>Own Transport</div>}
            {background.served_in_forces && <div style={{display:'flex',alignItems:'center',gap:'0.3rem'}}><span style={{color:'#1a52a8',fontWeight:700}}>›</span>{background.forces_branch} Veteran</div>}
            {(qualifications.languages||[]).map((l,i) => <div key={'lang'+i} style={{display:'flex',alignItems:'center',gap:'0.3rem'}}><span style={{color:'#1a52a8',fontWeight:700}}>›</span>{l}</div>)}
          </div>
        </div>
      )}

      {/* Employment */}
      {employment.length > 0 && (
        <div style={sectionStyle}>
          <div style={titleStyle}>Employment History</div>
          {employment.map((j,i) => {
            const employer = j.employer || j.employer_name || '';
            const role = j.role || j.job_title || '';
            const from = j.from || j.start_date || '';
            const to = j.to || j.end_date || '';
            const current = j.current || j.is_current;
            const duties = j.duties || '';
            const sector = j.sector || '';
            return (
              <div key={i} style={{...jobStyle, ...(i === employment.length-1 ? {borderBottom:'none',paddingBottom:0} : {})}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:'0.5rem'}}>
                  <div>
                    <div style={{fontWeight:700,fontSize:'0.82rem',color:'#0b1222'}}>{role}</div>
                    <div style={{fontSize:'0.75rem',color:'#475569',fontWeight:500}}>{employer}{sector ? ' · '+sector : ''}</div>
                  </div>
                  <div style={{fontSize:'0.7rem',color:'#94a3b8',whiteSpace:'nowrap',fontWeight:500}}>
                    {fmtDate(from)} — {current ? 'Present' : fmtDate(to)}
                  </div>
                </div>
                {duties && (
                  <div style={{marginTop:'0.35rem',fontSize:'0.73rem',color:'#4b5563',lineHeight:'1.6'}}>
                    {duties}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Qualifications */}
      {(qualifications.frec_level && qualifications.frec_level !== 'None') || qualifications.has_efaw || qualifications.has_faw || qualifications.is_sia_trainer ? (
        <div style={sectionStyle}>
          <div style={titleStyle}>Qualifications & Training</div>
          <div style={{fontSize:'0.75rem',color:'#374151',lineHeight:'1.8'}}>
            {qualifications.frec_level && qualifications.frec_level !== 'None' && <div>{qualifications.frec_level}</div>}
            {qualifications.has_efaw && <div>Emergency First Aid at Work (EFAW)</div>}
            {qualifications.has_faw && <div>First Aid at Work (FAW)</div>}
            {qualifications.is_sia_trainer && <div>Qualified SIA Trainer / Assessor</div>}
            {qualifications.other_qualifications && <div>{qualifications.other_qualifications}</div>}
          </div>
        </div>
      ) : null}

      {/* Military/Police */}
      {(background.served_in_forces || background.served_in_police) && (
        <div style={sectionStyle}>
          <div style={titleStyle}>Service Background</div>
          {background.served_in_forces && (
            <div style={{...jobStyle, borderBottom:'none', paddingBottom:0}}>
              <div style={{fontWeight:700,fontSize:'0.82rem',color:'#0b1222'}}>{background.forces_branch || 'Armed Forces'}</div>
              {background.forces_years && <div style={{fontSize:'0.75rem',color:'#475569'}}>{background.forces_years} years served</div>}
            </div>
          )}
          {background.served_in_police && (
            <div style={{...jobStyle, borderBottom:'none', paddingBottom:0}}>
              <div style={{fontWeight:700,fontSize:'0.82rem',color:'#0b1222'}}>Police Service</div>
              {background.police_years && <div style={{fontSize:'0.75rem',color:'#475569'}}>{background.police_years} years served</div>}
            </div>
          )}
        </div>
      )}

      {/* Interview answers - strongest achievement */}
      {interview.proudOf && (
        <div style={sectionStyle}>
          <div style={titleStyle}>Career Highlight</div>
          <div style={{fontSize:'0.75rem',color:'#374151',lineHeight:'1.6',fontStyle:'italic'}}>"{interview.proudOf}"</div>
        </div>
      )}

      {/* Availability */}
      {(interview.availability || interview.salary) && (
        <div style={sectionStyle}>
          <div style={titleStyle}>Availability & Rate</div>
          <div style={{fontSize:'0.75rem',color:'#374151',display:'flex',gap:'2rem'}}>
            {interview.availability && <div><span style={{fontWeight:600}}>Available: </span>{interview.availability}</div>}
            {interview.salary && <div><span style={{fontWeight:600}}>Rate: </span>{interview.salary}</div>}
          </div>
        </div>
      )}

      <div style={{marginTop:'1rem',fontSize:'0.65rem',color:'#94a3b8',textAlign:'center'}}>References available on request · SIA Licence verified by UKSecurityJobs.co.uk</div>

      {employment.length === 0 && licences.length === 0 && (
        <div style={{color:'#94a3b8',fontSize:'0.78rem',textAlign:'center',padding:'2rem 0'}}>
          Your CV builds automatically as you complete each step.
        </div>
      )}
    </div>
  );

  const VettingProfile = () => (
    <div className="cv-doc">
      <div style={{marginBottom:'1rem',paddingBottom:'0.875rem',borderBottom:'2px solid #0b1222'}}>
        <div style={{fontSize:'1.1rem',fontWeight:900,color:'#0b1222'}}>{name}</div>
        <div style={{fontSize:'0.68rem',color:'#64748b',marginTop:'0.15rem',fontWeight:600,textTransform:'uppercase',letterSpacing:'0.08em'}}>BS7858 Vetting Profile · Generated {new Date().toLocaleDateString('en-GB')}</div>
      </div>

      {/* Personal */}
      <div style={sectionStyle}>
        <div style={titleStyle}>Personal Details</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.4rem',fontSize:'0.73rem'}}>
          {phone && <div><span style={{color:'#94a3b8',fontWeight:600,display:'block',fontSize:'0.62rem',textTransform:'uppercase',letterSpacing:'0.06em'}}>Phone</span>{phone}</div>}
          {p.date_of_birth && <div><span style={{color:'#94a3b8',fontWeight:600,display:'block',fontSize:'0.62rem',textTransform:'uppercase',letterSpacing:'0.06em'}}>Date of Birth</span>{p.date_of_birth}</div>}

          {postcode && <div><span style={{color:'#94a3b8',fontWeight:600,display:'block',fontSize:'0.62rem',textTransform:'uppercase',letterSpacing:'0.06em'}}>Postcode</span>{postcode}</div>}
        </div>
      </div>

      {/* SIA */}
      {licences.length > 0 && (
        <div style={sectionStyle}>
          <div style={titleStyle}>SIA Licences</div>
          {licences.map((l,i) => (
            <div key={i} style={{marginBottom:'0.5rem',fontSize:'0.73rem'}}>
              <div style={{fontWeight:700,color:'#0b1222'}}>{l.licence_type||l.type}</div>
              <div style={{color:'#64748b'}}>Expires: {fmtDate(l.expiry_date||l.expiry)} · <span style={{color:l.verified?'#15803d':'#a16207',fontWeight:600}}>{l.verified?'Verified':'Pending verification'}</span></div>
            </div>
          ))}
        </div>
      )}

      {/* Address history */}
      {addresses.length > 0 && (
        <div style={sectionStyle}>
          <div style={titleStyle}>Address History</div>
          {addresses.map((a,i) => (
            <div key={i} style={{marginBottom:'0.4rem',fontSize:'0.73rem'}}>
              <div style={{fontWeight:600,color:'#0b1222'}}>{[a.address_line1||a.line1, a.city||a.town, a.postcode].filter(Boolean).join(', ')}</div>
              <div style={{color:'#64748b'}}>{fmtDate(a.moved_in_date||a.from)} — {a.is_current||a.current?'Present':fmtDate(a.moved_out_date||a.to)}</div>
            </div>
          ))}
        </div>
      )}

      {/* Employment with full reference details */}
      {employment.length > 0 && (
        <div style={sectionStyle}>
          <div style={titleStyle}>Employment History</div>
          {employment.map((j,i) => {
            const employer = j.employer || j.employer_name || '';
            const role = j.role || j.job_title || '';
            const from = j.from || j.start_date || '';
            const to = j.to || j.end_date || '';
            const current = j.current || j.is_current;
            return (
              <div key={i} style={{...jobStyle, ...(i===employment.length-1?{borderBottom:'none',paddingBottom:0}:{}), fontSize:'0.73rem'}}>
                <div style={{fontWeight:700,color:'#0b1222'}}>{role} — {employer}</div>
                <div style={{color:'#64748b',marginBottom:'0.25rem'}}>{fmtDate(from)} — {current?'Present':fmtDate(to)}</div>
                {j.employer_address && <div style={{color:'#475569'}}>Address: {j.employer_address}</div>}
                {(j.reference_name||j.contactName) && (
                  <div style={{marginTop:'0.25rem',background:'#f8fafc',borderRadius:'4px',padding:'0.3rem 0.5rem',fontSize:'0.7rem'}}>
                    <span style={{fontWeight:600}}>Reference: </span>{j.reference_name||j.contactName}
                    {(j.reference_job_title||j.contactTitle) ? ' ('+( j.reference_job_title||j.contactTitle)+')' : ''}
                    {(j.reference_email||j.contactEmail) ? ' · '+(j.reference_email||j.contactEmail) : ''}
                    {(j.reference_phone||j.contactPhone) ? ' · '+(j.reference_phone||j.contactPhone) : ''}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div style={{marginTop:'1rem',fontSize:'0.62rem',color:'#94a3b8',borderTop:'1px solid #f1f5f9',paddingTop:'0.5rem'}}>
        This document is confidential and for vetting purposes only · UKSecurityJobs.co.uk · {new Date().toLocaleDateString('en-GB')}
      </div>
    </div>
  );

  const panelContent = (
    <>
      <div className="cv-panel-tabs">
        <button className={'cv-tab'+(activeTab==='cv'?' active':'')} onClick={()=>setActiveTab('cv')}>CV</button>
        <button className={'cv-tab'+(activeTab==='vetting'?' active':'')} onClick={()=>setActiveTab('vetting')}>Vetting</button>
      </div>
      <div className="cv-panel-body">
        {activeTab === 'cv' ? <CandidateCV/> : <VettingProfile/>}
      </div>
      <div className="cv-actions">
        <button className="cv-dl-btn primary" onClick={()=>window.print()}>Download CV</button>
        <button className="cv-dl-btn secondary" onClick={()=>window.print()}>Download Profile</button>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop panel */}
      <div className="cv-panel">{panelContent}</div>

      {/* Mobile drawer */}
      <div className={'cv-mobile-drawer'+(mobileOpen?' open':'')} onClick={onMobileClose}>
        <div className="cv-mobile-sheet" onClick={e=>e.stopPropagation()}>
          <div className="cv-mobile-handle"></div>
          <div style={{flex:1,display:'flex',flexDirection:'column',overflow:'hidden'}}>
            {panelContent}
          </div>
        </div>
      </div>
    </>
  );
}

// ── INDUSTRY FACTS ──
const industryFacts = [
  {
    title: 'BS7858 Vetting',
    fact: 'The BS7858 vetting standard was first introduced in 1996. Today it is a contractual requirement on most UK security contracts.',
    why: 'Your employment and address history needs to be accurate, complete and verifiable. A single unexplained gap can fail a vetting check before it even starts.'
  },
  {
    title: '350,000+ SIA Licence Holders',
    fact: 'There are over 350,000 active SIA licensed security professionals in the UK — one of the largest regulated workforces in the country.',
    why: 'In a crowded market, a complete verified profile is what separates you. Employers on this platform see your BS7858 Ready badge and verified profile before they decide to call you.'
  },
  {
    title: 'SIA Licence Expiry',
    fact: 'Every SIA licence is valid for 3 years. Thousands of professionals lose work every year simply because they let their licence lapse.',
    why: 'Add your licence expiry date to your profile and we will alert you before it expires — so you never lose a day\'s work to an avoidable admin issue.'
  },
  {
    title: '£4.3 Billion Industry',
    fact: 'The UK private security industry generates over £4.3 billion annually, with demand growing every year across retail, events, corporate and public sector.',
    why: 'The roles are there. A complete profile with your preferred sectors selected means you get matched to the right opportunities — not just any opportunity.'
  },
  {
    title: 'Dual SIA Licences',
    fact: 'Around 60% of UK security professionals hold more than one SIA licence type — door supervisor plus CCTV, or close protection plus security guard.',
    why: 'Every additional licence you hold is another door that opens. Add all your licences to your profile — each one increases the roles you can be matched to.'
  },
  {
    title: 'Right to Work Checks',
    fact: 'Employers face unlimited fines for employing someone without the legal right to work in the UK — and the check must be done before day one.',
    why: 'Upload your right to work documents now and employers can confirm compliance before they even interview you. It removes a barrier and speeds up your start date.'
  },
  {
    title: '5-Year History Required',
    fact: 'BS7858 requires a fully verified 5-year employment and address history with no unexplained gaps — not 2 years, not 3 years. Five.',
    why: 'Most candidates underestimate how far back this goes. Start building your history now — the further back you go, the more complete and credible your profile becomes.'
  },
  {
    title: 'The Private Security Industry Act 2001',
    fact: 'The 2001 Act made SIA licensing mandatory, establishing UK security as one of the most professionally regulated industries in Europe.',
    why: 'Your licence is your legal right to work. Keeping it verified and current on your profile is the single most important thing you can do for your career.'
  },
];

// ── TEXT FORMATTING UTILITIES ──
const fmt = {
  titleCase: v => v.replace(/\w\S*/g, t => t.charAt(0).toUpperCase() + t.substr(1).toLowerCase()),
  sentenceCase: v => v.charAt(0).toUpperCase() + v.slice(1),
  postcode: v => { const c = v.toUpperCase().replace(/\s/g,''); return c.length > 3 ? c.slice(0,-3)+' '+c.slice(-3) : c; },
  uppercase: v => v.toUpperCase(),
  lowercase: v => v.toLowerCase(),
  phone: v => v.replace(/[^0-9+\s]/g,''),
};


function CandidateApplications({ getToken }) {
  const [applications, setApplications] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [openThread, setOpenThread] = React.useState(null);
  const [messages, setMessages] = React.useState([]);
  const [msgText, setMsgText] = React.useState('');
  const [msgSending, setMsgSending] = React.useState(false);
  const [msgLoading, setMsgLoading] = React.useState(false);
  const [ratingApp, setRatingApp] = React.useState(null);
  const [empRating, setEmpRating] = React.useState({ role_as_described:null, professional_interview:null, feedback_given:true, would_recommend:true, overall:null, notes:'' });
  const [empRatingSaved, setEmpRatingSaved] = React.useState(false);

  React.useEffect(() => {
    apiRequest('/api/candidates/me/applications', 'GET', null, getToken)
      .then(r => { setApplications(r.applications || []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const loadThread = async (appId) => {
    setOpenThread(appId); setMsgLoading(true);
    try { const r = await apiRequest(`/api/messages/${appId}?as=candidate`, 'GET', null, getToken); setMessages(r.messages || []); }
    catch(e) {}
    setMsgLoading(false);
  };

  const sendMsg = async () => {
    if (!msgText.trim()) return; setMsgSending(true);
    try { await apiRequest(`/api/messages/${openThread}`, 'POST', { content: msgText, message_type: 'general', sender_type: 'candidate' }, getToken); setMsgText(''); loadThread(openThread); }
    catch(e) { alert('Failed to send.'); } setMsgSending(false);
  };

  const submitEmpRating = async () => {
    try { await apiRequest(`/api/messages/${ratingApp}/rate-employer`, 'POST', empRating, getToken); setEmpRatingSaved(true); }
    catch(e) { alert('Failed to save rating.'); }
  };

  if (loading) return null;
  if (applications.length === 0) return null;

  const statusConfig = {
    applied:              { label: 'Applied', color: '#1d4ed8', bg: '#dbeafe' },
    shortlisted:          { label: 'Shortlisted', color: '#15803d', bg: '#dcfce7' },
    interview_proposed:   { label: 'Interview Proposed', color: '#854d0e', bg: '#fef9c3' },
    interview_confirmed:  { label: 'Interview Confirmed', color: '#854d0e', bg: '#fef3c7' },
    interview_completed:  { label: 'Interview Completed', color: '#475569', bg: '#f1f5f9' },
    offered:              { label: 'Offer Made', color: '#15803d', bg: '#dcfce7' },
    rejected:             { label: 'Unsuccessful', color: '#dc2626', bg: '#fee2e2' },
    no_show:              { label: 'No Show Recorded', color: '#7c3aed', bg: '#f3e8ff' },
    withdrawn:            { label: 'Withdrawn', color: '#64748b', bg: '#f1f5f9' },
  };

  return (
    <div className="dash-card" style={{marginBottom:'1.5rem'}}>
      <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222',marginBottom:'1.25rem'}}>My Applications</div>
      <div style={{display:'flex',flexDirection:'column',gap:'0.75rem'}}>
        {applications.map(app => {
          const job = app.jobs || {};
          const employer = job.employers || {};
          const s = statusConfig[app.status] || { label: app.status, color: '#64748b', bg: '#f1f5f9' };
          const canMessage = ['shortlisted','interview_proposed','interview_confirmed','interview_completed','offered'].includes(app.status);
          const canRate = ['interview_completed','offered','rejected'].includes(app.status);
          const isOpen = openThread === app.id;
          const isRating = ratingApp === app.id;
          return (
            <div key={app.id} style={{background:'#f8fafc',borderRadius:'10px',border:'1px solid #e2e8f0',overflow:'hidden'}}>
              <div style={{padding:'1rem 1.25rem',display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:'1rem',flexWrap:'wrap'}}>
                <div style={{flex:1}}>
                  <div style={{fontWeight:700,fontSize:'0.9rem',color:'#0b1222'}}>{job.title || 'Security Role'}</div>
                  <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.15rem'}}>{employer.company_name || 'Employer'}{employer.reputation_score ? <span style={{marginLeft:'0.5rem',color:'#1a52a8',fontWeight:700}}>★ {employer.reputation_score}</span> : ''} · {job.location || ''}</div>
                  {job.rate_from && <div style={{fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.15rem'}}>£{job.rate_from}{job.rate_to?'–£'+job.rate_to:''}/hr</div>}
                  {app.interview_date && (
                    <div style={{fontSize:'0.75rem',color:'#854d0e',marginTop:'0.3rem',fontWeight:700,background:'#fef9c3',display:'inline-block',padding:'0.15rem 0.5rem',borderRadius:'5px'}}>
                      Interview: {new Date(app.interview_date).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}
                    </div>
                  )}
                </div>
                <div style={{display:'flex',flexDirection:'column',alignItems:'flex-end',gap:'0.4rem'}}>
                  <span style={{fontSize:'0.72rem',fontWeight:700,padding:'0.25rem 0.75rem',borderRadius:'999px',background:s.bg,color:s.color}}>{s.label}</span>
                  <div style={{fontSize:'0.68rem',color:'#94a3b8'}}>{new Date(app.created_at).toLocaleDateString('en-GB')}</div>
                  <div style={{display:'flex',gap:'0.35rem',marginTop:'0.15rem'}}>
                    {canMessage && (
                      <button onClick={()=>isOpen?setOpenThread(null):loadThread(app.id)}
                        style={{fontSize:'0.72rem',fontWeight:700,padding:'0.25rem 0.625rem',borderRadius:'6px',border:'1px solid #bfdbfe',background:isOpen?'#1a52a8':'#eff6ff',color:isOpen?'#fff':'#1a52a8',cursor:'pointer',fontFamily:'inherit'}}>
                        {isOpen ? 'Close' : 'Messages'}
                      </button>
                    )}
                    {canRate && !isRating && (
                      <button onClick={()=>{setRatingApp(app.id);setEmpRatingSaved(false);setEmpRating({role_as_described:null,professional_interview:null,feedback_given:true,would_recommend:true,overall:null,notes:''});}}
                        style={{fontSize:'0.72rem',fontWeight:700,padding:'0.25rem 0.625rem',borderRadius:'6px',border:'1px solid #bbf7d0',background:'#f0fdf4',color:'#15803d',cursor:'pointer',fontFamily:'inherit'}}>
                        Rate Employer
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Message thread */}
              {isOpen && (
                <div style={{borderTop:'1px solid #e2e8f0',background:'#fff',padding:'1rem 1.25rem'}}>
                  <div style={{fontSize:'0.72rem',color:'#94a3b8',marginBottom:'0.75rem',lineHeight:1.6}}>
                    All messages are monitored. Keep all communication professional. Do not share personal contact details or negotiate outside this platform.
                  </div>
                  <div style={{minHeight:'120px',maxHeight:'280px',overflowY:'auto',display:'flex',flexDirection:'column',gap:'0.5rem',marginBottom:'0.75rem'}}>
                    {msgLoading ? <div style={{textAlign:'center',padding:'1.5rem',color:'#94a3b8',fontSize:'0.82rem'}}>Loading...</div>
                    : messages.length === 0 ? <div style={{textAlign:'center',padding:'1.5rem',color:'#94a3b8',fontSize:'0.82rem'}}>No messages yet.</div>
                    : messages.map(msg => (
                      <div key={msg.id} style={{display:'flex',flexDirection:'column',alignItems:msg.sender_type==='candidate'?'flex-end':'flex-start'}}>
                        <div style={{maxWidth:'88%',background:msg.sender_type==='candidate'?'#0b1222':'#f1f5f9',color:msg.sender_type==='candidate'?'#fff':'#0b1222',borderRadius:'8px',padding:'0.5rem 0.75rem',fontSize:'0.82rem',lineHeight:1.65}}>
                          {msg.content}
                        </div>
                        <div style={{fontSize:'0.65rem',color:'#94a3b8',marginTop:'0.15rem',padding:'0 0.25rem'}}>
                          {msg.sender_type==='employer'?employer.company_name:'You'} · {new Date(msg.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}
                          {msg.read_at && msg.sender_type==='candidate' && ' · Read'}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div style={{display:'flex',gap:'0.5rem'}}>
                    <textarea value={msgText} onChange={e=>setMsgText(e.target.value)} rows={2}
                      placeholder="Write a professional message..."
                      style={{flex:1,padding:'0.5rem 0.75rem',border:'1px solid #e2e8f0',borderRadius:'7px',fontSize:'0.82rem',fontFamily:'inherit',resize:'none'}}/>
                    <button onClick={sendMsg} disabled={msgSending||!msgText.trim()}
                      style={{padding:'0.5rem 1rem',background:'#0b1222',color:'#fff',border:'none',borderRadius:'7px',fontSize:'0.82rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',opacity:msgText.trim()?1:0.5,alignSelf:'flex-end'}}>
                      {msgSending?'...':'Send'}
                    </button>
                  </div>
                </div>
              )}

              {/* Rate employer panel */}
              {isRating && (
                <div style={{borderTop:'1px solid #e2e8f0',background:'#fff',padding:'1rem 1.25rem'}}>
                  {empRatingSaved ? (
                    <div style={{textAlign:'center',padding:'1rem',color:'#15803d',fontWeight:700,fontSize:'0.88rem'}}>Thank you — your feedback helps keep the platform accountable.</div>
                  ) : (
                    <>
                      <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.75rem'}}>Rate your experience with {employer.company_name}</div>
                      {[
                        {key:'role_as_described', label:'The role was accurately described in the job posting', type:'score'},
                        {key:'professional_interview', label:'The interview was conducted professionally', type:'score'},
                        {key:'feedback_given', label:'Feedback was provided after the interview', type:'bool'},
                        {key:'would_recommend', label:'Would you recommend this employer to other officers?', type:'bool'},
                        {key:'overall', label:'Overall experience', type:'score'},
                      ].map(({key,label,type}) => (
                        <div key={key} style={{marginBottom:'0.875rem'}}>
                          <div style={{fontSize:'0.82rem',color:'#334155',marginBottom:'0.35rem',fontWeight:600}}>{label}</div>
                          {type==='bool' ? (
                            <div style={{display:'flex',gap:'0.4rem'}}>
                              {[['Yes',true],['No',false]].map(([lbl,val])=>(
                                <button key={lbl} onClick={()=>setEmpRating(r=>({...r,[key]:val}))}
                                  style={{padding:'0.3rem 1rem',borderRadius:'6px',border:`1px solid ${empRating[key]===val?'#0b1222':'#e2e8f0'}`,background:empRating[key]===val?'#0b1222':'#f8fafc',color:empRating[key]===val?'#fff':'#475569',fontWeight:700,fontSize:'0.78rem',cursor:'pointer',fontFamily:'inherit'}}>
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div style={{display:'flex',gap:'0.3rem'}}>
                              {[1,2,3,4,5].map(n=>(
                                <button key={n} onClick={()=>setEmpRating(r=>({...r,[key]:n}))}
                                  style={{flex:1,padding:'0.4rem',borderRadius:'5px',border:`1px solid ${(empRating[key]||0)>=n?'#1a52a8':'#e2e8f0'}`,background:(empRating[key]||0)>=n?'#eff6ff':'#f8fafc',color:(empRating[key]||0)>=n?'#1a52a8':'#94a3b8',fontWeight:700,fontSize:'0.78rem',cursor:'pointer',fontFamily:'inherit'}}>
                                  {n}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                      <textarea value={empRating.notes} onChange={e=>setEmpRating(r=>({...r,notes:e.target.value}))} rows={2}
                        placeholder="Any additional comments (optional)..."
                        style={{width:'100%',padding:'0.5rem 0.75rem',border:'1px solid #e2e8f0',borderRadius:'7px',fontSize:'0.82rem',fontFamily:'inherit',resize:'vertical',marginBottom:'0.625rem'}}/>
                      <div style={{display:'flex',gap:'0.5rem'}}>
                        <button onClick={submitEmpRating} style={{flex:1,padding:'0.6rem',background:'#0b1222',color:'#fff',border:'none',borderRadius:'7px',fontWeight:700,fontSize:'0.82rem',cursor:'pointer',fontFamily:'inherit'}}>Submit Rating</button>
                        <button onClick={()=>setRatingApp(null)} style={{padding:'0.6rem 1rem',background:'#f8fafc',color:'#475569',border:'1px solid #e2e8f0',borderRadius:'7px',fontWeight:600,fontSize:'0.82rem',cursor:'pointer',fontFamily:'inherit'}}>Cancel</button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div style={{marginTop:'1rem',padding:'0.75rem',background:'#fef9c3',borderRadius:'8px',fontSize:'0.75rem',color:'#854d0e',lineHeight:1.65}}>
        <strong>Professional conduct:</strong> Confirmed interviews are a firm commitment. No-shows without 24 hours notice result in a strike against your profile. Two no-shows result in account suspension.
      </div>
    </div>
  );
}

// ── AVAILABILITY WIDGET ──
// ── Share with a workmate + member offers opt-in ─────────────────────────────
// Sharing uses the phone's own share menu, so we never collect the workmate's
// details. The offers box is off unless the officer ticks it (PECR consent).
const WORKMATE_LINK = 'https://app.uksecurityjobs.co.uk/sign-up?utm_source=workmate&utm_medium=share';

function ShareAndOffersCard({ getToken }) {
  const [copied, setCopied]   = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [offers, setOffers]   = useState(null); // null = not loaded yet
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState('');

  useEffect(() => {
    apiRequest('/api/candidates/me', 'GET', null, getToken)
      .then(d => { if (d.candidate) setOffers(Boolean(d.candidate.member_offers_opt_in)); })
      .catch(() => {});
  }, []);

  const share = async () => {
    gtagEvent('share_with_workmate');
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'UK Security Jobs',
          text: "I'm on UK Security Jobs. It's free for security officers to join.",
          url: WORKMATE_LINK,
        });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return; // they closed the share menu
      }
    }
    try {
      await navigator.clipboard.writeText(WORKMATE_LINK);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setShowLink(true);
    }
  };

  const toggleOffers = async (val) => {
    setSaving(true); setError('');
    try {
      await apiRequest('/api/candidates/me/member-offers', 'PATCH', { opt_in: val }, getToken);
      setOffers(val);
    } catch {
      setError('That did not save. Please try again.');
    }
    setSaving(false);
  };

  return (
    <div className="dash-card" style={{marginBottom:'1.5rem'}}>
      <div style={{fontWeight:800,fontSize:'1rem',color:'#0b1222',marginBottom:'0.35rem'}}>Know another security officer?</div>
      <div style={{fontSize:'0.85rem',color:'#475569',marginBottom:'1rem',lineHeight:1.6}}>Send them the link. It's free for officers to join.</div>
      <button className="btn-next" onClick={share}>{copied ? 'Link copied' : 'Share with a workmate'}</button>
      {showLink && (
        <div style={{marginTop:'0.75rem',fontSize:'0.8rem',color:'#475569',wordBreak:'break-all'}}>Copy this link: {WORKMATE_LINK}</div>
      )}
      {offers !== null && (
        <div style={{marginTop:'1.25rem',paddingTop:'1rem',borderTop:'1px solid #e2e8f0'}}>
          <label htmlFor="member_offers_opt_in" style={{display:'flex',alignItems:'flex-start',gap:'0.6rem',fontSize:'0.88rem',color:'#0b1222',cursor:'pointer',lineHeight:1.5}}>
            <input type="checkbox" id="member_offers_opt_in" checked={offers} disabled={saving}
              onChange={e => toggleOffers(e.target.checked)} style={{marginTop:'3px',width:'16px',height:'16px',flexShrink:0}}/>
            <span><strong>Email me member offers and news</strong><br/>
              <span style={{fontSize:'0.8rem',color:'#64748b'}}>We only send these if you tick the box. You can turn it off here at any time.</span></span>
          </label>
          {error && <div role="alert" style={{marginTop:'0.5rem',fontSize:'0.8rem',color:'#b91c1c'}}>{error}</div>}
        </div>
      )}
    </div>
  );
}

function AvailabilityWidget({ getToken }) {
  const [status, setStatus] = useState('');
  const [availableFrom, setAvailableFrom] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const API = 'https://uksecurityjobs-api.onrender.com';

  useEffect(() => {
    async function load() {
      try {
        const token = await getToken();
        const res = await fetch(`${API}/api/candidates/me`, { headers: { Authorization: `Bearer ${token}` } });
        const data = await res.json();
        if (data.candidate) {
          setStatus(data.candidate.availability_status || 'available');
          setAvailableFrom(data.candidate.available_from || '');
        }
      } catch(e) {}
    }
    load();
  }, []);

  async function save() {
    setSaving(true);
    try {
      const token = await getToken();
      await fetch(`${API}/api/candidates/me/availability`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ availability_status: status, available_from: availableFrom || null })
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch(e) {}
    setSaving(false);
  }

  const statusConfig = {
    available: { label: 'Available now', color: '#15803d', bg: '#f0fdf4', border: '#bbf7d0' },
    available_from: { label: 'Available from date', color: '#854d0e', bg: '#fefce8', border: '#fde68a' },
    not_available: { label: 'Not available', color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' },
  };

  const cfg = statusConfig[status] || statusConfig.available;

  return (
    <div className="dash-card" style={{marginBottom:'1.5rem'}}>
      <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222',marginBottom:'1rem'}}>Availability Status</div>
      <div style={{display:'flex',flexWrap:'wrap',gap:'0.5rem',marginBottom:'1rem'}}>
        {Object.entries(statusConfig).map(([key, cfg]) => (
          <button key={key} onClick={() => setStatus(key)}
            style={{padding:'0.45rem 1rem',borderRadius:'999px',border:`1px solid ${status===key ? cfg.border : '#e2e8f0'}`,background:status===key ? cfg.bg : '#f8fafc',color:status===key ? cfg.color : '#64748b',fontWeight:600,fontSize:'0.82rem',cursor:'pointer',fontFamily:'inherit'}}>
            {cfg.label}
          </button>
        ))}
      </div>
      {status === 'available_from' && (
        <div style={{marginBottom:'1rem'}}>
          <label style={{fontSize:'0.82rem',fontWeight:600,color:'#334155',display:'block',marginBottom:'0.4rem'}}>Available from date</label>
          <input type="date" value={availableFrom} onChange={e=>setAvailableFrom(e.target.value)}
            min={new Date().toISOString().split('T')[0]}
            style={{padding:'0.5rem 0.75rem',borderRadius:'8px',border:'1px solid #e2e8f0',fontSize:'0.88rem',fontFamily:'inherit'}}/>
        </div>
      )}
      <div style={{display:'flex',alignItems:'center',gap:'1rem'}}>
        <button className="btn-next" onClick={save} disabled={saving} style={{padding:'0.5rem 1.5rem',fontSize:'0.85rem'}}>
          {saving ? 'Saving...' : 'Update Status'}
        </button>
        {saved && <span style={{fontSize:'0.82rem',color:'#15803d',fontWeight:600}}>Saved</span>}
      </div>
      <div style={{marginTop:'0.75rem',fontSize:'0.78rem',color:'#64748b',lineHeight:1.6}}>
        Employers can see your availability status. Keep it up to date — candidates marked as available get more views.
      </div>
    </div>
  );
}

// ── TALENT POOL DISCOVERABILITY ──
function DiscoverabilityWidget({ getToken }) {
  const [loading, setLoading]           = useState(true);
  const [saving, setSaving]             = useState(false);
  const [saved, setSaved]               = useState(false);
  const [error, setError]               = useState('');
  const [data, setData]                 = useState(null);
  const [poolEmployers, setPoolEmployers] = useState([]);
  const [pendingMode, setPendingMode]   = useState(null);
  const [pendingRules, setPendingRules] = useState(null);

  useEffect(() => {
    async function load() {
      try {
        const [disc, employers] = await Promise.all([
          getDiscoverability(getToken),
          getPoolEmployers(),
        ]);
        // enabled:false or a 404 (gate closed) → hide the widget entirely.
        if (!disc || disc.enabled !== true) { setLoading(false); return; }
        setData(disc);
        setPendingMode(disc.discoverable_mode);
        setPendingRules((disc.rules || []).map(r => ({ employer_id: r.employer_id, rule: r.rule })));
        setPoolEmployers(employers || []);
      } catch (e) {
        // 404 from the go-live gate — silently hide the widget.
        if (e.status !== 404) console.error('DiscoverabilityWidget load error:', e);
      }
      setLoading(false);
    }
    load();
  }, []);

  async function handleToggle() {
    if (!data) return;
    setError('');
    setSaving(true);
    try {
      const newValue = !data.discoverable;
      await updateDiscoverability(getToken, {
        discoverable:    newValue,
        wording_version: data.wording_version,
      });
      setData(d => ({ ...d, discoverable: newValue, ...(newValue ? { discoverable_at: new Date().toISOString() } : {}) }));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      if (e.code === 'badge_missing') {
        setError('Your profile must be complete (BS7858 badge) before you can join the talent pool.');
      } else if (e.code === 'wording_version_mismatch') {
        setError('Consent wording has changed. Please reload the page and re-read before opting in.');
      } else {
        setError(e.message || 'Failed to update. Please try again.');
      }
    }
    setSaving(false);
  }

  async function handleModeChange(newMode) {
    if (!data) return;
    const prevMode = pendingMode;
    setPendingMode(newMode);
    setError('');
    setSaving(true);
    try {
      await updateDiscoverability(getToken, { discoverable_mode: newMode });
      setData(d => ({ ...d, discoverable_mode: newMode }));
    } catch (e) {
      setError(e.message || 'Failed to update mode.');
      setPendingMode(prevMode);
    }
    setSaving(false);
  }

  async function handleSaveRules() {
    if (!pendingRules) return;
    setError('');
    setSaving(true);
    try {
      await updateVisibilityRules(getToken, pendingRules);
      setData(d => ({
        ...d,
        rules: pendingRules.map(r => {
          const emp = poolEmployers.find(e => e.id === r.employer_id);
          return { ...r, company_name: emp ? emp.company_name : null };
        }),
      }));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(e.message || 'Failed to save preferences. Please try again.');
    }
    setSaving(false);
  }

  function toggleEmployerRule(employerId, ruleType) {
    setPendingRules(prev => {
      const existing = (prev || []).find(r => r.employer_id === employerId);
      if (existing) {
        if (existing.rule === ruleType) {
          return (prev || []).filter(r => r.employer_id !== employerId);
        }
        return (prev || []).map(r => r.employer_id === employerId ? { ...r, rule: ruleType } : r);
      }
      return [...(prev || []), { employer_id: employerId, rule: ruleType }];
    });
  }

  if (loading) return null;
  if (!data)   return null;

  const mode  = pendingMode !== null ? pendingMode : data.discoverable_mode;
  const rules = pendingRules !== null ? pendingRules : (data.rules || []).map(r => ({ employer_id: r.employer_id, rule: r.rule }));

  // ── State 1: profile incomplete — locked card, no opt-in ─────────────────
  if (!data.profile_complete) {
    return (
      <div className="dash-card" style={{marginBottom:'1.5rem',opacity:0.85}}>
        <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222',marginBottom:'0.5rem'}}>Talent Pool</div>
        <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'8px',padding:'1rem',display:'flex',flexDirection:'column',gap:'0.6rem'}}>
          <div style={{fontSize:'0.82rem',color:'#64748b',lineHeight:1.6}}>
            Complete your BS7858 profile to join the talent pool and be discoverable by verified security employers.
          </div>
          <a href="/profile"
            style={{display:'inline-block',fontSize:'0.82rem',fontWeight:700,color:'#1a52a8',textDecoration:'none'}}>
            Complete your profile →
          </a>
        </div>
      </div>
    );
  }

  // ── State 2: profile complete, not opted in ───────────────────────────────
  if (!data.discoverable) {
    return (
      <div className="dash-card" style={{marginBottom:'1.5rem'}}>
        <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222',marginBottom:'0.75rem'}}>Talent Pool</div>
        <p style={{fontSize:'0.82rem',color:'#64748b',marginBottom:'1rem',lineHeight:1.6,whiteSpace:'pre-line'}}>
          {data.consent_copy}
        </p>

        {poolEmployers.length > 0 && (
          <div style={{marginBottom:'1rem'}}>
            <div style={{fontSize:'0.8rem',fontWeight:600,color:'#334155',marginBottom:'0.4rem'}}>
              Employers currently using the talent pool:
            </div>
            <ul style={{margin:0,paddingLeft:'1.1rem',listStyle:'disc'}}>
              {poolEmployers.map(emp => (
                <li key={emp.id} style={{fontSize:'0.82rem',color:'#0b1222',lineHeight:1.8}}>{emp.company_name}</li>
              ))}
            </ul>
          </div>
        )}

        {error && (
          <div style={{fontSize:'0.82rem',color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:'8px',padding:'0.6rem 0.875rem',marginBottom:'1rem'}}>
            {error}
          </div>
        )}

        <div style={{display:'flex',alignItems:'center',gap:'1rem'}}>
          <button onClick={handleToggle} disabled={saving}
            style={{padding:'0.5rem 1.5rem',borderRadius:'8px',fontFamily:'inherit',fontWeight:700,fontSize:'0.85rem',cursor:saving?'not-allowed':'pointer',border:'none',background:'#1a52a8',color:'#fff'}}>
            {saving ? 'Saving...' : 'Opt in to talent pool'}
          </button>
          {saved && <span style={{fontSize:'0.82rem',color:'#15803d',fontWeight:600}}>Saved</span>}
        </div>
      </div>
    );
  }

  // ── State 3: opted in ─────────────────────────────────────────────────────
  return (
    <div className="dash-card" style={{marginBottom:'1.5rem'}}>
      <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222',marginBottom:'0.5rem'}}>Talent Pool</div>

      <p style={{fontSize:'0.82rem',color:'#64748b',marginBottom:'1rem',lineHeight:1.6,whiteSpace:'pre-line'}}>
        {data.consent_copy}
      </p>

      {error && (
        <div style={{fontSize:'0.82rem',color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:'8px',padding:'0.6rem 0.875rem',marginBottom:'1rem'}}>
          {error}
        </div>
      )}

      {/* Opt-out button */}
      <div style={{display:'flex',alignItems:'center',gap:'1rem',marginBottom:'1rem'}}>
        <button onClick={handleToggle} disabled={saving}
          style={{padding:'0.5rem 1.5rem',borderRadius:'8px',fontFamily:'inherit',fontWeight:700,fontSize:'0.85rem',cursor:saving?'not-allowed':'pointer',border:'none',background:'#15803d',color:'#fff'}}>
          {saving ? 'Saving...' : 'Opted in — click to opt out'}
        </button>
        {saved && <span style={{fontSize:'0.82rem',color:'#15803d',fontWeight:600}}>Saved</span>}
      </div>

      {/* Mode selector */}
      <div style={{marginBottom:'1rem'}}>
        <div style={{fontSize:'0.82rem',fontWeight:600,color:'#334155',marginBottom:'0.5rem'}}>Who can see your profile?</div>
        <div style={{display:'flex',flexWrap:'wrap',gap:'0.5rem'}}>
          {Object.entries(data.mode_labels).map(([key, label]) => (
            <button key={key} onClick={() => handleModeChange(key)} disabled={saving}
              style={{padding:'0.45rem 1rem',borderRadius:'999px',fontFamily:'inherit',fontWeight:600,fontSize:'0.82rem',cursor:saving?'not-allowed':'pointer',border:`1px solid ${mode===key?'#1a52a8':'#e2e8f0'}`,background:mode===key?'#eff6ff':'#f8fafc',color:mode===key?'#1a52a8':'#64748b'}}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Employer rule picker */}
      {poolEmployers.length > 0 && (
        <div style={{marginBottom:'1rem'}}>
          <div style={{fontSize:'0.82rem',fontWeight:600,color:'#334155',marginBottom:'0.5rem'}}>
            {mode === 'all' ? 'Block specific employers:' : 'Choose which employers can see you:'}
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:'0.4rem'}}>
            {poolEmployers.map(emp => {
              const ruleType   = mode === 'all' ? 'block' : 'allow';
              const isSelected = rules.some(r => r.employer_id === emp.id && r.rule === ruleType);
              return (
                <label key={emp.id} style={{display:'flex',alignItems:'center',gap:'0.6rem',fontSize:'0.85rem',cursor:'pointer'}}>
                  <input type="checkbox" checked={isSelected} onChange={() => toggleEmployerRule(emp.id, ruleType)}
                    style={{width:'16px',height:'16px',cursor:'pointer'}}/>
                  <span style={{color:'#0b1222'}}>{emp.company_name}</span>
                </label>
              );
            })}
          </div>
          <div style={{display:'flex',alignItems:'center',gap:'1rem',marginTop:'0.75rem'}}>
            <button className="btn-next" onClick={handleSaveRules} disabled={saving}
              style={{padding:'0.5rem 1.25rem',fontSize:'0.85rem'}}>
              {saving ? 'Saving...' : 'Save preferences'}
            </button>
            {saved && <span style={{fontSize:'0.82rem',color:'#15803d',fontWeight:600}}>Saved</span>}
          </div>
        </div>
      )}

      {data.discoverable_at && (
        <div style={{fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.5rem'}}>
          Opted in: {new Date(data.discoverable_at).toLocaleDateString('en-GB')}
        </div>
      )}
    </div>
  );
}

// ── ACCOUNT DELETION ──
function AccountDeletion({ getToken }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const { signOut } = useClerk();
  const API = 'https://uksecurityjobs-api.onrender.com';

  async function deleteAccount() {
    if (confirm.toLowerCase() !== 'delete my account') {
      setError('Please type exactly: delete my account');
      return;
    }
    setDeleting(true);
    setError('');
    try {
      const token = await getToken();
      const res = await fetch(`${API}/api/candidates/me`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        await signOut();
      } else {
        setError('Deletion failed. Please contact admin@uksecurityjobs.co.uk');
      }
    } catch(e) {
      setError('Deletion failed. Please contact admin@uksecurityjobs.co.uk');
    }
    setDeleting(false);
  }

  return (
    <div className="dash-card" style={{marginTop:'2rem',marginBottom:'1.5rem',borderColor:'#fecaca'}}>
      <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222',marginBottom:'0.5rem'}}>Delete Account</div>
      <p style={{fontSize:'0.82rem',color:'#64748b',marginBottom:'1rem',lineHeight:1.6}}>
        Permanently delete your account and all associated data. This cannot be undone and complies with your right to erasure under UK GDPR.
      </p>
      {!open ? (
        <button onClick={()=>setOpen(true)}
          style={{padding:'0.45rem 1.25rem',borderRadius:'8px',border:'1px solid #fecaca',background:'#fef2f2',color:'#b91c1c',fontWeight:700,fontSize:'0.82rem',cursor:'pointer',fontFamily:'inherit'}}>
          Delete My Account
        </button>
      ) : (
        <div style={{background:'#fef2f2',borderRadius:'10px',padding:'1.25rem',border:'1px solid #fecaca'}}>
          <p style={{fontSize:'0.85rem',fontWeight:700,color:'#7f1d1d',marginBottom:'0.75rem'}}>
            This will permanently delete all your profile data, employment history, address history, SIA licence records and application history.
          </p>
          <p style={{fontSize:'0.82rem',color:'#991b1b',marginBottom:'0.75rem'}}>Type <strong>delete my account</strong> to confirm:</p>
          <input type="text" value={confirm} onChange={e=>setConfirm(e.target.value)}
            placeholder="delete my account"
            style={{width:'100%',padding:'0.5rem 0.75rem',borderRadius:'8px',border:'1px solid #fecaca',fontSize:'0.88rem',marginBottom:'0.75rem',fontFamily:'inherit'}}/>
          {error && <p style={{fontSize:'0.8rem',color:'#b91c1c',marginBottom:'0.75rem'}}>{error}</p>}
          <div style={{display:'flex',gap:'0.75rem'}}>
            <button onClick={deleteAccount} disabled={deleting}
              style={{padding:'0.5rem 1.25rem',borderRadius:'8px',background:'#b91c1c',color:'#fff',fontWeight:700,fontSize:'0.82rem',border:'none',cursor:'pointer',fontFamily:'inherit'}}>
              {deleting ? 'Deleting...' : 'Permanently Delete'}
            </button>
            <button onClick={()=>{setOpen(false);setConfirm('');setError('');}}
              style={{padding:'0.5rem 1.25rem',borderRadius:'8px',border:'1px solid #e2e8f0',background:'#f8fafc',color:'#64748b',fontWeight:600,fontSize:'0.82rem',cursor:'pointer',fontFamily:'inherit'}}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── CANDIDATE INVITATIONS WIDGET ──
// Shows pending talent pool invitations. Hidden when there are none.
function CandidateInvitations({ getToken }) {
  const [pending, setPending] = React.useState([]);
  const [loaded, setLoaded] = React.useState(false);

  React.useEffect(() => {
    async function load() {
      try {
        const data = await getCandidateInvites(getToken);
        setPending((data.invites || []).filter(i => i.status === 'invited'));
      } catch(e) {
        if (e.status !== 404) console.error('CandidateInvitations load error:', e);
      }
      setLoaded(true);
    }
    load();
  }, []);

  if (!loaded || pending.length === 0) return null;

  return (
    <div className="dash-card" style={{borderLeft:'3px solid #1a52a8'}}>
      <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222',marginBottom:'1rem'}}>
        Talent Pool {pending.length === 1 ? 'Invitation' : 'Invitations'} ({pending.length})
      </div>
      <div style={{display:'flex',flexDirection:'column',gap:'0.75rem'}}>
        {pending.map(inv => (
          <div key={inv.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'1rem',flexWrap:'wrap'}}>
            <div>
              <div style={{fontWeight:600,fontSize:'0.9rem',color:'#0b1222'}}>{inv.employer_name || 'An employer'}</div>
              <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.1rem'}}>
                Invited {new Date(inv.invited_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}
              </div>
            </div>
            <a href={`/invite/${inv.token}`}
              style={{padding:'0.4rem 1rem',borderRadius:'8px',background:'#1a52a8',color:'#fff',fontSize:'0.78rem',fontWeight:700,textDecoration:'none',flexShrink:0}}>
              View Invite
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}

function PoolMemberCard({ getToken }) {
  const [memberships, setMemberships] = React.useState([]);
  const [loaded, setLoaded] = React.useState(false);
  const [leaving, setLeaving] = React.useState(null);
  const [confirmLeave, setConfirmLeave] = React.useState(null);

  React.useEffect(() => {
    async function load() {
      try {
        const data = await getPoolMemberships(getToken);
        setMemberships(data.memberships || []);
      } catch(e) {
        if (e.status !== 404) console.error('PoolMemberCard load error:', e);
      }
      setLoaded(true);
    }
    load();
  }, []);

  if (!loaded || memberships.length === 0) return null;

  const handleLeave = async (employerId) => {
    setLeaving(employerId);
    try {
      await leavePool(getToken, employerId);
      setMemberships(prev => prev.filter(m => m.employer_id !== employerId));
    } catch(e) {
      alert(e.message || 'Failed to leave pool');
    }
    setLeaving(null);
    setConfirmLeave(null);
  };

  return (
    <>
      {memberships.map(m => (
        <div key={m.id} className="dash-card" style={{borderLeft:`3px solid ${m.status === 'paused' ? '#f59e0b' : '#15803d'}`}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'1rem',flexWrap:'wrap'}}>
            <div>
              <div style={{fontWeight:700,fontSize:'0.95rem',color:'#0b1222'}}>
                You're in {m.employer_name || 'an employer'}'s talent pool
              </div>
              <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.1rem'}}>
                Joined {new Date(m.joined_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}
              </div>
              {m.status === 'paused' && m.paused_reason === 'licence_expired' && (
                <div style={{fontSize:'0.78rem',color:'#92400e',background:'#fef9c3',borderRadius:'6px',padding:'0.35rem 0.6rem',marginTop:'0.4rem'}}>
                  <div style={{fontWeight:700}}>Paused — your SIA licence has expired</div>
                  <div style={{marginTop:'0.2rem'}}>
                    You won't receive shift callouts until it's renewed. Add your new licence to your profile and we'll verify it, then your membership reactivates automatically.
                  </div>
                </div>
              )}
            </div>
            {confirmLeave === m.employer_id ? (
              <div style={{display:'flex',gap:'0.5rem',alignItems:'center',flexWrap:'wrap'}}>
                <span style={{fontSize:'0.78rem',color:'#64748b'}}>Are you sure? You won't be re-invited.</span>
                <button onClick={() => handleLeave(m.employer_id)} disabled={leaving === m.employer_id}
                  style={{padding:'0.35rem 0.85rem',borderRadius:'8px',background:'#dc2626',color:'#fff',border:'none',fontSize:'0.78rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',opacity:leaving===m.employer_id?0.7:1}}>
                  {leaving === m.employer_id ? 'Leaving...' : 'Yes, leave'}
                </button>
                <button onClick={() => setConfirmLeave(null)}
                  style={{padding:'0.35rem 0.85rem',borderRadius:'8px',background:'#f1f5f9',color:'#475569',border:'none',fontSize:'0.78rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                  Cancel
                </button>
              </div>
            ) : (
              <button onClick={() => setConfirmLeave(m.employer_id)}
                style={{padding:'0.35rem 0.85rem',borderRadius:'8px',background:'#f1f5f9',color:'#475569',border:'1px solid #e2e8f0',fontSize:'0.78rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                Leave pool
              </button>
            )}
          </div>
        </div>
      ))}
    </>
  );
}

function Dashboard() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [fact] = React.useState(() => industryFacts[Math.floor(Math.random() * industryFacts.length)]);
  const [profileData, setProfileData] = React.useState(null);
  const [profileLoading, setProfileLoading] = React.useState(true);
  const [accountChecked, setAccountChecked] = React.useState(false);
  const [gdprConsent, setGdprConsent] = React.useState(true);
  const [gdprModal, setGdprModal] = React.useState(false);
  const [gdprSaving, setGdprSaving] = React.useState(false);

  React.useEffect(() => {
    async function load() {
      try {
        const emp = await apiRequest('/api/employers/me', 'GET', null, getToken);
        if (emp && emp.employer) { setAccountChecked(true); setProfileLoading(false); navigate('/employer', { replace: true }); return; }
        setAccountChecked(true);
        const me = await apiRequest('/api/candidates/me', 'GET', null, getToken);
        if (!me.candidate?.gdpr_consent) setGdprConsent(false);
        const full = await apiRequest('/api/candidates/me/full', 'GET', null, getToken);
        setProfileData({
          licences: full.licences || [],
          personal: full.personal || null,
          employment: full.employment || [],
          addresses: full.addresses || [],
          driving: full.driving || null,
          sectors: full.sectors || null,
          qualifications: full.qualifications || null,
          background: full.background || null,
        });
      } catch(err) {
        console.error('Dashboard load error:', err);
        setAccountChecked(true);
        setProfileData({ licences:[], personal:null, employment:[], addresses:[], driving:null, sectors:null, qualifications:null, background:null });
      }
      setProfileLoading(false);
    }
    load();
  }, []);

  const sections = [
    { name:'SIA Licence', short:'SIA', complete: profileData?.licences?.[0]?.verified === true, pending: !!profileData?.licences?.[0] && !profileData?.licences?.[0]?.verified, started: !!profileData?.licences?.[0] },
    { name:'Personal Details', short:'Name', complete: !!(profileData?.personal?.phone || profileData?.personal?.first_name), started: !!profileData?.personal },
    { name:'Driving & Transport', short:'Drive', complete: !!profileData?.driving, started: !!profileData?.driving },
    { name:'Sectors & Availability', short:'Work', complete: !!(profileData?.sectors?.sectors?.length || profileData?.sectors?.preferred_shift), started: !!profileData?.sectors },
    { name:'Qualifications', short:'Quals', complete: !!profileData?.qualifications, started: !!profileData?.qualifications },
    { name:'Professional Background', short:'Background', complete: !!profileData?.background, started: !!profileData?.background },
    { name:'Work History', short:'Work H', complete: profileData?.employment?.length > 0, started: !!profileData?.employment?.length },
    { name:'Address History', short:'Addr', complete: profileData?.addresses?.length > 0, started: !!profileData?.addresses?.length },
  ];

  const completed = sections.filter(s => s.complete).length;
  const total = sections.length;
  const pct = Math.round((completed / total) * 100);
  const scoreLabel = !sections[0].complete ? 'Add your SIA licence to start applying' : pct === 100 ? 'BS7858 Ready — shown first by employers' : 'Keep going — complete every section to earn the BS7858 Ready badge';
  const scoreColor = !sections[0].complete ? '#1a52a8' : pct === 100 ? '#10b981' : '#f59e0b';

  if (!accountChecked) return <div className="page" style={{background:'var(--off)'}}><Nav/></div>;

  return (
    <div className="page" style={{background:'var(--off)'}}>
      <Nav/>
      <div className="dashboard">
        {/* GDPR re-consent banner */}
        {!gdprConsent && (
          <div style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:'10px',padding:'1rem 1.25rem',marginBottom:'1rem',display:'flex',alignItems:'center',justifyContent:'space-between',gap:'1rem',flexWrap:'wrap'}}>
            <div style={{fontSize:'0.88rem',color:'#991b1b',fontWeight:600,lineHeight:1.6}}>
              We need your consent to process your data under UK GDPR.
            </div>
            <button onClick={()=>setGdprModal(true)} style={{background:'#1a52a8',color:'#fff',border:'none',borderRadius:'8px',padding:'0.6rem 1.25rem',fontSize:'0.85rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap'}}>
              Review and accept
            </button>
          </div>
        )}

        {/* GDPR consent modal */}
        {gdprModal && (
          <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:1000,display:'flex',alignItems:'center',justifyContent:'center',padding:'1rem'}}>
            <div style={{background:'#fff',borderRadius:'16px',padding:'2rem',width:'100%',maxWidth:'520px',maxHeight:'80vh',overflow:'auto'}}>
              <div style={{fontWeight:800,fontSize:'1.05rem',color:'#0b1222',marginBottom:'0.75rem'}}>UK GDPR Consent</div>
              <div style={{fontSize:'0.85rem',color:'#374151',lineHeight:1.7,marginBottom:'1.25rem'}}>
                I agree to the <a href="https://www.uksecurityjobs.co.uk/privacy" target="_blank" rel="noopener noreferrer" style={{color:'#1a52a8',fontWeight:600}}>Privacy Policy</a> and consent to UKSecurityJobs storing my personal data securely for the purpose of matching me with security employment opportunities. I understand I can withdraw consent at any time.
              </div>
              <div style={{display:'flex',gap:'0.75rem'}}>
                <button disabled={gdprSaving} onClick={async()=>{
                  setGdprSaving(true);
                  try {
                    await apiRequest('/api/candidates/me/gdpr', 'PATCH', { gdpr_consent: true }, getToken);
                    setGdprConsent(true);
                    setGdprModal(false);
                  } catch(err) {
                    console.error('GDPR consent failed:', err);
                    alert('Failed to save consent. Please try again.');
                  }
                  setGdprSaving(false);
                }} style={{flex:2,padding:'0.75rem',borderRadius:'8px',background:'#1a52a8',color:'#fff',fontWeight:700,fontSize:'0.88rem',border:'none',cursor:'pointer',fontFamily:'inherit'}}>
                  {gdprSaving ? 'Saving...' : 'I consent'}
                </button>
                <button onClick={()=>setGdprModal(false)} style={{flex:1,padding:'0.75rem',borderRadius:'8px',background:'#f8fafc',color:'#475569',fontWeight:600,fontSize:'0.88rem',border:'1px solid #e2e8f0',cursor:'pointer',fontFamily:'inherit'}}>
                  Later
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="dash-header">
          <div className="dash-greeting">Welcome{!profileLoading && !profileData?.personal?.first_name ? `, ${user?.firstName || 'Officer'}` : `, ${profileData?.personal?.first_name || user?.firstName || 'Officer'}`}</div>
          <div className="dash-sub">{!sections[0].complete ? 'Add your SIA licence to start applying for roles.' : 'Complete your full profile to earn the BS7858 Ready badge — badged candidates are seen first and can join the talent pool.'}</div>
        </div>

        {/* MY SHIFTS LINK */}
        <div style={{marginBottom:'1rem'}}>
          <button onClick={()=>navigate('/shifts')}
            style={{width:'100%',padding:'0.85rem 1.25rem',borderRadius:10,background:'#0b1222',color:'#fff',fontWeight:700,fontSize:'0.92rem',border:'none',cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
            <span style={{display:'flex',alignItems:'center',gap:'0.5rem'}}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round">
                <rect x="3" y="4" width="18" height="18" rx="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
              My Shifts
            </span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>

        {/* QUICK CTA — shown when SIA licence not yet verified */}
        {!profileLoading && !sections[0].complete && (
          <div className="dash-card" style={{marginBottom:'1.5rem',background:'#1a52a8',border:'none'}}>
            <div style={{fontWeight:800,fontSize:'1rem',color:'#fff',marginBottom:'0.35rem'}}>Start applying in two minutes</div>
            <div style={{fontSize:'0.85rem',color:'rgba(255,255,255,0.75)',marginBottom:'1rem',lineHeight:1.6}}>Add your SIA licence to start. Complete your profile to join the talent pool — and let employers come to you.</div>
            <button className="btn-next" style={{background:'#fff',color:'#1a52a8',whiteSpace:'nowrap'}} onClick={()=>navigate('/profile')}>
              Add my SIA licence &#8250;
            </button>
          </div>
        )}

        {/* PREPARATION GUIDE — collapsed, shown when profile incomplete or loading */}
        {(profileLoading || pct < 100) && (
          <details style={{marginBottom:'1.5rem'}}>
            <summary style={{cursor:'pointer',fontWeight:700,fontSize:'0.88rem',color:'#475569',padding:'0.75rem 1rem',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'10px',listStyle:'none',display:'flex',alignItems:'center',gap:'0.5rem'}}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="6 9 12 15 18 9"/></svg>
              Going for the BS7858 Ready badge? See what you'll need
            </summary>
            <div className="dash-card" style={{marginTop:'0.5rem',background:'#f0f9ff',border:'1px solid #bae6fd',borderRadius:'10px'}}>
            <div style={{fontWeight:700,fontSize:'0.95rem',color:'#0b1222',marginBottom:'0.75rem',display:'flex',alignItems:'center',gap:'0.5rem'}}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12" y2="16.5"/></svg>
              Before you start — have these to hand
            </div>

            {/* BS7858 No Shortcuts Warning */}
            <div style={{background:'#fff7ed',border:'1px solid #fed7aa',borderRadius:'10px',padding:'1rem',marginBottom:'1rem'}}>
              <div style={{fontWeight:700,fontSize:'0.88rem',color:'#9a3412',marginBottom:'0.4rem',display:'flex',alignItems:'center',gap:'0.5rem'}}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#c2410c" strokeWidth="2" strokeLinecap="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                There are no shortcuts on this platform
              </div>
              <div style={{fontSize:'0.82rem',color:'#7c2d12',lineHeight:1.7}}>
                Many security companies carry out BS7858 vetting before you start work. They check your identity, addresses and work history going back five years, and ask about any gaps. Fill in every section fully and honestly, and you'll be ready when they ask.
              </div>
            </div>

            {/* How your profile becomes your CV */}
            <div style={{background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:'10px',padding:'1rem',marginBottom:'1rem'}}>
              <div style={{fontWeight:700,fontSize:'0.88rem',color:'#14532d',marginBottom:'0.4rem',display:'flex',alignItems:'center',gap:'0.5rem'}}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#15803d" strokeWidth="2" strokeLinecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                Your profile is your CV — built once, used everywhere
              </div>
              <div style={{fontSize:'0.82rem',color:'#166534',lineHeight:1.7}}>
                When you apply for a role on UKSecurityJobs, you do not send a CV. You share your verified profile. Every employer sees the same structured information — your licences, work history, qualifications and references — presented professionally and consistently. No blank boxes, no missing dates, no unexplained gaps. Employers know exactly who they are interviewing before they pick up the phone.<br/><br/>
                <strong>That is why we are selective.</strong> We are not interested in volume. We are here for professionals who take their career seriously.
              </div>
            </div>

            <div style={{fontSize:'0.82rem',color:'#334155',marginBottom:'1rem',lineHeight:'1.6'}}>
              Your profile is used for BS7858 vetting. The more accurate and complete it is, the faster you get hired. Take your time — rushing causes errors that delay the process.
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(220px,1fr))',gap:'0.75rem'}}>
              {[
                { svg:<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="1.8" strokeLinecap="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>, title:'SIA Licence', desc:"Your 16-digit licence number and expiry date. Check it's registered to your current address." },
                { svg:<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="1.8" strokeLinecap="round"><rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>, title:'Driving Licence', desc:'Licence number, type and any endorsement codes. Check your address is up to date with DVLA.' },
                { svg:<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="1.8" strokeLinecap="round"><path d="M12 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/><path d="M2 22c0-5.523 4.477-10 10-10s10 4.477 10 10"/></svg>, title:'Right to Work Documents', desc:'Passport, biometric residence permit or share code. Your employer will verify these directly with you.' },
                { svg:<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="1.8" strokeLinecap="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/></svg>, title:'5 Years Address History', desc:"Every address you've lived at for the last 5 years. Exact move-in and move-out dates." },
                { svg:<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="1.8" strokeLinecap="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>, title:'5 Years Work History', desc:'Every employer for the last 5 years including self-employment and gaps. HR contact details for each.' },
                { svg:<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="1.8" strokeLinecap="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.62 1h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 8.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>, title:'Reference Contacts', desc:'Name, direct phone and email for a manager or HR contact at each employer.' },
                { svg:<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="1.8" strokeLinecap="round"><path d="M22 10v6M2 10l10-7 10 7"/><path d="M6 10v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-8"/></svg>, title:'Qualifications', desc:'First aid certificates, SIA trainer status, security clearance, any additional licences.' },
                { svg:<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="1.8" strokeLinecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>, title:'Proof of Address Documents', desc:'Bank statement or utility bill no older than 3 months. Council tax letter from current year.' },
              ].map((item,i) => (
                <div key={i} style={{background:'#fff',borderRadius:'8px',padding:'0.875rem',border:'1px solid #e0f2fe'}}>
                  <div style={{marginBottom:'0.5rem',display:'flex',alignItems:'center',justifyContent:'center',width:'36px',height:'36px',borderRadius:'8px',background:'#eff6ff'}}>{item.svg}</div>
                  <div style={{fontWeight:700,fontSize:'0.82rem',color:'#0b1222',marginBottom:'0.2rem'}}>{item.title}</div>
                  <div style={{fontSize:'0.75rem',color:'#64748b',lineHeight:'1.5'}}>{item.desc}</div>
                </div>
              ))}
            </div>
            <div style={{marginTop:'1rem',padding:'0.75rem 1rem',background:'#fff',borderRadius:'8px',border:'1px solid #bae6fd',fontSize:'0.8rem',color:'#0369a1'}}>
              <strong>Important:</strong> Your profile cannot go live until it is complete and your SIA licence is verified. A complete profile typically takes 20–30 minutes. You can save your progress and return at any time.
            </div>
            </div>
          </details>
        )}

        {/* PROGRESS + CTA */}
        <div className="dash-card" style={{marginBottom:'1.5rem'}}>
          <div className="dash-card-top">
            <div>
              <div className="dash-progress-label">Your Profile Progress</div>
              <div className="dash-progress-status" style={{color:scoreColor}}>{scoreLabel}</div>
            </div>
            <button className="btn-next" style={{whiteSpace:'nowrap'}} onClick={()=>navigate('/profile')}>
              Continue Profile ›
            </button>
          </div>
          <ProgressRings sections={sections}/>
          <div style={{display:'flex',flexWrap:'wrap',gap:'0.5rem',marginTop:'1rem'}}>
            {sections.map((s,i) => (
              <span key={i}
                style={{fontSize:'0.72rem',padding:'0.3rem 0.75rem',borderRadius:'999px',border:'1px solid #e2e8f0',background: s.complete?'#f0fdf4':s.pending?'#fef9c3':'#f8fafc',color:s.complete?'#15803d':s.pending?'#854d0e':'#94a3b8',fontWeight:600}}>
                {s.complete ? '✓ ' : s.pending ? '⏳ ' : '○ '}{s.name}
              </span>
            ))}
          </div>
          <div style={{marginTop:'0.75rem',fontSize:'0.78rem',color:'#64748b'}}>
            Click <strong>Continue Profile</strong> above to edit any section.
          </div>
        </div>

        {/* MY APPLICATIONS */}
        <CandidateApplications getToken={getToken}/>

        {/* SHARE + MEMBER OFFERS */}
        <ShareAndOffersCard getToken={getToken}/>

        {/* AVAILABILITY STATUS */}
        <AvailabilityWidget getToken={getToken}/>

        {/* TALENT POOL */}
        <DiscoverabilityWidget getToken={getToken}/>
        <CandidateInvitations getToken={getToken}/>
        <PoolMemberCard getToken={getToken}/>

        {/* ACCOUNT DELETION */}
        <AccountDeletion getToken={getToken}/>

        {/* SUBTLE FACT */}
        <div className="dash-fact-subtle">
          <div className="dash-fact-inner">
            <span className="dash-fact-label">Did you know?</span>
            <span className="dash-fact-title">{fact.title}</span>
            <span className="dash-fact-txt">{fact.fact}</span>
            <span className="dash-fact-why"><strong>Why this matters to you —</strong> {fact.why}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── AUTH PAGES ──
// Where officers heard about us. Counted as weekly totals only, never against a person.
const SIGNUP_SOURCES = [
  ['google', 'Google search'], ['facebook', 'Facebook'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'],
  ['indeed', 'Indeed'], ['workmate', 'A workmate'], ['training_centre', 'My training centre'],
  ['employer', 'A security company'], ['email', 'An email'], ['other', 'Somewhere else'],
];

function SignUpPage() {
  const [step, setStep] = useState(1);
  // Pre-populate from early access page if they came from there
  const urlParams = new URLSearchParams(window.location.search);
  const [form, setForm] = useState({
    firstName: urlParams.get('first_name') || sessionStorage.getItem('signup_first') || '',
    lastName: urlParams.get('last_name') || sessionStorage.getItem('signup_last') || '',
    email: urlParams.get('email') || sessionStorage.getItem('signup_email') || '',
    password: '',
    gdprConsent: false,
    // A tagged link (such as the workmate one) fills this in; the officer can change it.
    source: SIGNUP_SOURCES.some(([v]) => v === urlParams.get('utm_source')) ? urlParams.get('utm_source') : ''
  });
  // Clear session storage once used
  React.useEffect(() => {
    sessionStorage.removeItem('signup_first');
    sessionStorage.removeItem('signup_last');
    sessionStorage.removeItem('signup_email');
  }, []);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { signUp, setActive } = useSignUp();
  const { getToken } = useAuth();
  const navigate = useNavigate();

  const handleRegister = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    if (!form.gdprConsent) { setError('You must agree to the privacy policy to continue.'); setLoading(false); return; }
    try {
      await signUp.create({
        firstName: form.firstName, lastName: form.lastName,
        emailAddress: form.email, password: form.password,
      });
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setStep(2);
    } catch(err) { setError(authErrorText(err, 'Something went wrong. Please try again.')); }
    setLoading(false);
  };

  const handleVerify = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      const result = await signUp.attemptEmailAddressVerification({ code });
      await setActive({ session: result.createdSessionId });
      try {
        const token = await getToken();
        const res = await fetch('https://uksecurityjobs-api.onrender.com/api/candidates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ email: form.email, gdpr_consent: true, source: form.source })
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          console.error('API create failed:', res.status, body);
          setError('Account created but profile setup failed. Please try signing in.');
          setLoading(false);
          return;
        }
        const body = await res.json().catch(() => ({}));
        // Fire conversion events only when the API confirms a new row was created.
        if (body?.created === true) {
          if (typeof window.fbq === 'function') window.fbq('track', 'CompleteRegistration');
          gtagEvent('sign_up_candidate');
        }
        if ((body?.candidate?.profile_step ?? 0) === 0) {
          navigate('/profile');
          setLoading(false);
          return;
        }
      } catch(apiErr) {
        console.error('API create failed:', apiErr);
        setError('Account created but profile setup failed. Please try signing in.');
        setLoading(false);
        return;
      }
      navigate('/dashboard');
    } catch(err) { setError(authErrorText(err, 'Invalid code. Please try again.')); }
    setLoading(false);
  };

  return (
    <div className="page">
      <Nav/>
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-logo"><Logo/></div>
          {step === 1 ? <>
            <div className="auth-title">Create your profile</div>
            <div className="auth-sub">Free for SIA-licensed security officers. Have your SIA licence number ready — it takes two minutes to start applying.</div>
            <form className="auth-form" onSubmit={handleRegister}>
              {error && <div className="auth-error">{error}</div>}
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.75rem'}}>
                <div className="field"><label className="field-label">First Name</label><input className="f-input" type="text" required value={form.firstName} onChange={e=>setForm({...form,firstName:e.target.value})} placeholder="John"/></div>
                <div className="field"><label className="field-label">Last Name</label><input className="f-input" type="text" required value={form.lastName} onChange={e=>setForm({...form,lastName:e.target.value})} placeholder="Smith"/></div>
              </div>
              <div className="field"><label className="field-label">Email Address</label><input className="f-input" type="email" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="your@email.com"/></div>
              <div className="field"><label className="field-label">Password</label><input className="f-input" type="password" required value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder="Min. 8 characters"/><div style={{fontSize:'0.75rem',color:'#64748b',marginTop:'0.35rem'}}>{PASSWORD_HINT}</div></div>
              <div className="field"><label className="field-label" htmlFor="signup_source">How did you hear about us? (optional)</label>
                <select id="signup_source" className="f-input" value={form.source} onChange={e=>setForm({...form,source:e.target.value})}>
                  <option value="">Choose one</option>
                  {SIGNUP_SOURCES.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div className="field" style={{marginTop:'0.5rem'}}>
                <div style={{background:'#f0f9ff',border: form.gdprConsent ? '1.5px solid #1a52a8' : '1.5px solid #bae6fd',borderRadius:'8px',padding:'0.875rem',display:'flex',alignItems:'flex-start',gap:'0.75rem',cursor:'pointer'}} onClick={()=>setForm({...form,gdprConsent:!form.gdprConsent})}>
                  <div style={{width:'20px',height:'20px',flexShrink:0,marginTop:'1px',border:'2px solid',borderColor:form.gdprConsent?'#1a52a8':'#94a3b8',borderRadius:'4px',background:form.gdprConsent?'#1a52a8':'#fff',display:'flex',alignItems:'center',justifyContent:'center'}}>
                    {form.gdprConsent && <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                  </div>
                  <span style={{fontSize:'0.85rem',color:'#374151',lineHeight:'1.5'}}>I agree to the <a href="https://www.uksecurityjobs.co.uk/privacy" target="_blank" rel="noopener noreferrer" style={{color:'#1a52a8',fontWeight:600}} onClick={e=>e.stopPropagation()}>Privacy Policy</a> and consent to UKSecurityJobs storing my personal data securely for the purpose of matching me with security employment opportunities. I understand I can withdraw consent at any time.</span>
                </div>
                {!form.gdprConsent && <div style={{fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.4rem',paddingLeft:'0.25rem'}}>You must tick this box to continue.</div>}
              </div>
              <button className="btn-full" type="button" disabled={loading || !form.gdprConsent} onClick={handleRegister} style={{opacity: form.gdprConsent ? 1 : 0.5, marginTop:'0.5rem'}}>{loading?'Creating account...':'Create My Profile →'}</button>
            </form>
            <div className="auth-footer">Already registered? <a href="/sign-in">Sign in</a></div>
          </> : <>
            <div className="auth-title">Verify your email</div>
            <div className="auth-sub">We sent a 6-digit code to {form.email}</div>
            <form className="auth-form" onSubmit={handleVerify}>
              {error && <div className="auth-error">{error}</div>}
              <div className="field"><label className="field-label">Verification Code</label><input className="f-input" type="text" required value={code} onChange={e=>setCode(e.target.value)} placeholder="000000" style={{textAlign:'center',fontSize:'1.5rem',letterSpacing:'0.4em'}} maxLength={6}/></div>
              <button className="btn-full" type="submit" disabled={loading}>{loading?'Verifying...':'Verify & Continue →'}</button>
            </form>
          </>}
        </div>
      </div>
    </div>
  );
}

function SignInPage() {
  const { isSignedIn } = useUser();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({ email:'', password:'' });
  const [step, setStep] = useState(1);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { signIn, setActive, isLoaded } = useSignIn();

  // Single source of truth: navigate only when Clerk confirms signed in.
  // Honour ?redirect= if it is a safe relative path (starts with /).
  React.useEffect(() => {
    if (isSignedIn) {
      const redirect = searchParams.get('redirect');
      const safeRedirect = redirect && redirect.startsWith('/') && !redirect.startsWith('//') && !redirect.startsWith('/\\');
      navigate(safeRedirect ? redirect : '/dashboard', { replace: true });
    }
  }, [isSignedIn, navigate, searchParams]);

  const handleSignIn = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    if (!isLoaded) { setLoading(false); return; }
    try {
      const result = await signIn.create({ identifier: form.email, password: form.password });
      if (result.status === 'complete') {
        await setActive({ session: result.createdSessionId });
      } else if (result.status === 'needs_second_factor') {
        await signIn.prepareSecondFactor({ strategy: 'email_code' });
        setStep(2);
      } else {
        setError(SIGN_IN_RESET_MESSAGE);
      }
    } catch(err) {
      setError(authErrorText(err, 'Invalid email or password.', { signingIn: true }));
    }
    setLoading(false);
  };

  const handleVerify = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      const result = await signIn.attemptSecondFactor({ strategy: 'email_code', code });
      await setActive({ session: result.createdSessionId });
    } catch(err) {
      setError(authErrorText(err, 'Invalid code. Please try again.'));
      setLoading(false);
    }
  };

  return (
    <div className="page">
      <Nav/>
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-logo"><Logo/></div>
          {step === 1 ? <>
            <div className="auth-title">Welcome back</div>
            <div className="auth-sub">Sign in to your UK Security Jobs account</div>
            <form className="auth-form" onSubmit={handleSignIn}>
              {error && <div className="auth-error">{error}</div>}
              <div className="field"><label className="field-label" htmlFor="signin-email">Email Address</label><input id="signin-email" name="email" className="f-input" type="email" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="your@email.com"/></div>
              <div className="field"><label className="field-label" htmlFor="signin-password">Password</label><input id="signin-password" name="password" className="f-input" type="password" required value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder="Your password"/></div>
              <div style={{textAlign:'right',marginBottom:'0.5rem'}}><a href="/forgot-password" style={{fontSize:'0.82rem',color:'var(--blue)'}}>Forgot password?</a></div>
              <button className="btn-full" type="submit" disabled={loading || !isLoaded}>{loading?'Signing in...':'Sign In →'}</button>
            </form>
            <div className="auth-footer">Not registered? <a href="/sign-up">Create your profile</a></div>
            <div style={{marginTop:'1rem',paddingTop:'1rem',borderTop:'1px solid #f1f5f9',textAlign:'center',fontSize:'0.82rem',color:'#64748b'}}>
              Registering a security company? <a href="/employer/sign-up" style={{color:'#1a52a8',fontWeight:600}}>Employer sign-up →</a>
            </div>
          </> : <>
            <div className="auth-title">Check your email</div>
            <div className="auth-sub">We sent a verification code to {form.email}</div>
            <form className="auth-form" onSubmit={handleVerify}>
              {error && <div className="auth-error">{error}</div>}
              <div className="field"><label className="field-label" htmlFor="signin-code">Verification Code</label><input id="signin-code" name="code" className="f-input" type="text" required value={code} onChange={e=>setCode(e.target.value)} placeholder="000000" style={{textAlign:'center',fontSize:'1.5rem',letterSpacing:'0.4em'}} maxLength={6}/></div>
              <button className="btn-full" type="submit" disabled={loading}>{loading?'Verifying...':'Verify & Sign In →'}</button>
            </form>
          </>}
        </div>
      </div>
    </div>
  );
}

// ── EMPLOYER SIGN-UP PAGE ──
function EmployerSignUpPage() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ email:'', password:'', firstName:'', lastName:'' });
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { signUp, setActive } = useSignUp();
  const navigate = useNavigate();

  const handleSignUp = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      await signUp.create({
        firstName: form.firstName, lastName: form.lastName,
        emailAddress: form.email, password: form.password
      });
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setStep(2);
    } catch(err) { setError(authErrorText(err, 'Something went wrong.')); }
    setLoading(false);
  };

  const handleVerify = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      const result = await signUp.attemptEmailAddressVerification({ code });
      await setActive({ session: result.createdSessionId });
      navigate('/employer');
    } catch(err) { setError(authErrorText(err, 'Invalid code.')); }
    setLoading(false);
  };

  return (
    <div className="page">
      <Nav/>
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-logo"><Logo/></div>
          {step === 1 ? <>
            <div className="auth-title">Register your company</div>
            <div className="auth-sub">Post verified security jobs to SIA-licensed candidates</div>
            <form className="auth-form" onSubmit={handleSignUp}>
              {error && <div className="auth-error">{error}</div>}
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.75rem'}}>
                <div className="field"><label className="field-label">First Name</label><input className="f-input" type="text" required value={form.firstName} onChange={e=>setForm({...form,firstName:e.target.value})} placeholder="Jane"/></div>
                <div className="field"><label className="field-label">Last Name</label><input className="f-input" type="text" required value={form.lastName} onChange={e=>setForm({...form,lastName:e.target.value})} placeholder="Smith"/></div>
              </div>
              <div className="field"><label className="field-label">Work Email</label><input className="f-input" type="email" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="you@company.com"/></div>
              <div className="field"><label className="field-label">Password</label><input className="f-input" type="password" required value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder="Min. 8 characters"/><div style={{fontSize:'0.75rem',color:'#64748b',marginTop:'0.35rem'}}>{PASSWORD_HINT}</div></div>
              <button className="btn-full" type="submit" disabled={loading}>{loading?'Creating account...':'Create Employer Account →'}</button>
            </form>
            <div className="auth-footer">Already registered? <a href="/sign-in">Sign in</a></div>
            <div style={{marginTop:'1rem',paddingTop:'1rem',borderTop:'1px solid #e2e8f0',fontSize:'0.75rem',color:'#64748b',lineHeight:1.6,textAlign:'center'}}>UKSecurityJobs is run by Digital Software Group Ltd. Its director also runs Risk Secured Ltd, a security company that uses this site.</div>
          </> : <>
            <div className="auth-title">Verify your email</div>
            <div className="auth-sub">We sent a 6-digit code to {form.email}</div>
            <form className="auth-form" onSubmit={handleVerify}>
              {error && <div className="auth-error">{error}</div>}
              <div className="field"><label className="field-label">Verification Code</label>
                <input className="f-input" type="text" required value={code} onChange={e=>setCode(e.target.value)} placeholder="000000" style={{textAlign:'center',fontSize:'1.5rem',letterSpacing:'0.4em'}} maxLength={6}/>
              </div>
              <button className="btn-full" type="submit" disabled={loading}>{loading?'Verifying...':'Verify & Continue →'}</button>
            </form>
          </>}
        </div>
      </div>
    </div>
  );
}

function ForgotPasswordPage() {
  const [step, setStep] = React.useState(1);
  const [email, setEmail] = React.useState('');
  const [code, setCode] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const { signIn, setActive } = useSignIn();
  const navigate = useNavigate();

  const sendCode = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      await signIn.create({ strategy: 'reset_password_email_code', identifier: email });
      setStep(2);
    } catch(err) {
      setError(authErrorText(err, 'Could not send reset code. Check your email address.'));
    }
    setLoading(false);
  };

  const resetPassword = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      const result = await signIn.attemptFirstFactor({
        strategy: 'reset_password_email_code', code, password,
      });
      if (result.status === 'complete') {
        await setActive({ session: result.createdSessionId });
        navigate('/dashboard');
      } else {
        setError('Could not complete the password reset. Please try again.');
      }
    } catch(err) {
      setError(authErrorText(err, 'Invalid code or password too weak.'));
    }
    setLoading(false);
  };

  return (
    <div className="page">
      <Nav/>
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-logo"><Logo/></div>
          {step === 1 ? <>
            <div className="auth-title">Reset your password</div>
            <div className="auth-sub">Enter your email and we'll send you a reset code.</div>
            <form className="auth-form" onSubmit={sendCode}>
              {error && <div className="auth-error">{error}</div>}
              <div className="field"><label className="field-label">Email Address</label><input className="f-input" type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="your@email.com"/></div>
              <button className="btn-full" type="submit" disabled={loading}>{loading?'Sending...':'Send Reset Code'}</button>
            </form>
            <div className="auth-footer"><a href="/sign-in">Back to sign in</a></div>
          </> : <>
            <div className="auth-title">Set new password</div>
            <div className="auth-sub">Enter the code we sent to {email} and choose a new password.</div>
            <form className="auth-form" onSubmit={resetPassword}>
              {error && <div className="auth-error">{error}</div>}
              <div className="field"><label className="field-label">Reset Code</label><input className="f-input" type="text" required value={code} onChange={e=>setCode(e.target.value)} placeholder="000000" style={{textAlign:'center',fontSize:'1.5rem',letterSpacing:'0.4em'}} maxLength={6}/></div>
              <div className="field"><label className="field-label">New Password</label><input className="f-input" type="password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Min. 8 characters"/><div style={{fontSize:'0.75rem',color:'#64748b',marginTop:'0.35rem'}}>{PASSWORD_HINT}</div></div>
              <button className="btn-full" type="submit" disabled={loading}>{loading?'Resetting...':'Reset Password →'}</button>
            </form>
          </>}
        </div>
      </div>
    </div>
  );
}


// ── LOGO UPLOAD ──
function LogoUpload({ currentUrl, getToken, onUploaded }) {
  const [uploading, setUploading] = React.useState(false);
  const [preview, setPreview] = React.useState(currentUrl || null);

  const handleFile = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
      alert('Please upload a JPG, PNG or WebP file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      alert('File must be under 2MB.');
      return;
    }
    setUploading(true);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(ev.target.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const token = await getToken({ skipCache: true });
      const res = await fetch('https://uksecurityjobs-api.onrender.com/api/employers/logo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ base64, mimeType: file.type, fileName: file.name })
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Upload failed'); }
      const data = await res.json();
      setPreview(data.logo_url);
      onUploaded && onUploaded(data.logo_url);
    } catch(err) {
      console.error('Logo upload error:', err);
      alert('Upload failed: ' + (err.message || 'Please try again.'));
    }
    setUploading(false);
  };

  return (
    <div style={{display:'flex',alignItems:'center',gap:'1.25rem',marginBottom:'1rem'}}>
      <div style={{width:'80px',height:'80px',borderRadius:'12px',border:'2px dashed #e2e8f0',background:'#f8fafc',display:'flex',alignItems:'center',justifyContent:'center',overflow:'hidden',flexShrink:0}}>
        {preview
          ? <img src={preview} alt="Company logo" style={{width:'100%',height:'100%',objectFit:'contain'}}/>
          : <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21,15 16,10 5,21"/></svg>
        }
      </div>
      <div>
        <div style={{fontWeight:600,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.25rem'}}>Company Logo</div>
        <div style={{fontSize:'0.75rem',color:'#64748b',marginBottom:'0.5rem'}}>JPG, PNG or WebP · Max 2MB · Shown on job listings</div>
        <label style={{display:'inline-flex',alignItems:'center',gap:'0.4rem',background:'#f1f5f9',border:'1px solid #e2e8f0',borderRadius:'7px',padding:'0.4rem 0.875rem',fontSize:'0.8rem',fontWeight:600,cursor:'pointer',color:'#0b1222'}}>
          {uploading ? 'Uploading...' : preview ? 'Change Logo' : 'Upload Logo'}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} style={{display:'none'}} disabled={uploading}/>
        </label>
      </div>
    </div>
  );
}

// ── EMPLOYER DASHBOARD ──
function ApplicantModal({ applicationId, candidateId, jobId, jobTitle, getToken, onClose, onStatusUpdate }) {
  const [candidate, setCandidate] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [updating, setUpdating] = React.useState(false);
  const [tab, setTab] = React.useState('profile'); // profile | interview | scorecard | vetting
  // Messaging state
  const [messages, setMessages] = React.useState([]);
  const [msgLoading, setMsgLoading] = React.useState(false);
  const [msgText, setMsgText] = React.useState('');
  const [msgType, setMsgType] = React.useState('general');
  const [msgSending, setMsgSending] = React.useState(false);
  // Rating state
  const [rating, setRating] = React.useState({ turned_up:true, punctual:null, preparedness_professionalism:null, profile_accuracy:null, communication_quality:null, would_recommend:true, notes:'' });
  const [ratingSaved, setRatingSaved] = React.useState(false);
  // Slot scheduling state
  const [slots, setSlots] = React.useState([{datetime:''}]);
  const [intName, setIntName] = React.useState('');
  const [intPhone, setIntPhone] = React.useState('');
  const [intEmail, setIntEmail] = React.useState('');
  const [slotsSending, setSlotsSending] = React.useState(false);
  const [slotsResult, setSlotsResult] = React.useState(null);
  // Interview fields
  const [intDate, setIntDate] = React.useState('');
  const [intLocation, setIntLocation] = React.useState('');
  const [intFormat, setIntFormat] = React.useState('in_person');
  const [intNotes, setIntNotes] = React.useState('');
  // Scorecard
  const [scores, setScores] = React.useState({ communication:0, knowledge:0, reliability:0, experience:0, presentation:0 });
  const [scorecardNotes, setScorecardNotes] = React.useState('');
  const [scorecardAgreed, setScorecardAgreed] = React.useState(false);

  React.useEffect(() => {
    apiRequest(`/api/employers/candidate/${candidateId}`, 'GET', null, getToken)
      .then(r => { setCandidate(r.candidate); setLoading(false); })
      .catch(() => setLoading(false));
  }, [candidateId]);

  const loadMessages = React.useCallback(() => {
    if (!applicationId) return;
    setMsgLoading(true);
    apiRequest(`/api/messages/${applicationId}?as=employer`, 'GET', null, getToken)
      .then(r => { setMessages(r.messages || []); setMsgLoading(false); })
      .catch(() => setMsgLoading(false));
  }, [applicationId]);

  React.useEffect(() => {
    if (tab === 'messages') loadMessages();
  }, [tab]);

  const sendMessage = async () => {
    if (!msgText.trim()) return;
    setMsgSending(true);
    try {
      await apiRequest(`/api/messages/${applicationId}`, 'POST', { content: msgText, message_type: msgType, sender_type: 'employer' }, getToken);
      setMsgText('');
      loadMessages();
    } catch(e) { alert('Failed to send message.'); }
    setMsgSending(false);
  };

  const saveRating = async () => {
    try {
      await apiRequest(`/api/messages/${applicationId}/rate-candidate`, 'POST', rating, getToken);
      setRatingSaved(true);
    } catch(e) { alert('Failed to save rating.'); }
  };

  const updateStatus = async (status, extra = {}) => {
    setUpdating(true);
    try {
      await apiRequest(`/api/employers/applications/${applicationId}`, 'PATCH', { status, ...extra }, getToken);
      onStatusUpdate(applicationId, status);
      onClose();
    } catch(e) { alert('Failed to update. Please try again.'); }
    setUpdating(false);
  };

  const submitScorecard = async () => {
    if (!scorecardAgreed) { alert('Please confirm you have read the guidance disclaimer before submitting.'); return; }
    const total = Object.values(scores).reduce((a,b)=>a+Number(b),0);
    const composite = Math.round(total / Object.keys(scores).length * 20); // 0-100
    setUpdating(true);
    try {
      await apiRequest(`/api/employers/applications/${applicationId}`, 'PATCH', {
        status: 'interview_completed',
        interview_score: composite,
        interview_scores: scores,
        employer_feedback: scorecardNotes,
      }, getToken);
      onStatusUpdate(applicationId, 'interview_completed');
      onClose();
    } catch(e) { alert('Failed to submit scorecard. Please try again.'); }
    setUpdating(false);
  };

  const p = candidate?.personal || candidate?.candidate_personal?.[0] || candidate?.candidate_personal || {};
  const licences = candidate?.licences || candidate?.candidate_licences || [];
  const employment = candidate?.employment || candidate?.candidate_employment || [];
  const scoreLabels = { communication:'Communication & professional presentation', knowledge:'Role & licence knowledge', reliability:'Reliability & attendance record', experience:'Relevant experience', presentation:'Overall professional presentation' };

  const TabBtn = ({id,label}) => (
    <button onClick={()=>setTab(id)} style={{padding:'0.5rem 1rem',borderRadius:'6px',border:'none',background:tab===id?'#0b1222':'transparent',color:tab===id?'#fff':'#64748b',fontWeight:700,fontSize:'0.8rem',cursor:'pointer',fontFamily:'inherit'}}>{label}</button>
  );

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:1000,overflowY:'auto',padding:'2rem 1rem'}}>
      <div style={{background:'#fff',borderRadius:'16px',maxWidth:'700px',margin:'0 auto',padding:'2rem'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:'1.25rem'}}>
          <div>
            <div style={{fontWeight:800,fontSize:'1.1rem',color:'#0b1222'}}>{p.first_name} {p.last_name}</div>
            <div style={{fontSize:'0.82rem',color:'#64748b',marginTop:'0.2rem'}}>{jobTitle}</div>
          </div>
          <button onClick={onClose} style={{background:'none',border:'none',fontSize:'1.5rem',color:'#94a3b8',cursor:'pointer',lineHeight:1}}>×</button>
        </div>

        {/* Tabs */}
        <div style={{display:'flex',gap:'0.25rem',background:'#f8fafc',borderRadius:'8px',padding:'0.25rem',marginBottom:'1.25rem'}}>
          <TabBtn id="profile" label="Profile"/>
          <TabBtn id="interview" label="Schedule Interview"/>
          <TabBtn id="scorecard" label="Interview Scorecard"/>
          <TabBtn id="vetting" label="Vetting Summary"/>
          <TabBtn id="messages" label="Messages"/>
          <TabBtn id="rate" label="Rate Candidate"/>
        </div>

        {loading ? <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8'}}>Loading profile...</div> : (
          <>
            {/* PROFILE TAB */}
            {tab === 'profile' && (
              <>
                <div style={{background:'#f8fafc',borderRadius:'10px',padding:'1rem',marginBottom:'1rem',display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.75rem'}}>
                  <div><div style={{fontSize:'0.68rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',color:'#94a3b8',marginBottom:'0.2rem'}}>Phone</div><div style={{fontSize:'0.88rem',fontWeight:600,color:'#0b1222'}}>{p.phone||'—'}</div></div>
                  <div><div style={{fontSize:'0.68rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em',color:'#94a3b8',marginBottom:'0.2rem'}}>Experience</div><div style={{fontSize:'0.88rem',fontWeight:600,color:'#0b1222'}}>{{ under_1:'Under 1 year', '1_to_3':'1 to 3 years', '3_to_5':'3 to 5 years', '5_plus':'5 years or more' }[p.years_experience] || 'Not given'}</div></div>
                </div>

                {licences.length > 0 && (
                  <div style={{marginBottom:'1rem'}}>
                    <div style={{fontSize:'0.72rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:'#94a3b8',marginBottom:'0.5rem'}}>SIA Licences</div>
                    {licences.map((l,i) => (
                      <div key={i} style={{background:'#f8fafc',borderRadius:'8px',padding:'0.75rem 1rem',marginBottom:'0.4rem',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                        <div>
                          <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222'}}>{l.licence_type}</div>
                          <div style={{fontSize:'0.75rem',color:'#64748b'}}>Expires: {l.expiry_date?new Date(l.expiry_date).toLocaleDateString('en-GB'):'—'}</div>
                        </div>
                        <span style={{fontSize:'0.7rem',fontWeight:700,padding:'0.2rem 0.6rem',borderRadius:'999px',background:l.verified?'#dcfce7':'#fef9c3',color:l.verified?'#15803d':'#854d0e'}}>{l.verified?'SIA Verified':'Pending'}</span>
                      </div>
                    ))}
                  </div>
                )}

                {employment.length > 0 && (
                  <div style={{marginBottom:'1rem'}}>
                    <div style={{fontSize:'0.72rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:'#94a3b8',marginBottom:'0.5rem'}}>Employment History</div>
                    {employment.slice(0,3).map((e,i) => (
                      <div key={i} style={{background:'#f8fafc',borderRadius:'8px',padding:'0.75rem 1rem',marginBottom:'0.4rem'}}>
                        <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222'}}>{e.job_title} — {e.company_name}</div>
                        <div style={{fontSize:'0.75rem',color:'#64748b'}}>{e.start_date} → {e.end_date||'Present'}</div>
                        {e.reference_name && <div style={{fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.2rem'}}>Ref: {e.reference_name}{e.reference_job_title && ` (${e.reference_job_title})`}{e.reference_phone && ` · ${e.reference_phone}`}</div>}
                      </div>
                    ))}
                  </div>
                )}

                <div style={{background:'#f0f9ff',border:'1px solid #bae6fd',borderRadius:'8px',padding:'0.875rem',marginBottom:'1.25rem',fontSize:'0.75rem',color:'#0369a1',lineHeight:1.65}}>
                  <strong>Right to Work Reminder:</strong> Verify original documents before this candidate starts work. UKSecurityJobs declarations are not a statutory check. Fines up to £60,000 apply.
                </div>

                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.75rem'}}>
                  <button onClick={()=>updateStatus('shortlisted')} disabled={updating} style={{background:'#f0fdf4',border:'1px solid #86efac',borderRadius:'8px',padding:'0.75rem',fontSize:'0.85rem',fontWeight:700,color:'#15803d',cursor:'pointer'}}>Shortlist</button>
                  <button onClick={()=>updateStatus('rejected')} disabled={updating} style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:'8px',padding:'0.75rem',fontSize:'0.85rem',fontWeight:700,color:'#dc2626',cursor:'pointer'}}>Reject</button>
                </div>

                <div style={{marginTop:'0.75rem',background:'#fef9c3',borderRadius:'8px',padding:'1rem',border:'1px solid #fde047'}}>
                  <div style={{fontWeight:600,fontSize:'0.82rem',color:'#854d0e',marginBottom:'0.4rem'}}>No-Show Report</div>
                  <div style={{fontSize:'0.75rem',color:'#854d0e',marginBottom:'0.5rem',lineHeight:1.6}}>Only if the candidate confirmed and did not attend without notice. Results in a platform ban.</div>
                  <button onClick={async()=>{ if(window.confirm('Report no-show? This will be recorded against the candidate\'s profile. A second no-show results in automatic suspension.')) { try { await apiRequest(`/api/employers/applications/${applicationId}/no-show`, 'POST', {}, getToken); onStatusUpdate(applicationId, 'no_show'); onClose(); } catch(e) { alert('Failed to report no-show.'); } } }} disabled={updating} style={{background:'#dc2626',color:'#fff',border:'none',borderRadius:'8px',padding:'0.6rem 1.25rem',fontSize:'0.82rem',fontWeight:700,cursor:'pointer'}}>Report No-Show</button>
                </div>
              </>
            )}

            {/* INTERVIEW SCHEDULING TAB */}
            {tab === 'interview' && (
              <div>
                {slotsResult ? (
                  <div style={{background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:'10px',padding:'1.5rem',textAlign:'center'}}>
                    <div style={{fontWeight:800,fontSize:'1rem',color:'#15803d',marginBottom:'0.5rem'}}>Interview invitations sent</div>
                    <div style={{fontSize:'0.88rem',color:'#166534'}}>{slotsResult.slots_created} time slots created &middot; {slotsResult.emails_sent} candidates emailed</div>
                    <div style={{fontSize:'0.82rem',color:'#64748b',marginTop:'0.5rem'}}>Candidates will click a slot to confirm. You will be notified when each one books.</div>
                    <button onClick={()=>setSlotsResult(null)} style={{marginTop:'1rem',padding:'0.5rem 1.25rem',borderRadius:'7px',border:'1px solid #e2e8f0',background:'#fff',color:'#475569',fontWeight:600,fontSize:'0.82rem',cursor:'pointer',fontFamily:'inherit'}}>Send another round</button>
                  </div>
                ) : (
                  <>
                    <div style={{background:'#f0f9ff',border:'1px solid #bae6fd',borderRadius:'8px',padding:'0.875rem',marginBottom:'1.25rem',fontSize:'0.78rem',color:'#0369a1',lineHeight:1.65}}>
                      Offer multiple time slots. Candidates click one to confirm — no back and forth. Slots are exclusive: once booked by one candidate, that time is removed from other candidates' options. A professional conduct warning is included in every invitation.
                    </div>

                    <div style={{marginBottom:'1rem'}}>
                      <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.75rem'}}>Your interviewer details</div>
                      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.75rem'}}>
                        <div>
                          <label style={{fontSize:'0.78rem',fontWeight:700,color:'#334155',display:'block',marginBottom:'0.3rem'}}>Interviewer name *</label>
                          <input type="text" value={intName} onChange={e=>setIntName(e.target.value)} placeholder="Full name"
                            style={{width:'100%',padding:'0.6rem 0.875rem',border:'1px solid #e2e8f0',borderRadius:'8px',fontSize:'0.85rem',fontFamily:'inherit'}}/>
                        </div>
                        <div>
                          <label style={{fontSize:'0.78rem',fontWeight:700,color:'#334155',display:'block',marginBottom:'0.3rem'}}>Phone (for emergencies only) *</label>
                          <input type="tel" value={intPhone} onChange={e=>setIntPhone(e.target.value)} placeholder="07700 000000"
                            style={{width:'100%',padding:'0.6rem 0.875rem',border:'1px solid #e2e8f0',borderRadius:'8px',fontSize:'0.85rem',fontFamily:'inherit'}}/>
                        </div>
                        <div style={{gridColumn:'1/-1'}}>
                          <label style={{fontSize:'0.78rem',fontWeight:700,color:'#334155',display:'block',marginBottom:'0.3rem'}}>Format</label>
                          <select value={intFormat} onChange={e=>setIntFormat(e.target.value)}
                            style={{width:'100%',padding:'0.6rem 0.875rem',border:'1px solid #e2e8f0',borderRadius:'8px',fontSize:'0.85rem',fontFamily:'inherit',background:'#fff'}}>
                            <option value="in_person">In person</option>
                            <option value="video">Video call</option>
                            <option value="phone">Phone call</option>
                          </select>
                        </div>
                        <div style={{gridColumn:'1/-1'}}>
                          <label style={{fontSize:'0.78rem',fontWeight:700,color:'#334155',display:'block',marginBottom:'0.3rem'}}>{intFormat==='in_person'?'Address / location *':'Video / phone link or number'}</label>
                          <input type="text" value={intLocation} onChange={e=>setIntLocation(e.target.value)}
                            placeholder={intFormat==='in_person'?'Full address or postcode':'e.g. teams.microsoft.com/join/...'}
                            style={{width:'100%',padding:'0.6rem 0.875rem',border:'1px solid #e2e8f0',borderRadius:'8px',fontSize:'0.85rem',fontFamily:'inherit'}}/>
                        </div>
                        <div style={{gridColumn:'1/-1'}}>
                          <label style={{fontSize:'0.78rem',fontWeight:700,color:'#334155',display:'block',marginBottom:'0.3rem'}}>Notes for candidate (optional)</label>
                          <textarea value={intNotes} onChange={e=>setIntNotes(e.target.value)} rows={2}
                            placeholder="e.g. Ask for reception, bring SIA licence, parking available on site"
                            style={{width:'100%',padding:'0.6rem 0.875rem',border:'1px solid #e2e8f0',borderRadius:'8px',fontSize:'0.85rem',fontFamily:'inherit',resize:'vertical'}}/>
                        </div>
                      </div>
                    </div>

                    <div style={{marginBottom:'1.25rem'}}>
                      <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.75rem'}}>Available time slots</div>
                      {slots.map((slot, i) => (
                        <div key={i} style={{display:'flex',gap:'0.5rem',alignItems:'center',marginBottom:'0.5rem'}}>
                          <input type="datetime-local" value={slot.datetime}
                            min={new Date().toISOString().slice(0,16)}
                            onChange={e=>{ const s=[...slots]; s[i]={datetime:e.target.value}; setSlots(s); }}
                            style={{flex:1,padding:'0.6rem 0.875rem',border:'1px solid #e2e8f0',borderRadius:'8px',fontSize:'0.85rem',fontFamily:'inherit'}}/>
                          {slots.length > 1 && (
                            <button onClick={()=>setSlots(slots.filter((_,idx)=>idx!==i))}
                              style={{padding:'0.6rem',borderRadius:'8px',border:'1px solid #fecaca',background:'#fef2f2',color:'#dc2626',cursor:'pointer',fontFamily:'inherit',fontWeight:700,fontSize:'0.85rem'}}>
                              ×
                            </button>
                          )}
                        </div>
                      ))}
                      {slots.length < 6 && (
                        <button onClick={()=>setSlots([...slots,{datetime:''}])}
                          style={{width:'100%',padding:'0.6rem',borderRadius:'8px',border:'1px dashed #e2e8f0',background:'#f8fafc',color:'#64748b',cursor:'pointer',fontFamily:'inherit',fontSize:'0.82rem',fontWeight:600}}>
                          + Add another slot
                        </button>
                      )}
                    </div>

                    <div style={{background:'#fef9c3',border:'1px solid #fde047',borderRadius:'8px',padding:'0.875rem',marginBottom:'1.25rem',fontSize:'0.78rem',color:'#854d0e',lineHeight:1.7}}>
                      Candidates will receive a firm professional conduct warning. Failure to attend without 24 hours notice will result in a no-show recorded against their profile and potential suspension. You can report no-shows directly from the applicant list.
                    </div>

                    <button
                      onClick={async()=>{
                        const validSlots = slots.filter(s=>s.datetime);
                        if (!intName || !intPhone) { alert('Interviewer name and phone are required'); return; }
                        if (!validSlots.length) { alert('Add at least one time slot'); return; }
                        setSlotsSending(true);
                        try {
                          const result = await apiRequest(`/api/employers/jobs/${jobId}/interview-slots`, 'POST', {
                            slots: validSlots,
                            interviewer_name: intName,
                            interviewer_phone: intPhone,
                            interviewer_email: intEmail,
                            location: intLocation,
                            format: intFormat,
                            notes_for_candidate: intNotes,
                            application_ids: [applicationId],
                          }, getToken);
                          setSlotsResult(result);
                        } catch(e) { alert('Failed to send. Please try again.'); }
                        setSlotsSending(false);
                      }}
                      disabled={slotsSending}
                      style={{background:'#0b1222',color:'#fff',border:'none',borderRadius:'8px',padding:'0.75rem 2rem',fontSize:'0.88rem',fontWeight:700,cursor:'pointer',width:'100%'}}>
                      {slotsSending ? 'Sending...' : `Send Interview Invitation with ${slots.filter(s=>s.datetime).length} slot${slots.filter(s=>s.datetime).length!==1?'s':''}`}
                    </button>
                  </>
                )}
              </div>
            )}

            {/* SCORECARD TAB */}
            {tab === 'scorecard' && (
              <div>
                <div style={{background:'#fff7ed',border:'1px solid #fed7aa',borderRadius:'8px',padding:'0.875rem',marginBottom:'1.25rem',fontSize:'0.78rem',color:'#9a3412',lineHeight:1.7}}>
                  <strong>Legal Guidance:</strong> Interview scoring must be based on genuine occupational requirements only. The Equality Act 2010 prohibits discrimination on the basis of age, disability, gender reassignment, marriage, pregnancy, race, religion, sex or sexual orientation. Do not score on any protected characteristic. Rehabilitation of Offenders Act 1974 — spent convictions must not influence scoring unless the role is specifically exempt. This framework is guidance only — not legal advice. Seek independent HR advice if in doubt.
                </div>

                <div style={{marginBottom:'1.25rem'}}>
                  {Object.entries(scoreLabels).map(([key,label]) => (
                    <div key={key} style={{marginBottom:'1rem'}}>
                      <div style={{display:'flex',justifyContent:'space-between',marginBottom:'0.4rem'}}>
                        <label style={{fontSize:'0.82rem',fontWeight:600,color:'#334155'}}>{label}</label>
                        <span style={{fontSize:'0.82rem',fontWeight:700,color:'#0b1222'}}>{scores[key]}/5</span>
                      </div>
                      <div style={{display:'flex',gap:'0.4rem'}}>
                        {[1,2,3,4,5].map(n => (
                          <button key={n} onClick={()=>setScores(prev=>({...prev,[key]:n}))}
                            style={{flex:1,padding:'0.5rem',borderRadius:'6px',border:`1px solid ${scores[key]>=n?'#1a52a8':'#e2e8f0'}`,background:scores[key]>=n?'#eff6ff':'#f8fafc',color:scores[key]>=n?'#1a52a8':'#94a3b8',fontWeight:700,fontSize:'0.85rem',cursor:'pointer'}}>
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{background:'#f8fafc',borderRadius:'8px',padding:'0.875rem',border:'1px solid #e2e8f0',marginBottom:'1rem'}}>
                  <div style={{fontSize:'0.82rem',fontWeight:700,color:'#0b1222',marginBottom:'0.25rem'}}>
                    Composite Score: {Math.round(Object.values(scores).reduce((a,b)=>a+Number(b),0)/Object.keys(scores).length*20)}/100
                  </div>
                  <div style={{fontSize:'0.72rem',color:'#94a3b8'}}>Average of all criteria × 20</div>
                </div>

                <div style={{marginBottom:'1.25rem'}}>
                  <label style={{fontSize:'0.82rem',fontWeight:700,color:'#334155',display:'block',marginBottom:'0.4rem'}}>Interview notes (shared with UKSecurityJobs admin only)</label>
                  <textarea value={scorecardNotes} onChange={e=>setScorecardNotes(e.target.value)} rows={3}
                    placeholder="Overall impression, specific observations, reasons for decision..."
                    style={{width:'100%',padding:'0.6rem 0.875rem',border:'1px solid #e2e8f0',borderRadius:'8px',fontSize:'0.88rem',fontFamily:'inherit',resize:'vertical'}}/>
                </div>

                <div style={{display:'flex',alignItems:'flex-start',gap:'0.75rem',marginBottom:'1.25rem',background:'#f8fafc',borderRadius:'8px',padding:'0.875rem',border:'1px solid #e2e8f0'}}>
                  <input type="checkbox" checked={scorecardAgreed} onChange={e=>setScorecardAgreed(e.target.checked)}
                    id="scorecard-agree" style={{marginTop:'2px',width:'16px',height:'16px',cursor:'pointer'}}/>
                  <label htmlFor="scorecard-agree" style={{fontSize:'0.78rem',color:'#64748b',lineHeight:1.65,cursor:'pointer'}}>
                    I confirm I have read the recruitment guidance disclaimer. This scoring is based on legitimate occupational requirements only and does not take into account any protected characteristic under the Equality Act 2010. I understand this information is retained by UKSecurityJobs for audit purposes.
                  </label>
                </div>

                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.75rem'}}>
                  <button onClick={()=>{ updateStatus('offered',{interview_score:Math.round(Object.values(scores).reduce((a,b)=>a+Number(b),0)/Object.keys(scores).length*20),interview_scores:scores,employer_feedback:scorecardNotes}); }} disabled={updating||!scorecardAgreed}
                    style={{background:'#15803d',color:'#fff',border:'none',borderRadius:'8px',padding:'0.75rem',fontSize:'0.85rem',fontWeight:700,cursor:'pointer',opacity:scorecardAgreed?1:0.5}}>
                    Make Offer
                  </button>
                  <button onClick={()=>submitScorecard()} disabled={updating||!scorecardAgreed}
                    style={{background:'#0b1222',color:'#fff',border:'none',borderRadius:'8px',padding:'0.75rem',fontSize:'0.85rem',fontWeight:700,cursor:'pointer',opacity:scorecardAgreed?1:0.5}}>
                    {updating?'Saving...':'Save Scorecard'}
                  </button>
                </div>
              </div>
            )}

            {/* VETTING SUMMARY TAB */}
            {tab === 'vetting' && (
              <div>
                <div style={{background:'#f0f9ff',border:'1px solid #bae6fd',borderRadius:'8px',padding:'0.875rem 1.25rem',marginBottom:'1.25rem',fontSize:'0.82rem',color:'#0369a1',lineHeight:1.7}}>
                  This summary is based on the candidate's self-declared profile. It is provided to support your BS7858 vetting process. You must independently verify all information before the candidate starts work. Do not rely on these declarations as a substitute for a statutory vetting check.
                </div>

                {/* Personal */}
                <div style={{marginBottom:'1.25rem'}}>
                  <div style={{fontSize:'0.72rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:'#94a3b8',marginBottom:'0.75rem'}}>Personal Details — Declared</div>
                  <div style={{background:'#f8fafc',borderRadius:'8px',padding:'1rem',border:'1px solid #e2e8f0',display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.75rem',fontSize:'0.85rem'}}>
                    <div><span style={{color:'#94a3b8',fontSize:'0.75rem'}}>Full name</span><div style={{fontWeight:700,color:'#0b1222'}}>{p.first_name||'—'} {p.last_name||''}</div></div>
                    <div><span style={{color:'#94a3b8',fontSize:'0.75rem'}}>Date of birth</span><div style={{fontWeight:600,color:'#0b1222'}}>{p.date_of_birth ? new Date(p.date_of_birth).toLocaleDateString('en-GB') : '—'}</div></div>
                    <div><span style={{color:'#94a3b8',fontSize:'0.75rem'}}>Right to work</span><div style={{fontWeight:600,color:'#0b1222',marginTop:'0.15rem',fontSize:'0.85rem'}}>Check before they start (passport or gov.uk share code).</div></div>
                    <div><span style={{color:'#94a3b8',fontSize:'0.75rem'}}>Phone</span><div style={{fontWeight:600,color:'#0b1222'}}>{p.phone||'—'}</div></div>
                    <div><span style={{color:'#94a3b8',fontSize:'0.75rem'}}>SIA address match</span><div style={{fontWeight:600,color:p.sia_address_match?'#15803d':'#dc2626'}}>{p.sia_address_match?'Yes — declared match':'Not confirmed'}</div></div>
                  </div>
                </div>

                {/* SIA Licences */}
                {licences.length > 0 && (
                  <div style={{marginBottom:'1.25rem'}}>
                    <div style={{fontSize:'0.72rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:'#94a3b8',marginBottom:'0.75rem'}}>SIA Licences — Declared</div>
                    {licences.map((l,i) => (
                      <div key={i} style={{background:'#f8fafc',borderRadius:'8px',padding:'0.875rem 1rem',marginBottom:'0.5rem',border:'1px solid #e2e8f0',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                        <div>
                          <div style={{fontWeight:700,fontSize:'0.88rem',color:'#0b1222'}}>{l.licence_type}</div>
                          <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.15rem'}}>Licence No: <strong>{l.licence_number}</strong> · Expires: {l.expiry_date ? new Date(l.expiry_date).toLocaleDateString('en-GB') : '—'}</div>
                          <div style={{fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.1rem'}}>Verify at: <a href={`https://www.services.sia.homeoffice.gov.uk/Pages/licence-checking.aspx`} target="_blank" rel="noopener" style={{color:'#1a52a8'}}>SIA Licence Checker</a></div>
                        </div>
                        <span style={{fontSize:'0.72rem',fontWeight:700,padding:'0.25rem 0.75rem',borderRadius:'999px',background:l.verified?'#dcfce7':'#fef9c3',color:l.verified?'#15803d':'#854d0e'}}>{l.verified?'Platform Verified':'Pending verification'}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Address History */}
                {candidate?.addresses?.length > 0 && (
                  <div style={{marginBottom:'1.25rem'}}>
                    <div style={{fontSize:'0.72rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:'#94a3b8',marginBottom:'0.75rem'}}>5-Year Address History — Declared</div>
                    {candidate.addresses.map((a,i) => (
                      <div key={i} style={{background:'#f8fafc',borderRadius:'8px',padding:'0.875rem 1rem',marginBottom:'0.5rem',border:'1px solid #e2e8f0'}}>
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:'1rem',flexWrap:'wrap'}}>
                          <div>
                            <div style={{fontWeight:700,fontSize:'0.88rem',color:'#0b1222'}}>
                              {[a.address_line1, a.address_line2, a.city, a.county, a.postcode].filter(Boolean).join(', ')}
                            </div>
                            {a.country && a.country !== 'United Kingdom' && <div style={{fontSize:'0.78rem',color:'#dc2626',fontWeight:600}}>{a.country}</div>}
                            <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.2rem'}}>
                              {a.moved_in_date ? new Date(a.moved_in_date).toLocaleDateString('en-GB',{month:'short',year:'numeric'}) : '—'}
                              {' → '}
                              {a.is_current ? 'Present' : (a.moved_out_date ? new Date(a.moved_out_date).toLocaleDateString('en-GB',{month:'short',year:'numeric'}) : '—')}
                              {a.occupancy_type && <span style={{marginLeft:'0.5rem',color:'#94a3b8'}}>· {a.occupancy_type}</span>}
                            </div>
                          </div>
                          <div style={{textAlign:'right'}}>
                            {a.electoral_roll === false && (
                              <div style={{fontSize:'0.72rem',background:'#fef9c3',color:'#854d0e',padding:'0.2rem 0.6rem',borderRadius:'999px',marginBottom:'0.3rem',fontWeight:700}}>Not on electoral roll</div>
                            )}
                          </div>
                        </div>
                        {a.proof_types?.length > 0 && (
                          <div style={{marginTop:'0.5rem',paddingTop:'0.5rem',borderTop:'1px solid #f1f5f9'}}>
                            <div style={{fontSize:'0.72rem',color:'#94a3b8',marginBottom:'0.3rem'}}>Evidence declared available:</div>
                            <div style={{display:'flex',flexWrap:'wrap',gap:'0.3rem'}}>
                              {a.proof_types.map(pt => (
                                <span key={pt} style={{fontSize:'0.7rem',fontWeight:600,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#dcfce7',color:'#15803d'}}>{pt}</span>
                              ))}
                            </div>
                          </div>
                        )}
                        {(!a.proof_types || a.proof_types.length === 0) && (
                          <div style={{marginTop:'0.5rem',fontSize:'0.75rem',color:'#dc2626'}}>No supporting evidence declared — request at interview</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Employment History */}
                {employment.length > 0 && (
                  <div style={{marginBottom:'1.25rem'}}>
                    <div style={{fontSize:'0.72rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.1em',color:'#94a3b8',marginBottom:'0.75rem'}}>5-Year Employment History — Declared</div>
                    {employment.map((e,i) => (
                      <div key={i} style={{background:'#f8fafc',borderRadius:'8px',padding:'0.875rem 1rem',marginBottom:'0.5rem',border:'1px solid #e2e8f0'}}>
                        <div style={{fontWeight:700,fontSize:'0.88rem',color:'#0b1222'}}>{e.job_title} — {e.company_name}</div>
                        <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.15rem'}}>{e.start_date} → {e.end_date||'Present'}</div>
                        {e.reference_name && (
                          <div style={{marginTop:'0.4rem',fontSize:'0.78rem',color:'#475569'}}>
                            <strong>Reference:</strong> {e.reference_name}{e.reference_job_title && ` (${e.reference_job_title})`}
                            {e.reference_email && <span> · {e.reference_email}</span>}
                            {e.reference_phone && <span> · {e.reference_phone}</span>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div style={{background:'#fef9c3',border:'1px solid #fde047',borderRadius:'8px',padding:'0.875rem 1.25rem',fontSize:'0.78rem',color:'#854d0e',lineHeight:1.7}}>
                  <strong>BS7858 vetting reminder:</strong> This summary reflects candidate self-declaration only. All information must be independently verified. Employment gaps over 31 days must be evidenced. Addresses must be confirmed via electoral roll or alternative documentary evidence. Right to work documents must be verified before the candidate starts work.
                </div>
              </div>
            )}

            {/* MESSAGES TAB */}
            {tab === 'messages' && (
              <div>
                <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'8px',padding:'0.75rem 1rem',marginBottom:'1rem',fontSize:'0.75rem',color:'#64748b',lineHeight:1.65}}>
                  All messages are monitored for professional conduct. Unprofessional language or harassment will result in account suspension. Messages are tied to this specific application and are visible to UKSecurityJobs admin.
                </div>

                {/* Message thread */}
                <div style={{minHeight:'200px',maxHeight:'360px',overflowY:'auto',display:'flex',flexDirection:'column',gap:'0.625rem',marginBottom:'1rem',padding:'0.25rem'}}>
                  {msgLoading ? (
                    <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.85rem'}}>Loading messages...</div>
                  ) : messages.length === 0 ? (
                    <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.85rem'}}>No messages yet. Send the first message below.</div>
                  ) : messages.map(msg => (
                    <div key={msg.id} style={{display:'flex',flexDirection:'column',alignItems:msg.sender_type==='employer'?'flex-end':'flex-start'}}>
                      <div style={{maxWidth:'85%',background:msg.sender_type==='employer'?'#0b1222':'#f1f5f9',color:msg.sender_type==='employer'?'#fff':'#0b1222',borderRadius:'10px',padding:'0.625rem 0.875rem',fontSize:'0.85rem',lineHeight:1.65}}>
                        {msg.flagged_for_review && <div style={{fontSize:'0.68rem',color:'#fca5a5',marginBottom:'0.25rem',fontWeight:700}}>Flagged for moderation</div>}
                        <div style={{fontSize:'0.68rem',color:msg.sender_type==='employer'?'rgba(255,255,255,0.6)':'#94a3b8',marginBottom:'0.2rem',fontWeight:600,textTransform:'uppercase',letterSpacing:'0.06em'}}>{msg.message_type}</div>
                        {msg.content}
                      </div>
                      <div style={{fontSize:'0.68rem',color:'#94a3b8',marginTop:'0.2rem',padding:'0 0.25rem'}}>
                        {new Date(msg.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}
                        {msg.read_at && msg.sender_type==='employer' && <span style={{marginLeft:'0.4rem'}}>Read</span>}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Message composer */}
                <div style={{borderTop:'1px solid #e2e8f0',paddingTop:'1rem'}}>
                  <div style={{display:'flex',gap:'0.5rem',marginBottom:'0.5rem'}}>
                    <select value={msgType} onChange={e=>setMsgType(e.target.value)}
                      style={{padding:'0.4rem 0.625rem',border:'1px solid #e2e8f0',borderRadius:'7px',fontSize:'0.78rem',fontFamily:'inherit',background:'#fff',color:'#334155'}}>
                      <option value="general">General</option>
                      <option value="request_info">Request information</option>
                      <option value="schedule_update">Schedule update</option>
                      <option value="offer">Offer</option>
                      <option value="outcome">Outcome / feedback</option>
                    </select>
                  </div>
                  <textarea
                    value={msgText}
                    onChange={e=>setMsgText(e.target.value)}
                    rows={3}
                    placeholder="Write a professional message..."
                    style={{width:'100%',padding:'0.6rem 0.875rem',border:'1px solid #e2e8f0',borderRadius:'8px',fontSize:'0.85rem',fontFamily:'inherit',resize:'vertical',marginBottom:'0.5rem'}}
                  />
                  <button
                    onClick={sendMessage}
                    disabled={msgSending||!msgText.trim()}
                    style={{background:'#0b1222',color:'#fff',border:'none',borderRadius:'8px',padding:'0.6rem 1.5rem',fontSize:'0.85rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',opacity:msgText.trim()?1:0.5}}>
                    {msgSending?'Sending...':'Send Message'}
                  </button>
                </div>
              </div>
            )}

            {/* RATE CANDIDATE TAB */}
            {tab === 'rate' && (
              <div>
                {ratingSaved ? (
                  <div style={{background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:'10px',padding:'1.5rem',textAlign:'center'}}>
                    <div style={{fontWeight:800,fontSize:'1rem',color:'#15803d',marginBottom:'0.5rem'}}>Rating saved</div>
                    <div style={{fontSize:'0.85rem',color:'#166534'}}>This feedback contributes to the candidate's reputation score on the platform. It is not shared directly with the candidate.</div>
                  </div>
                ) : (
                  <div>
                    <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'8px',padding:'0.875rem 1rem',marginBottom:'1.25rem',fontSize:'0.78rem',color:'#64748b',lineHeight:1.65}}>
                      Your rating contributes to the candidate's platform reputation score. It is not shared directly with the candidate but is visible to UKSecurityJobs admin and informs future employers' decisions. Rate only on job-relevant conduct — do not rate appearance, accent, or anything related to a protected characteristic.
                    </div>

                    {[
                      { key:'turned_up', label:'Candidate attended the interview', type:'bool' },
                      { key:'punctual', label:'Arrived on time', type:'bool' },
                      { key:'preparedness_professionalism', label:'Preparedness and professionalism', type:'score', hint:'How well-prepared was the candidate for a professional interview? 5 = fully prepared, brought required documents and CV, professional and interview-ready. 3 = adequately prepared, some gaps. 1 = unprepared, no documents or CV, not interview-ready.' },
                      { key:'profile_accuracy', label:'Profile accurately reflected their experience', type:'score' },
                      { key:'communication_quality', label:'Quality of communication during interview', type:'score' },
                      { key:'would_recommend', label:'Would you shortlist this candidate for another suitable role?', type:'bool' },
                    ].map(({ key, label, type, hint }) => (
                      <div key={key} style={{marginBottom:'1rem',paddingBottom:'1rem',borderBottom:'1px solid #f1f5f9'}}>
                        <div style={{fontSize:'0.85rem',fontWeight:600,color:'#334155',marginBottom:'0.5rem'}}>{label}</div>
                        {hint && <div style={{fontSize:'0.72rem',color:'#94a3b8',marginBottom:'0.5rem',lineHeight:1.5}}>{hint}</div>}
                        {type === 'bool' ? (
                          <div style={{display:'flex',gap:'0.5rem'}}>
                            {[['Yes',true],['No',false]].map(([lbl,val])=>(
                              <button key={lbl} onClick={()=>setRating(r=>({...r,[key]:val}))}
                                style={{padding:'0.4rem 1.25rem',borderRadius:'7px',border:`1px solid ${rating[key]===val?'#0b1222':'#e2e8f0'}`,background:rating[key]===val?'#0b1222':'#f8fafc',color:rating[key]===val?'#fff':'#475569',fontWeight:700,fontSize:'0.82rem',cursor:'pointer',fontFamily:'inherit'}}>
                                {lbl}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div style={{display:'flex',gap:'0.4rem'}}>
                            {[1,2,3,4,5].map(n=>(
                              <button key={n} onClick={()=>setRating(r=>({...r,[key]:n}))}
                                style={{flex:1,padding:'0.5rem',borderRadius:'6px',border:`1px solid ${(rating[key]||0)>=n?'#1a52a8':'#e2e8f0'}`,background:(rating[key]||0)>=n?'#eff6ff':'#f8fafc',color:(rating[key]||0)>=n?'#1a52a8':'#94a3b8',fontWeight:700,fontSize:'0.82rem',cursor:'pointer',fontFamily:'inherit'}}>
                                {n}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}

                    <div style={{marginBottom:'1.25rem'}}>
                      <label style={{fontSize:'0.82rem',fontWeight:600,color:'#334155',display:'block',marginBottom:'0.4rem'}}>Additional notes (internal only)</label>
                      <textarea value={rating.notes} onChange={e=>setRating(r=>({...r,notes:e.target.value}))} rows={3}
                        placeholder="Any additional observations for the platform record..."
                        style={{width:'100%',padding:'0.6rem 0.875rem',border:'1px solid #e2e8f0',borderRadius:'8px',fontSize:'0.85rem',fontFamily:'inherit',resize:'vertical'}}/>
                      <div style={{fontSize:'0.72rem',color:'#94a3b8',marginTop:'0.35rem',lineHeight:1.5}}>Notes must relate to job-relevant conduct only. Do not record appearance or anything tied to a protected characteristic.</div>
                    </div>

                    <button onClick={saveRating}
                      style={{background:'#0b1222',color:'#fff',border:'none',borderRadius:'8px',padding:'0.75rem 2rem',fontSize:'0.88rem',fontWeight:700,cursor:'pointer',width:'100%',fontFamily:'inherit'}}>
                      Submit Rating
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── TALENT POOL TAB (employer shortlist) ──
// Filtering is server-side. Both licence_type and city are sent as query params.
// City uses a 300ms debounce; licence change triggers an immediate re-fetch.
function TalentPoolTab({ getToken }) {
  const [poolView, setPoolView] = React.useState('shortlist');

  // ── Shortlist state ──
  const [candidates, setCandidates] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [licenceFilter, setLicenceFilter] = React.useState('');
  const [cityFilter, setCityFilter] = React.useState('');
  const [inviting, setInviting] = React.useState(null);
  const [inviteStatusMap, setInviteStatusMap] = React.useState({});

  // ── Accepted state ──
  const [accepted, setAccepted] = React.useState([]);
  const [acceptedLoading, setAcceptedLoading] = React.useState(false);
  const [outcomeSaving, setOutcomeSaving] = React.useState(null);
  const [confirmOutcome, setConfirmOutcome] = React.useState(null); // { inviteId, outcome }
  const [noteFor, setNoteFor] = React.useState(null);
  const [outcomeNote, setOutcomeNote] = React.useState('');

  // ── Members state ──
  const [members, setMembers] = React.useState([]);
  const [membersLoading, setMembersLoading] = React.useState(false);
  const [membersLicenceFilter, setMembersLicenceFilter] = React.useState('');
  const [membersCityFilter, setMembersCityFilter] = React.useState('');

  // ── Callouts state ──
  const [callouts, setCallouts] = React.useState([]);
  const [calloutsLoading, setCalloutsLoading] = React.useState(false);
  const [showCalloutForm, setShowCalloutForm] = React.useState(false);
  const [calloutForm, setCalloutForm] = React.useState({ shift_start: '', shift_end: '', job_summary: '', site_town: '', rate: '', selected_ids: [] });
  const [calloutConfirm, setCalloutConfirm] = React.useState(false);
  const [calloutSending, setCalloutSending] = React.useState(false);
  // calloutMembers: all active members, loaded fresh when Callouts tab opens (no server filter).
  const [calloutMembers, setCalloutMembers] = React.useState([]);
  const [calloutMembersLoading, setCalloutMembersLoading] = React.useState(false);
  // Client-side filter state for the send-form member tick list.
  const [calloutFilter, setCalloutFilter] = React.useState({ licenceTypes: [], city: '' });
  // Expandable callout detail in the list.
  const [expandedCalloutId, setExpandedCalloutId] = React.useState(null);
  const [expandedCalloutData, setExpandedCalloutData] = React.useState({});

  // Shortlist: debounced re-fetch on filter change
  React.useEffect(() => {
    if (poolView !== 'shortlist') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await getShortlist(getToken, { licenceType: licenceFilter, city: cityFilter });
        if (cancelled) return;
        const list = data.candidates || [];
        setCandidates(list);
        const m = {};
        list.forEach(c => { if (c.invite_status) m[c.candidate_id] = c.invite_status; });
        setInviteStatusMap(m);
      } catch(e) { if (!cancelled) console.error('TalentPoolTab shortlist load:', e); }
      if (!cancelled) setLoading(false);
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [licenceFilter, cityFilter, poolView]);

  // Accepted: load when switching to that view
  React.useEffect(() => {
    if (poolView !== 'accepted') return;
    let cancelled = false;
    setAcceptedLoading(true);
    getAcceptedInvites(getToken)
      .then(data => { if (!cancelled) setAccepted(data.accepted || []); })
      .catch(e => console.error('TalentPoolTab accepted load:', e))
      .finally(() => { if (!cancelled) setAcceptedLoading(false); });
    return () => { cancelled = true; };
  }, [poolView]);

  const handleInvite = async (candidateId) => {
    setInviting(candidateId);
    try {
      await sendInvite(getToken, candidateId);
      setInviteStatusMap(prev => ({ ...prev, [candidateId]: 'invited' }));
    } catch(e) {
      if (e.code === 'duplicate_invite') {
        setInviteStatusMap(prev => ({ ...prev, [candidateId]: 'invited' }));
      } else {
        alert(e.message || 'Failed to send invite');
      }
    }
    setInviting(null);
  };

  const handleOutcome = async (inviteId, outcome) => {
    setOutcomeSaving(inviteId);
    try {
      const notes = noteFor === inviteId ? outcomeNote.trim() : '';
      await recordOutcome(getToken, inviteId, outcome, notes || null);
      setAccepted(prev => prev.filter(a => a.invite_id !== inviteId));
      setNoteFor(null);
      setOutcomeNote('');
    } catch(e) {
      alert(e.message || 'Failed to record outcome');
    }
    setOutcomeSaving(null);
    setConfirmOutcome(null);
  };

  // Members: debounced re-fetch with server-side licence_type + city filters.
  React.useEffect(() => {
    if (poolView !== 'members') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setMembersLoading(true);
      try {
        const data = await getPoolMembers(getToken, { licenceType: membersLicenceFilter, city: membersCityFilter, status: 'all' });
        if (!cancelled) setMembers(data.members || []);
      } catch (e) { if (!cancelled) console.error('TalentPoolTab members load:', e); }
      if (!cancelled) setMembersLoading(false);
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [poolView, membersLicenceFilter, membersCityFilter]);

  // Callouts: load callout list + all members (unfiltered) for the send form.
  React.useEffect(() => {
    if (poolView !== 'callouts') return;
    let cancelled = false;
    setCalloutsLoading(true);
    setCalloutMembersLoading(true);
    Promise.all([
      getCallouts(getToken),
      getPoolMembers(getToken),
    ]).then(([calloutsData, membersData]) => {
      if (!cancelled) {
        setCallouts(calloutsData.callouts || []);
        setCalloutMembers(membersData.members || []);
      }
    }).catch(e => console.error('TalentPoolTab callouts load:', e))
      .finally(() => { if (!cancelled) { setCalloutsLoading(false); setCalloutMembersLoading(false); } });
    return () => { cancelled = true; };
  }, [poolView]);

  const handleSendCallout = async () => {
    setCalloutSending(true);
    try {
      await sendCallout(getToken, {
        shift_start:   calloutForm.shift_start,
        shift_end:     calloutForm.shift_end,
        job_summary:   calloutForm.job_summary,
        site_town:     calloutForm.site_town,
        rate:          calloutForm.rate || null,
        candidate_ids: calloutForm.selected_ids,
      });
      setShowCalloutForm(false);
      setCalloutConfirm(false);
      setCalloutForm({ shift_start: '', shift_end: '', job_summary: '', site_town: '', rate: '', selected_ids: [] });
      setCalloutFilter({ licenceTypes: [], city: '' });
      // Reload callouts list
      getCallouts(getToken).then(data => setCallouts(data.callouts || [])).catch(() => {});
    } catch(e) {
      alert(e.message || 'Failed to send callout');
    }
    setCalloutSending(false);
  };

  const handleCloseCallout = async (calloutId) => {
    try {
      await closeCallout(getToken, calloutId);
      setCallouts(prev => prev.map(c => c.id === calloutId ? { ...c, status: 'closed', closed_at: new Date().toISOString() } : c));
    } catch(e) {
      alert(e.message || 'Failed to close callout');
    }
  };

  const OPEN  = ['invited', 'accepted', 'call_booked'];
  const AVAIL = { available: 'Available', available_from: 'Available soon', not_available: 'Not available' };

  const tabBtn = (view, label) => (
    <button onClick={() => setPoolView(view)}
      style={{padding:'0.4rem 1rem',borderRadius:'8px',border:'none',fontFamily:'inherit',fontSize:'0.82rem',fontWeight:700,cursor:'pointer',
        background: poolView === view ? '#0b1222' : '#f1f5f9',
        color:      poolView === view ? '#fff'     : '#475569'}}>
      {label}
    </button>
  );

  return (
    <div className="dash-card">
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'1.25rem',flexWrap:'wrap',gap:'0.75rem'}}>
        <div>
          <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222',marginBottom:'0.15rem'}}>Talent Pool</div>
          <div style={{fontSize:'0.82rem',color:'#64748b'}}>Discoverable candidates with verified SIA licences.</div>
        </div>
        <div style={{display:'flex',gap:'0.4rem',flexWrap:'wrap'}}>
          {tabBtn('shortlist','Shortlist')}
          {tabBtn('accepted', 'Accepted')}
          {tabBtn('members',  'Members')}
          {tabBtn('callouts', 'Callouts')}
        </div>
      </div>

      {poolView === 'shortlist' && (<>
        <div style={{display:'flex',gap:'0.75rem',flexWrap:'wrap',marginBottom:'1.25rem'}}>
          <select value={licenceFilter} onChange={e=>setLicenceFilter(e.target.value)}
            style={{padding:'0.5rem 0.875rem',borderRadius:'8px',border:'1px solid #e2e8f0',fontSize:'0.85rem',background:'#fff',fontFamily:'inherit',minWidth:'180px'}}>
            <option value="">All licence types</option>
            <option>Door Supervisor</option>
            <option>Security Guard</option>
            <option>CCTV Operator</option>
            <option>Close Protection</option>
            <option>Cash &amp; Valuables in Transit</option>
            <option>Key Holding</option>
          </select>
          <input value={cityFilter} onChange={e=>setCityFilter(e.target.value)}
            placeholder="Town or city"
            style={{padding:'0.5rem 0.875rem',borderRadius:'8px',border:'1px solid #e2e8f0',fontSize:'0.85rem',fontFamily:'inherit',minWidth:'150px',flex:1}}/>
        </div>
        {loading ? (
          <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.88rem'}}>Loading...</div>
        ) : candidates.length === 0 ? (
          <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.88rem'}}>
            {licenceFilter || cityFilter ? 'No candidates match these filters.' : 'No discoverable candidates yet. Check back soon.'}
          </div>
        ) : (
          <div style={{display:'flex',flexDirection:'column',gap:'0.75rem'}}>
            {candidates.map(c => {
              const status = inviteStatusMap[c.candidate_id] || c.invite_status;
              const isOpen = OPEN.includes(status);
              return (
                <div key={c.candidate_id} style={{background:'#f8fafc',borderRadius:'10px',border:'1px solid #e2e8f0',padding:'1rem 1.25rem',display:'flex',alignItems:'center',gap:'1rem',flexWrap:'wrap'}}>
                  <div style={{flex:1,minWidth:'180px'}}>
                    <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222'}}>
                      {c.first_name} {c.last_name ? c.last_name[0] + '.' : ''}
                    </div>
                    <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.15rem'}}>
                      {c.city || 'Location not specified'}
                      {c.availability_status && ` · ${AVAIL[c.availability_status] || c.availability_status}`}
                    </div>
                    <div style={{marginTop:'0.4rem',display:'flex',flexWrap:'wrap',gap:'0.3rem'}}>
                      {(c.licence_types || []).map(l => (
                        <span key={l} style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#eff6ff',color:'#1a52a8'}}>{l}</span>
                      ))}
                      {c.address_gap && (
                        <span style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#fffbeb',color:'#b45309'}}>Address history &lt;5yr</span>
                      )}
                      {c.employment_gap && (
                        <span style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#fffbeb',color:'#b45309'}}>Employment history &lt;5yr</span>
                      )}
                    </div>
                  </div>
                  <div style={{flexShrink:0}}>
                    {c.is_member ? (
                      <span style={{fontSize:'0.78rem',fontWeight:700,color:'#15803d',background:'#dcfce7',padding:'0.3rem 0.75rem',borderRadius:'999px'}}>Pool member</span>
                    ) : status === 'not_for_us' ? (
                      <span style={{fontSize:'0.78rem',fontWeight:700,color:'#64748b',background:'#f1f5f9',padding:'0.3rem 0.75rem',borderRadius:'999px'}}>
                        Not for us{c.invite_outcome_at ? ` – ${new Date(c.invite_outcome_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}` : ''}
                      </span>
                    ) : isOpen ? (
                      <span style={{fontSize:'0.78rem',fontWeight:700,color:'#1d4ed8',background:'#eff6ff',padding:'0.3rem 0.75rem',borderRadius:'999px'}}>
                        {status === 'invited' ? 'Invited' : status === 'accepted' ? 'Accepted' : 'Call booked'}
                      </span>
                    ) : (
                      <button onClick={()=>handleInvite(c.candidate_id)} disabled={inviting===c.candidate_id}
                        style={{padding:'0.4rem 1rem',borderRadius:'8px',background:'#1a52a8',color:'#fff',border:'none',fontSize:'0.78rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',opacity:inviting===c.candidate_id?0.7:1}}>
                        {inviting===c.candidate_id ? 'Sending...' : 'Invite to pool'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </>)}

      {poolView === 'members' && (()=>{
        const activeMembers = members.filter(m => m.status !== 'paused');
        const pausedMembers = members.filter(m => m.status === 'paused');
        const sixtyDaysStr  = (() => { const d = new Date(); d.setDate(d.getDate() + 60); return d.toISOString().slice(0, 10); })();
        const memberCard = (m) => {
          const nearExpiry = m.nearest_licence_expiry && m.nearest_licence_expiry <= sixtyDaysStr;
          return (
            <div key={m.member_id} style={{background:'#f8fafc',borderRadius:'10px',border:'1px solid #e2e8f0',padding:'1rem 1.25rem'}}>
              <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:'1rem',flexWrap:'wrap'}}>
                <div style={{flex:1}}>
                  <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222'}}>{m.first_name} {m.last_name}</div>
                  <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.1rem'}}>{m.city || 'Location not set'}</div>
                  {(m.email || m.phone) && (
                    <div style={{fontSize:'0.8rem',color:'#334155',marginTop:'0.2rem'}}>
                      {m.email && <a href={`mailto:${m.email}`} style={{color:'#1a52a8',textDecoration:'none'}}>{m.email}</a>}
                      {m.email && m.phone && <span style={{color:'#94a3b8'}}> · </span>}
                      {m.phone && <span>{m.phone}</span>}
                    </div>
                  )}
                  <div style={{marginTop:'0.35rem',display:'flex',flexWrap:'wrap',gap:'0.3rem'}}>
                    {(m.licence_types || []).map(l => (
                      <span key={l} style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#eff6ff',color:'#1a52a8'}}>{l}</span>
                    ))}
                    {nearExpiry && (
                      <span style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#fef9c3',color:'#854d0e'}}>
                        Licence expires {new Date(m.nearest_licence_expiry).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}
                      </span>
                    )}
                  </div>
                </div>
                <div style={{fontSize:'0.75rem',color:'#94a3b8',flexShrink:0,textAlign:'right'}}>
                  Joined {new Date(m.joined_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}
                </div>
              </div>
            </div>
          );
        };
        return (<>
          <div style={{display:'flex',gap:'0.75rem',flexWrap:'wrap',marginBottom:'1rem'}}>
            <select value={membersLicenceFilter} onChange={e=>setMembersLicenceFilter(e.target.value)}
              style={{padding:'0.45rem 0.75rem',borderRadius:'8px',border:'1px solid #e2e8f0',fontSize:'0.82rem',background:'#fff',fontFamily:'inherit',minWidth:'180px'}}>
              <option value="">All licence types</option>
              <option>Door Supervisor</option>
              <option>Security Guard</option>
              <option>CCTV Operator</option>
              <option>Close Protection</option>
              <option>Cash &amp; Valuables in Transit</option>
              <option>Key Holding</option>
            </select>
            <input value={membersCityFilter} onChange={e=>setMembersCityFilter(e.target.value)}
              placeholder="Town or city"
              style={{padding:'0.45rem 0.75rem',borderRadius:'8px',border:'1px solid #e2e8f0',fontSize:'0.82rem',fontFamily:'inherit',minWidth:'140px',flex:1}}/>
          </div>
          {membersLoading ? (
            <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.88rem'}}>Loading…</div>
          ) : (activeMembers.length === 0 && pausedMembers.length === 0) ? (
            <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.88rem'}}>
              {membersLicenceFilter || membersCityFilter ? 'No members match these filters.' : 'No active pool members yet. Pass accepted candidates to add them.'}
            </div>
          ) : (<>
            {activeMembers.length > 0 && (
              <div style={{display:'flex',flexDirection:'column',gap:'0.75rem',marginBottom: pausedMembers.length > 0 ? '1.5rem' : 0}}>
                {activeMembers.map(m => memberCard(m))}
              </div>
            )}
            {pausedMembers.length > 0 && (<>
              <div style={{fontSize:'0.78rem',fontWeight:700,color:'#94a3b8',textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:'0.5rem'}}>
                Paused ({pausedMembers.length})
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:'0.75rem'}}>
                {pausedMembers.map(m => (
                  <div key={m.member_id} style={{background:'#fffbeb',borderRadius:'10px',border:'1px solid #fde68a',padding:'1rem 1.25rem'}}>
                    <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:'1rem',flexWrap:'wrap'}}>
                      <div style={{flex:1}}>
                        <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222'}}>{m.first_name} {m.last_name}</div>
                        <div style={{fontSize:'0.78rem',color:'#92400e',marginTop:'0.15rem'}}>
                          {m.paused_reason === 'licence_expired' ? 'Licence expired' : m.paused_reason || 'Paused'}
                          {m.paused_at && ` — ${new Date(m.paused_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}`}
                        </div>
                        <div style={{marginTop:'0.35rem',display:'flex',flexWrap:'wrap',gap:'0.3rem'}}>
                          {(m.licence_types || []).map(l => (
                            <span key={l} style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#fef3c7',color:'#92400e'}}>{l}</span>
                          ))}
                        </div>
                      </div>
                      <div style={{fontSize:'0.75rem',color:'#94a3b8',flexShrink:0,textAlign:'right'}}>
                        Joined {new Date(m.joined_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>)}
          </>)}
        </>);
      })()}

      {poolView === 'callouts' && (<>
        <div style={{display:'flex',justifyContent:'flex-end',marginBottom:'1rem'}}>
          <button onClick={()=>{ setShowCalloutForm(true); setCalloutConfirm(false); }}
            style={{padding:'0.45rem 1.1rem',borderRadius:'8px',background:'#1a52a8',color:'#fff',border:'none',fontSize:'0.82rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
            + Send callout
          </button>
        </div>

        {showCalloutForm && (()=>{
          const SIA_LICENCES = ['Door Supervisor','Security Guard','CCTV Operator','Close Protection','Cash & Valuables in Transit','Key Holding'];
          const filteredCalloutMembers = calloutMembers.filter(m => {
            const licOk = calloutFilter.licenceTypes.length === 0 ||
              calloutFilter.licenceTypes.some(lt => (m.licence_types||[]).includes(lt));
            const cityOk = !calloutFilter.city ||
              (m.city||'').toLowerCase().includes(calloutFilter.city.toLowerCase());
            return licOk && cityOk;
          });
          const nSelected = calloutForm.selected_ids.length;
          const inputStyle = {display:'block',width:'100%',marginTop:'0.25rem',padding:'0.45rem 0.6rem',boxSizing:'border-box',borderRadius:'6px',border:'1px solid #e2e8f0',fontSize:'0.82rem',fontFamily:'inherit'};
          return (
          <div style={{background:'#f8fafc',borderRadius:'10px',border:'1px solid #e2e8f0',padding:'1.25rem',marginBottom:'1.25rem'}}>
            <div style={{fontWeight:700,fontSize:'0.88rem',color:'#0b1222',marginBottom:'0.75rem'}}>New shift callout</div>

            {/* Shift times */}
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.5rem',marginBottom:'0.5rem'}}>
              <label style={{fontSize:'0.78rem',color:'#475569',fontWeight:600}}>
                Shift start (UK time)
                <input type="datetime-local" value={calloutForm.shift_start}
                  onChange={e=>setCalloutForm(f=>({...f,shift_start:e.target.value}))} style={inputStyle}/>
              </label>
              <label style={{fontSize:'0.78rem',color:'#475569',fontWeight:600}}>
                Shift end (UK time)
                <input type="datetime-local" value={calloutForm.shift_end}
                  onChange={e=>setCalloutForm(f=>({...f,shift_end:e.target.value}))} style={inputStyle}/>
              </label>
            </div>

            {/* Role / site / rate */}
            <div style={{display:'grid',gridTemplateColumns:'2fr 1fr 1fr',gap:'0.5rem',marginBottom:'0.75rem'}}>
              <input value={calloutForm.job_summary} onChange={e=>setCalloutForm(f=>({...f,job_summary:e.target.value}))}
                placeholder="Role / job summary *"
                style={{padding:'0.45rem 0.6rem',borderRadius:'6px',border:'1px solid #e2e8f0',fontSize:'0.82rem',fontFamily:'inherit'}}/>
              <input value={calloutForm.site_town} onChange={e=>setCalloutForm(f=>({...f,site_town:e.target.value}))}
                placeholder="Site town / city *"
                style={{padding:'0.45rem 0.6rem',borderRadius:'6px',border:'1px solid #e2e8f0',fontSize:'0.82rem',fontFamily:'inherit'}}/>
              <div style={{display:'flex',alignItems:'center',border:'1px solid #e2e8f0',borderRadius:'6px',overflow:'hidden',background:'#fff'}}>
                <span style={{padding:'0.45rem 0.4rem 0.45rem 0.6rem',fontSize:'0.82rem',color:'#64748b',userSelect:'none'}}>£</span>
                <input value={calloutForm.rate} onChange={e=>setCalloutForm(f=>({...f,rate:e.target.value}))}
                  placeholder="14"
                  style={{flex:1,padding:'0.45rem 0.2rem',border:'none',outline:'none',fontSize:'0.82rem',fontFamily:'inherit',minWidth:0}}/>
                <span style={{padding:'0.45rem 0.6rem 0.45rem 0.2rem',fontSize:'0.82rem',color:'#64748b',userSelect:'none'}}>/hr</span>
              </div>
            </div>

            {/* Member filter controls */}
            <div style={{fontSize:'0.78rem',color:'#475569',fontWeight:600,marginBottom:'0.35rem'}}>Filter members to pick from:</div>
            <div style={{display:'flex',gap:'0.75rem',flexWrap:'wrap',marginBottom:'0.5rem',alignItems:'flex-start'}}>
              <div style={{display:'flex',flexDirection:'column',gap:'0.25rem'}}>
                {SIA_LICENCES.map(lt => (
                  <label key={lt} style={{display:'flex',alignItems:'center',gap:'0.4rem',fontSize:'0.78rem',cursor:'pointer',userSelect:'none'}}>
                    <input type="checkbox"
                      checked={calloutFilter.licenceTypes.includes(lt)}
                      onChange={e=>setCalloutFilter(f=>({...f,
                        licenceTypes: e.target.checked
                          ? [...f.licenceTypes, lt]
                          : f.licenceTypes.filter(x=>x!==lt)
                      }))}/>
                    {lt}
                  </label>
                ))}
              </div>
              <div style={{flex:1,minWidth:'120px'}}>
                <input value={calloutFilter.city} onChange={e=>setCalloutFilter(f=>({...f,city:e.target.value}))}
                  placeholder="Town or city"
                  style={{display:'block',width:'100%',boxSizing:'border-box',padding:'0.4rem 0.6rem',borderRadius:'6px',border:'1px solid #e2e8f0',fontSize:'0.78rem',fontFamily:'inherit'}}/>
              </div>
            </div>

            {/* Send to members list */}
            {calloutMembersLoading ? (
              <div style={{fontSize:'0.82rem',color:'#94a3b8',marginBottom:'0.75rem'}}>Loading members…</div>
            ) : calloutMembers.length === 0 ? (
              <div style={{fontSize:'0.82rem',color:'#94a3b8',marginBottom:'0.75rem'}}>No active members. Pass candidates first.</div>
            ) : (<>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'0.35rem'}}>
                <div style={{fontSize:'0.78rem',color:'#475569',fontWeight:600}}>
                  Send to members:
                  <span style={{fontWeight:400,color:nSelected>0?'#1a52a8':'#94a3b8',marginLeft:'0.4rem'}}>
                    {nSelected} selected
                  </span>
                </div>
                <div style={{display:'flex',gap:'0.75rem'}}>
                  <button onClick={()=>setCalloutForm(f=>({...f,
                    selected_ids:[...new Set([...f.selected_ids,...filteredCalloutMembers.map(m=>m.candidate_id)])]
                  }))} style={{background:'none',border:'none',color:'#1a52a8',fontSize:'0.78rem',cursor:'pointer',padding:0,fontFamily:'inherit'}}>
                    Select all shown
                  </button>
                  <button onClick={()=>setCalloutForm(f=>({...f,selected_ids:[]}))}
                    style={{background:'none',border:'none',color:'#94a3b8',fontSize:'0.78rem',cursor:'pointer',padding:0,fontFamily:'inherit'}}>
                    Clear
                  </button>
                </div>
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:'0.3rem',marginBottom:'0.75rem',maxHeight:'200px',overflowY:'auto',border:'1px solid #e2e8f0',borderRadius:'6px',padding:'0.5rem 0.75rem',background:'#fff'}}>
                {filteredCalloutMembers.length === 0 ? (
                  <div style={{fontSize:'0.78rem',color:'#94a3b8',padding:'0.25rem 0'}}>No members match these filters.</div>
                ) : filteredCalloutMembers.map(m => (
                  <label key={m.member_id} style={{display:'flex',alignItems:'center',gap:'0.5rem',fontSize:'0.82rem',cursor:'pointer',userSelect:'none'}}>
                    <input type="checkbox" checked={calloutForm.selected_ids.includes(m.candidate_id)}
                      onChange={e=>setCalloutForm(f=>({
                        ...f,
                        selected_ids: e.target.checked
                          ? [...f.selected_ids, m.candidate_id]
                          : f.selected_ids.filter(id=>id!==m.candidate_id)
                      }))}/>
                    <span>{m.first_name} {m.last_name}{m.city ? ` · ${m.city}` : ''}</span>
                    <span style={{marginLeft:'auto',display:'flex',gap:'0.25rem'}}>
                      {(m.licence_types||[]).map(lt=>(
                        <span key={lt} style={{fontSize:'0.62rem',fontWeight:700,padding:'0.1rem 0.4rem',borderRadius:'999px',background:'#eff6ff',color:'#1a52a8',whiteSpace:'nowrap'}}>{lt}</span>
                      ))}
                    </span>
                  </label>
                ))}
              </div>
            </>)}

            {/* Confirm / submit row */}
            {calloutConfirm ? (
              <div style={{display:'flex',gap:'0.5rem',alignItems:'center',flexWrap:'wrap'}}>
                <span style={{fontSize:'0.82rem',color:'#475569'}}>
                  Send callout to {nSelected} member{nSelected !== 1 ? 's' : ''}?
                </span>
                <button onClick={handleSendCallout} disabled={calloutSending}
                  style={{padding:'0.4rem 1rem',borderRadius:'8px',background:'#1a52a8',color:'#fff',border:'none',fontSize:'0.78rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',opacity:calloutSending?0.7:1}}>
                  {calloutSending ? 'Sending…' : 'Yes, send'}
                </button>
                <button onClick={()=>setCalloutConfirm(false)}
                  style={{padding:'0.4rem 0.9rem',borderRadius:'8px',background:'#f1f5f9',color:'#475569',border:'none',fontSize:'0.78rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                  Cancel
                </button>
              </div>
            ) : (
              <div style={{display:'flex',gap:'0.5rem'}}>
                <button onClick={()=>setCalloutConfirm(true)}
                  disabled={!calloutForm.shift_start||!calloutForm.shift_end||!calloutForm.job_summary||!calloutForm.site_town||nSelected===0}
                  style={{padding:'0.45rem 1.1rem',borderRadius:'8px',background:'#1a52a8',color:'#fff',border:'none',fontSize:'0.82rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',
                    opacity:(!calloutForm.shift_start||!calloutForm.shift_end||!calloutForm.job_summary||!calloutForm.site_town||nSelected===0)?0.5:1}}>
                  Send callout
                </button>
                <button onClick={()=>{ setShowCalloutForm(false); setCalloutConfirm(false); setCalloutFilter({licenceTypes:[],city:''}); }}
                  style={{padding:'0.45rem 0.9rem',borderRadius:'8px',background:'#f1f5f9',color:'#475569',border:'none',fontSize:'0.82rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                  Cancel
                </button>
              </div>
            )}
          </div>
          );
        })()}

        {calloutsLoading ? (
          <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.88rem'}}>Loading…</div>
        ) : callouts.length === 0 ? (
          <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.88rem'}}>No callouts sent yet.</div>
        ) : (
          <div style={{display:'flex',flexDirection:'column',gap:'0.75rem'}}>
            {callouts.map(c => {
              const isExpanded = expandedCalloutId === c.id;
              const detail = expandedCalloutData[c.id];
              const noReply = c.recipients.total - c.recipients.yes - c.recipients.no;
              const toggleExpand = async () => {
                if (isExpanded) { setExpandedCalloutId(null); return; }
                setExpandedCalloutId(c.id);
                if (!expandedCalloutData[c.id]) {
                  try {
                    const d = await getCalloutDetail(getToken, c.id);
                    setExpandedCalloutData(prev => ({ ...prev, [c.id]: d }));
                  } catch(e) { console.error('callout detail:', e); }
                }
              };
              return (
              <div key={c.id} style={{background:'#f8fafc',borderRadius:'10px',border:'1px solid #e2e8f0',overflow:'hidden'}}>
                {/* Summary row — click anywhere to expand */}
                <div onClick={toggleExpand} style={{padding:'1rem 1.25rem',cursor:'pointer',display:'flex',justifyContent:'space-between',alignItems:'flex-start',flexWrap:'wrap',gap:'0.5rem'}}>
                  <div>
                    <div style={{fontWeight:700,fontSize:'0.88rem',color:'#0b1222'}}>
                      {fmtShiftRange(c.shift_start, c.shift_end)}
                    </div>
                    <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.1rem'}}>
                      {c.job_summary} · {c.site_town}{c.rate ? ` · ${c.rate}` : ''}
                    </div>
                    <div style={{fontSize:'0.72rem',color:'#94a3b8',marginTop:'0.25rem'}}>
                      {c.recipients.yes} yes · {c.recipients.no} no · {noReply} no response
                    </div>
                  </div>
                  <div style={{display:'flex',alignItems:'center',gap:'0.5rem',flexShrink:0}} onClick={e=>e.stopPropagation()}>
                    {c.status === 'closed' ? (
                      <span style={{fontSize:'0.72rem',fontWeight:700,color:'#94a3b8',background:'#f1f5f9',padding:'0.2rem 0.6rem',borderRadius:'999px'}}>Closed</span>
                    ) : (
                      <button onClick={()=>handleCloseCallout(c.id)}
                        style={{padding:'0.3rem 0.75rem',borderRadius:'8px',background:'#f1f5f9',color:'#475569',border:'none',fontSize:'0.72rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                        Close
                      </button>
                    )}
                  </div>
                </div>
                {/* Expandable recipient detail */}
                {isExpanded && (
                  <div style={{borderTop:'1px solid #e2e8f0',background:'#fff',padding:'0.75rem 1.25rem'}}>
                    {!detail ? (
                      <div style={{fontSize:'0.78rem',color:'#94a3b8'}}>Loading…</div>
                    ) : detail.recipients.length === 0 ? (
                      <div style={{fontSize:'0.78rem',color:'#94a3b8'}}>No recipients.</div>
                    ) : (
                      <div style={{display:'flex',flexDirection:'column',gap:'0.35rem'}}>
                        {detail.recipients.map(r => (
                          <div key={r.candidate_id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'0.75rem',flexWrap:'wrap',fontSize:'0.8rem',padding:'0.25rem 0',borderBottom:'1px solid #f1f5f9'}}>
                            <div style={{fontWeight:600,color:'#0b1222',minWidth:'120px'}}>
                              {r.first_name} {r.last_name}
                              {r.phone && <span style={{fontWeight:400,color:'#1a52a8',marginLeft:'0.4rem'}}>{r.phone}</span>}
                            </div>
                            <div style={{display:'flex',gap:'0.75rem',alignItems:'center'}}>
                              <span style={{
                                fontWeight:700,fontSize:'0.72rem',padding:'0.15rem 0.55rem',borderRadius:'999px',
                                background: r.response==='yes' ? '#dcfce7' : r.response==='no' ? '#fee2e2' : '#f1f5f9',
                                color:      r.response==='yes' ? '#15803d' : r.response==='no' ? '#b91c1c' : '#94a3b8',
                              }}>
                                {r.response==='yes' ? 'Yes' : r.response==='no' ? 'No' : 'No reply'}
                              </span>
                              {r.responded_at && (
                                <span style={{fontSize:'0.7rem',color:'#94a3b8'}}>
                                  {new Date(r.responded_at).toLocaleString('en-GB',{timeZone:'Europe/London',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false})}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ); })}
          </div>
        )}
      </>)}

      {poolView === 'accepted' && (<>
        {acceptedLoading ? (
          <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.88rem'}}>Loading...</div>
        ) : accepted.length === 0 ? (
          <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.88rem'}}>No accepted invites yet.</div>
        ) : (
          <div style={{display:'flex',flexDirection:'column',gap:'0.75rem'}}>
            {accepted.map(a => (
              <div key={a.invite_id} style={{background:'#f8fafc',borderRadius:'10px',border:'1px solid #e2e8f0',padding:'1rem 1.25rem',display:'flex',flexDirection:'column',gap:'0.75rem'}}>
                <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:'1rem',flexWrap:'wrap'}}>
                  <div style={{flex:1}}>
                    <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222'}}>{a.first_name} {a.last_name}</div>
                    <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.1rem'}}>{a.city || 'Location not set'}</div>
                    <div style={{marginTop:'0.3rem',fontSize:'0.8rem',color:'#334155'}}>
                      <a href={`mailto:${a.email}`} style={{color:'#1a52a8',textDecoration:'none'}}>{a.email}</a>
                      {a.phone && <span style={{color:'#475569'}}> · {a.phone}</span>}
                    </div>
                    <div style={{marginTop:'0.4rem',display:'flex',flexWrap:'wrap',gap:'0.3rem'}}>
                      {(a.licence_types || []).map(l => (
                        <span key={l} style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#eff6ff',color:'#1a52a8'}}>{l}</span>
                      ))}
                    </div>
                  </div>
                  <div style={{fontSize:'0.75rem',color:'#94a3b8',flexShrink:0,textAlign:'right'}}>
                    Accepted {new Date(a.responded_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}
                  </div>
                </div>
                {noteFor === a.invite_id && (
                  <textarea value={outcomeNote} onChange={e=>setOutcomeNote(e.target.value)}
                    placeholder="Internal note (optional, not shown to candidate)"
                    rows={2}
                    style={{width:'100%',boxSizing:'border-box',borderRadius:'8px',border:'1px solid #e2e8f0',padding:'0.5rem 0.75rem',fontSize:'0.82rem',fontFamily:'inherit',resize:'vertical'}}/>
                )}
                {confirmOutcome?.inviteId === a.invite_id ? (
                  <div style={{display:'flex',gap:'0.5rem',alignItems:'center',flexWrap:'wrap'}}>
                    <span style={{fontSize:'0.78rem',color:'#64748b'}}>
                      {confirmOutcome.outcome === 'passed'
                        ? `Pass ${a.first_name}? This adds them to your pool.`
                        : `Mark ${a.first_name} as not for us?`}
                    </span>
                    <button onClick={()=>handleOutcome(a.invite_id, confirmOutcome.outcome)} disabled={outcomeSaving===a.invite_id}
                      style={{padding:'0.35rem 0.85rem',borderRadius:'8px',border:'none',fontSize:'0.78rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',
                        background: confirmOutcome.outcome==='passed' ? '#15803d' : '#475569', color:'#fff',
                        opacity: outcomeSaving===a.invite_id ? 0.7 : 1}}>
                      {outcomeSaving===a.invite_id ? 'Saving...' : confirmOutcome.outcome==='passed' ? 'Yes, pass' : 'Yes'}
                    </button>
                    <button onClick={()=>setConfirmOutcome(null)}
                      style={{padding:'0.35rem 0.85rem',borderRadius:'8px',background:'#f1f5f9',color:'#475569',border:'none',fontSize:'0.78rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div style={{display:'flex',gap:'0.5rem',flexWrap:'wrap',alignItems:'center'}}>
                    <button onClick={()=>setConfirmOutcome({inviteId:a.invite_id,outcome:'passed'})} disabled={outcomeSaving===a.invite_id}
                      style={{padding:'0.4rem 1rem',borderRadius:'8px',background:'#15803d',color:'#fff',border:'none',fontSize:'0.78rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',opacity:outcomeSaving===a.invite_id?0.7:1}}>
                      Pass
                    </button>
                    <button onClick={()=>setConfirmOutcome({inviteId:a.invite_id,outcome:'not_for_us'})} disabled={outcomeSaving===a.invite_id}
                      style={{padding:'0.4rem 1rem',borderRadius:'8px',background:'#f1f5f9',color:'#475569',border:'1px solid #e2e8f0',fontSize:'0.78rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',opacity:outcomeSaving===a.invite_id?0.7:1}}>
                      Not for us
                    </button>
                    <button onClick={()=>{ setNoteFor(noteFor===a.invite_id ? null : a.invite_id); setOutcomeNote(''); }}
                      style={{padding:'0.4rem 0.75rem',borderRadius:'8px',background:'transparent',color:'#94a3b8',border:'none',fontSize:'0.78rem',cursor:'pointer',fontFamily:'inherit'}}>
                      {noteFor===a.invite_id ? '− note' : '+ note'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </>)}
    </div>
  );
}

// ── SHIFTS TAB ────────────────────────────────────────────────────────────────
function ShiftsTab({ getToken }) {
  const LICENCE_OPTS  = ['Security Guard','Door Supervisor','CCTV Operator','Close Protection'];
  const PAY_OPTS      = [['next_day','Next day'],['weekly','Weekly'],['monthly','Monthly']];
  const RADIUS_OPTS   = [5,10,15,20,30];
  const emptyForm     = {site_postcode:'',site_town:'',shift_date:'',shift_start_time:'',shift_end_time:'',licence_types:[],rate_per_hour:'',pay_terms:'',radius_miles:15,notes:''};
  const emptyConfirm  = {site_name:'',site_address:'',report_to:'',escalation_contacts:'',site_tasks:''};

  // List
  const [shifts,      setShifts]      = React.useState([]);
  const [loadingList, setLoadingList] = React.useState(true);
  const [showForm,    setShowForm]    = React.useState(false);
  const [form,        setForm]        = React.useState(emptyForm);
  const [posting,     setPosting]     = React.useState(false);
  const [postMsg,     setPostMsg]     = React.useState(null); // {ok, text}

  // Detail
  const [detailId,         setDetailId]         = React.useState(null);
  const [detail,           setDetail]           = React.useState(null);
  const [detailLoading,    setDetailLoading]    = React.useState(false);
  const [overrideToList,   setOverrideToList]   = React.useState(false);

  // Confirm
  const [confirmForm,  setConfirmForm]  = React.useState(emptyConfirm);
  const [rtwCheck,     setRtwCheck]     = React.useState(false);
  const [badgeCheck,   setBadgeCheck]   = React.useState(false);
  const [confirming,   setConfirming]   = React.useState(false);
  const [confirmError, setConfirmError] = React.useState(null);
  const [siteSent,     setSiteSent]     = React.useState(null);

  // Choose / cancel
  const [choosing,       setChoosing]       = React.useState(null);
  const [cancelConfirm,  setCancelConfirm]  = React.useState(false);
  const [cancelling,     setCancelling]     = React.useState(false);

  React.useEffect(() => { loadList(); }, []);

  async function loadList() {
    setLoadingList(true);
    try {
      const d = await apiRequest('/api/shifts', 'GET', null, getToken);
      setShifts(d.shifts || []);
    } catch(e) { console.error(e); }
    setLoadingList(false);
  }

  async function openDetail(id) {
    setDetailId(id); setDetail(null); setDetailLoading(true);
    setConfirmForm(emptyConfirm); setRtwCheck(false); setBadgeCheck(false);
    setConfirmError(null); setCancelConfirm(false); setSiteSent(null); setOverrideToList(false);
    try {
      const d = await apiRequest(`/api/shifts/${id}`, 'GET', null, getToken);
      setDetail(d);
    } catch(e) { console.error(e); }
    setDetailLoading(false);
  }

  async function handlePost(e) {
    e.preventDefault(); setPosting(true); setPostMsg(null);
    try {
      const d = await apiRequest('/api/shifts', 'POST', {
        ...form, rate_per_hour: Number(form.rate_per_hour), radius_miles: Number(form.radius_miles),
      }, getToken);
      setPostMsg({ ok:true, text:`Alert sent to ${d.recipients_count} guard${d.recipients_count!==1?'s':''}.` });
      setForm(emptyForm); setShowForm(false); loadList();
    } catch(e) {
      const MAP = {
        postcode_not_found:"That postcode wasn't found — please check it.",
        shift_start_past:'The shift start is in the past. Choose a future date and time.',
        rate_limit:'You can post at most 10 shifts in 24 hours.',
        missing_times:'Please fill in date, start time and finish time.',
        missing_postcode:'Please enter the site postcode.',
        missing_licence_types:'Choose at least one licence type.',
        invalid_rate:'Enter a valid rate per hour.',
        shift_end_before_start:'Finish time must be after start.',
      };
      setPostMsg({ ok:false, text: MAP[e.code] || e.message || 'Something went wrong.' });
    }
    setPosting(false);
  }

  async function handleChoose(candidateId) {
    setChoosing(candidateId);
    try {
      await apiRequest(`/api/shifts/${detailId}/choose`, 'POST', { candidate_id: candidateId }, getToken);
      const d = await apiRequest(`/api/shifts/${detailId}`, 'GET', null, getToken);
      setDetail(d); setOverrideToList(false); setRtwCheck(false); setBadgeCheck(false); setConfirmError(null);
    } catch(e) { console.error(e); }
    setChoosing(null);
  }

  async function handleConfirm(e) {
    e.preventDefault(); setConfirming(true); setConfirmError(null);
    try {
      await apiRequest(`/api/shifts/${detailId}/confirm`, 'POST', confirmForm, getToken);
      setSiteSent(confirmForm); loadList();
      const d = await apiRequest(`/api/shifts/${detailId}`, 'GET', null, getToken);
      setDetail(d);
    } catch(e) {
      setConfirmError(e.code==='missing_fields'?'Site address and report to are required.': e.message||'Failed to confirm. Please try again.');
    }
    setConfirming(false);
  }

  async function handleCancel() {
    setCancelling(true);
    try {
      await apiRequest(`/api/shifts/${detailId}/cancel`, 'POST', {}, getToken);
      loadList();
      const d = await apiRequest(`/api/shifts/${detailId}`, 'GET', null, getToken);
      setDetail(d); setCancelConfirm(false);
    } catch(e) { console.error(e); }
    setCancelling(false);
  }

  // ── Shared styles ──────────────────────────────────────────────────────────
  const inp   = {width:'100%',padding:'0.6rem 0.75rem',borderRadius:6,border:'1px solid #cbd5e1',fontSize:'0.9rem',fontFamily:'inherit',color:'#0b1222',background:'#fff',boxSizing:'border-box'};
  const lbl   = {fontSize:'0.82rem',fontWeight:700,color:'#475569',display:'block',marginBottom:'0.25rem'};
  const mb    = n => ({marginBottom:n});
  const row2  = {display:'grid',gridTemplateColumns:'1fr 1fr',gap:'0.75rem'};
  const card  = {background:'#f8fafc',borderRadius:10,border:'1px solid #e2e8f0',padding:'1rem 1.25rem',marginBottom:'0.75rem'};
  const btnP  = {background:'#1a52a8',color:'#fff',fontWeight:700,fontSize:'0.9rem',padding:'0.7rem 1.5rem',borderRadius:8,border:'none',cursor:'pointer',fontFamily:'inherit'};
  const btnSm = {background:'#f1f5f9',color:'#475569',fontWeight:600,fontSize:'0.82rem',padding:'0.4rem 0.85rem',borderRadius:6,border:'1px solid #e2e8f0',cursor:'pointer',fontFamily:'inherit'};
  const btnG  = {background:'#15803d',color:'#fff',fontWeight:700,fontSize:'0.88rem',padding:'0.45rem 0.9rem',borderRadius:7,border:'none',cursor:'pointer',fontFamily:'inherit'};
  const btnR  = {background:'#fef2f2',color:'#b91c1c',fontWeight:700,fontSize:'0.82rem',padding:'0.4rem 0.85rem',borderRadius:6,border:'1px solid #fecaca',cursor:'pointer',fontFamily:'inherit'};

  function statusBadge(status) {
    const CFG = {open:{bg:'#dcfce7',c:'#15803d',t:'Open'},filled:{bg:'#eff6ff',c:'#1d4ed8',t:'Filled'},cancelled:{bg:'#f1f5f9',c:'#64748b',t:'Cancelled'},expired:{bg:'#f1f5f9',c:'#94a3b8',t:'Expired'}};
    const x = CFG[status]||CFG.expired;
    return <span style={{fontSize:'0.7rem',fontWeight:700,padding:'0.2rem 0.55rem',borderRadius:'999px',background:x.bg,color:x.c}}>{x.t}</span>;
  }

  function shiftLabel(s) {
    const toL = (d,o) => new Date(d).toLocaleString('en-GB',{timeZone:'Europe/London',...o});
    const day   = toL(s.shift_start,{weekday:'short',day:'numeric',month:'short'});
    const start = toL(s.shift_start,{hour:'2-digit',minute:'2-digit',hour12:false});
    const end   = toL(s.shift_end,  {hour:'2-digit',minute:'2-digit',hour12:false});
    return {day, times:`${start}–${end}`};
  }

  const isOvernight = form.shift_end_time && form.shift_start_time && form.shift_end_time < form.shift_start_time;

  // ── DETAIL VIEW ────────────────────────────────────────────────────────────
  if (detailId !== null) {
    const sh     = detail?.shift;
    const chosen = detail?.yes_responders?.find(r => r.is_chosen);
    const isOpen = sh?.status === 'open';
    const isFilled = sh?.status === 'filled';
    const fl = sh ? shiftLabel(sh) : {};
    const showResponders = isOpen && (!chosen || overrideToList);

    return (
      <div>
        <button style={{...btnSm,...mb('1rem')}} onClick={()=>{setDetailId(null);setDetail(null);}}>← Back to shifts</button>

        {detailLoading||!sh ? (
          <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8'}}>Loading…</div>
        ) : (<>
          {/* Header */}
          <div className="dash-card" style={mb('1rem')}>
            <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',flexWrap:'wrap',gap:'0.5rem'}}>
              <div>
                <div style={{fontWeight:800,fontSize:'1rem',color:'#0b1222'}}>{sh.site_town}</div>
                <div style={{fontSize:'0.85rem',color:'#64748b',marginTop:'0.15rem'}}>{fl.day} · {fl.times}</div>
                <div style={{fontSize:'0.82rem',color:'#64748b',marginTop:'0.1rem'}}>£{sh.rate_per_hour}/hr · {(sh.licence_types||[]).join(', ')}</div>
              </div>
              <div style={{display:'flex',gap:'0.5rem',alignItems:'center',flexWrap:'wrap'}}>
                {statusBadge(sh.status)}
                {isOpen && !cancelConfirm && (
                  <button style={btnR} onClick={()=>setCancelConfirm(true)}>Cancel shift</button>
                )}
              </div>
            </div>
            {cancelConfirm && isOpen && (
              <div style={{marginTop:'1rem',padding:'0.75rem',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:8}}>
                <div style={{fontSize:'0.88rem',color:'#b91c1c',fontWeight:700,...mb('0.4rem')}}>Cancel this shift?</div>
                <div style={{fontSize:'0.82rem',color:'#64748b',...mb('0.75rem')}}>Guards who said yes will be notified.</div>
                <div style={{display:'flex',gap:'0.5rem'}}>
                  <button style={{...btnR,background:'#b91c1c',color:'#fff'}} onClick={handleCancel} disabled={cancelling}>{cancelling?'Cancelling…':'Yes, cancel it'}</button>
                  <button style={btnSm} onClick={()=>setCancelConfirm(false)}>Keep it</button>
                </div>
              </div>
            )}
          </div>

          {/* Response counts */}
          {detail.responses && (
            <div style={{display:'flex',gap:'1.5rem',fontSize:'0.82rem',color:'#64748b',...mb('1rem')}}>
              <span><strong style={{color:'#15803d'}}>{detail.responses.yes}</strong> want it</span>
              <span><strong style={{color:'#64748b'}}>{detail.responses.no}</strong> no</span>
              <span><strong style={{color:'#94a3b8'}}>{detail.responses.none}</strong> no reply</span>
            </div>
          )}

          {/* No replies yet */}
          {isOpen && !chosen && (detail.yes_responders||[]).length===0 && (
            <div style={{...card,textAlign:'center',color:'#94a3b8',fontSize:'0.88rem'}}>No replies yet. Guards usually reply within an hour.</div>
          )}

          {/* Responders list (no choice yet, or overriding) */}
          {showResponders && (detail.yes_responders||[]).length>0 && (
            <div>
              {overrideToList && chosen && (
                <button style={{...btnSm,...mb('0.75rem')}} onClick={()=>setOverrideToList(false)}>← Back to {chosen.full_name?.split(' ')[0]}</button>
              )}
              <div style={{fontWeight:700,fontSize:'0.85rem',color:'#475569',...mb('0.5rem')}}>
                {detail.yes_responders.length} guard{detail.yes_responders.length!==1?'s':''} want this shift
              </div>
              {detail.yes_responders.map(r => (
                <div key={r.candidate_id} style={card}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:'0.75rem'}}>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222',display:'flex',alignItems:'center',gap:'0.4rem',flexWrap:'wrap'}}>
                        {r.name}
                        {r.bs7858_ready && <span style={{fontSize:'0.68rem',fontWeight:700,padding:'0.15rem 0.4rem',borderRadius:'999px',background:'#f0fdf4',color:'#15803d',border:'1px solid #bbf7d0'}}>BS7858 Ready</span>}
                        {r.is_chosen && !overrideToList && <span style={{fontSize:'0.68rem',fontWeight:700,padding:'0.15rem 0.4rem',borderRadius:'999px',background:'#eff6ff',color:'#1d4ed8'}}>Selected</span>}
                      </div>
                      <div style={{fontSize:'0.8rem',color:'#64748b',marginTop:'0.2rem'}}>
                        {(r.covering_licences||[]).join(', ')}{r.years_experience&&` · ${r.years_experience}`}{r.distance_miles!=null&&` · ${r.distance_miles}mi away`}
                      </div>
                      <div style={{fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.15rem'}}>
                        Replied {r.responded_at?new Date(r.responded_at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'—'}
                      </div>
                    </div>
                    <button style={{...btnG,flexShrink:0}} onClick={()=>handleChoose(r.candidate_id)} disabled={choosing!==null}>
                      {choosing===r.candidate_id?'Choosing…':'Choose'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Chosen panel (open shift, not overriding) */}
          {chosen && isOpen && !overrideToList && (
            <div>
              <div style={{fontWeight:700,fontSize:'0.85rem',color:'#475569',...mb('0.5rem')}}>Selected guard</div>
              <div style={{...card,border:'1px solid #bbf7d0',background:'#f0fdf4',...mb('1rem')}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:'0.5rem',flexWrap:'wrap'}}>
                  <div>
                    <div style={{fontWeight:800,fontSize:'0.95rem',color:'#0b1222'}}>{chosen.full_name}</div>
                    <a href={`tel:${chosen.phone}`} style={{fontSize:'0.88rem',color:'#1a52a8',fontWeight:700,display:'block',marginTop:'0.15rem'}}>{chosen.phone}</a>
                    <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.15rem'}}>
                      {(chosen.covering_licences||[]).join(', ')}{chosen.licence_expiry&&` · Expires ${new Date(chosen.licence_expiry).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}`}
                    </div>
                    <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.1rem'}}>{chosen.rtw_proof||'—'}</div>
                  </div>
                  <button style={btnSm} onClick={()=>setOverrideToList(true)}>Choose someone else</button>
                </div>
              </div>

              {/* RTW + badge checkboxes */}
              <div style={{...card,background:'#fffbeb',border:'1px solid #fde68a',...mb('1rem')}}>
                <div style={{fontWeight:700,fontSize:'0.85rem',color:'#92400e',...mb('0.75rem')}}>Before they start, you must:</div>
                <label style={{display:'flex',gap:'0.75rem',alignItems:'flex-start',...mb('0.6rem'),cursor:'pointer'}}>
                  <input type="checkbox" checked={rtwCheck} onChange={e=>setRtwCheck(e.target.checked)} style={{marginTop:'0.15rem',flexShrink:0}}/>
                  <span style={{fontSize:'0.85rem',color:'#64748b',lineHeight:1.6}}>
                    Check right to work: <a href="https://www.gov.uk/view-right-to-work" target="_blank" rel="noreferrer" style={{color:'#1a52a8'}}>share code at gov.uk/view-right-to-work</a>, or see their original passport
                  </span>
                </label>
                <label style={{display:'flex',gap:'0.75rem',alignItems:'flex-start',cursor:'pointer'}}>
                  <input type="checkbox" checked={badgeCheck} onChange={e=>setBadgeCheck(e.target.checked)} style={{marginTop:'0.15rem',flexShrink:0}}/>
                  <span style={{fontSize:'0.85rem',color:'#64748b',lineHeight:1.6}}>On arrival, check their face matches the SIA badge</span>
                </label>
              </div>

              {/* Confirm form */}
              <form onSubmit={handleConfirm}>
                <div style={{fontWeight:700,fontSize:'0.85rem',color:'#475569',...mb('0.75rem')}}>Send site details to guard</div>
                <div style={mb('0.75rem')}>
                  <label style={lbl}>Site name</label>
                  <input style={inp} value={confirmForm.site_name} onChange={e=>setConfirmForm({...confirmForm,site_name:e.target.value})} placeholder="e.g. Merry Hill Shopping Centre"/>
                </div>
                <div style={mb('0.75rem')}>
                  <label style={lbl}>Site address <span style={{color:'#b91c1c'}}>*</span></label>
                  <input style={inp} required value={confirmForm.site_address} onChange={e=>setConfirmForm({...confirmForm,site_address:e.target.value})} placeholder="Full address"/>
                </div>
                <div style={mb('0.75rem')}>
                  <label style={lbl}>Report to <span style={{color:'#b91c1c'}}>*</span></label>
                  <input style={inp} required value={confirmForm.report_to} onChange={e=>setConfirmForm({...confirmForm,report_to:e.target.value})} placeholder="Name and/or number on arrival"/>
                </div>
                <div style={mb('0.75rem')}>
                  <label style={lbl}>Escalation contacts</label>
                  <input style={inp} value={confirmForm.escalation_contacts} onChange={e=>setConfirmForm({...confirmForm,escalation_contacts:e.target.value})} placeholder="Emergency or out-of-hours contacts"/>
                </div>
                <div style={mb('1rem')}>
                  <label style={lbl}>Site tasks</label>
                  <textarea style={{...inp,resize:'vertical',minHeight:68}} value={confirmForm.site_tasks} onChange={e=>setConfirmForm({...confirmForm,site_tasks:e.target.value})} placeholder="What the guard needs to do"/>
                </div>
                {confirmError && <div style={{color:'#b91c1c',fontSize:'0.85rem',...mb('0.75rem')}}>{confirmError}</div>}
                <button type="submit" style={{...btnP,opacity:(!rtwCheck||!badgeCheck)?0.4:1}} disabled={!rtwCheck||!badgeCheck||confirming}>
                  {confirming?'Confirming…':'Confirm and send site details'}
                </button>
                <div style={{fontSize:'0.78rem',color:'#94a3b8',marginTop:'0.5rem'}}>Everyone else who said yes is told the shift is filled.</div>
              </form>
            </div>
          )}

          {/* Filled state */}
          {isFilled && chosen && (
            <div>
              <div style={{fontWeight:700,fontSize:'0.85rem',color:'#475569',...mb('0.5rem')}}>Booked guard</div>
              <div style={{...card,border:'1px solid #bbf7d0',background:'#f0fdf4',...mb('1rem')}}>
                <div style={{fontWeight:800,fontSize:'0.95rem',color:'#0b1222'}}>{chosen.full_name}</div>
                <a href={`tel:${chosen.phone}`} style={{fontSize:'0.88rem',color:'#1a52a8',fontWeight:700,display:'block',marginTop:'0.15rem'}}>{chosen.phone}</a>
                <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.15rem'}}>
                  {(chosen.covering_licences||[]).join(', ')}{chosen.licence_expiry&&` · Expires ${new Date(chosen.licence_expiry).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}`}
                </div>
                <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.1rem'}}>{chosen.rtw_proof||'—'}</div>
              </div>
              {siteSent ? (
                <div style={card}>
                  <div style={{fontWeight:700,fontSize:'0.85rem',color:'#475569',...mb('0.5rem')}}>Site details sent</div>
                  {siteSent.site_name&&<div style={{fontSize:'0.85rem',color:'#0b1222',...mb('0.25rem')}}><strong>Site:</strong> {siteSent.site_name}</div>}
                  <div style={{fontSize:'0.85rem',color:'#0b1222',...mb('0.25rem')}}><strong>Address:</strong> {siteSent.site_address}</div>
                  <div style={{fontSize:'0.85rem',color:'#0b1222',...mb('0.25rem')}}><strong>Report to:</strong> {siteSent.report_to}</div>
                  {siteSent.escalation_contacts&&<div style={{fontSize:'0.85rem',color:'#0b1222',...mb('0.25rem')}}><strong>Escalation:</strong> {siteSent.escalation_contacts}</div>}
                  {siteSent.site_tasks&&<div style={{fontSize:'0.85rem',color:'#0b1222',...mb('0.25rem')}}><strong>Tasks:</strong> {siteSent.site_tasks}</div>}
                </div>
              ) : (
                <div style={{fontSize:'0.82rem',color:'#64748b'}}>Site details have been sent to {chosen.full_name?.split(' ')[0]} by email.</div>
              )}
            </div>
          )}
        </>)}
      </div>
    );
  }

  // ── LIST VIEW ──────────────────────────────────────────────────────────────
  return (
    <div>
      {postMsg?.ok && (
        <div style={{background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:8,padding:'0.75rem 1rem',...mb('1rem'),fontSize:'0.88rem',color:'#15803d',fontWeight:600}}>
          {postMsg.text}
        </div>
      )}

      <div style={mb('1rem')}>
        <button style={btnP} onClick={()=>{setShowForm(!showForm);setPostMsg(null);}}>
          {showForm?'Cancel':'Post a shift'}
        </button>
      </div>

      {showForm && (
        <div className="dash-card" style={mb('1rem')}>
          <div style={{fontWeight:700,fontSize:'0.95rem',color:'#0b1222',...mb('1rem')}}>New shift alert</div>
          <form onSubmit={handlePost}>
            <div style={mb('0.75rem')}>
              <label style={lbl}>Site postcode <span style={{color:'#b91c1c'}}>*</span></label>
              <input style={inp} value={form.site_postcode} onChange={e=>setForm({...form,site_postcode:e.target.value.toUpperCase()})} placeholder="e.g. B1 1BB" required/>
              <div style={{fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.25rem'}}>Officers don't see the postcode.</div>
            </div>
            <div style={mb('0.75rem')}>
              <label style={lbl}>Town officers will see (optional)</label>
              <input style={inp} value={form.site_town} maxLength={60} onChange={e=>setForm({...form,site_town:e.target.value})} placeholder="Leave blank to use the council area"/>
            </div>
            <div style={{...row2,...mb('0.75rem')}}>
              <div>
                <label style={lbl}>Date <span style={{color:'#b91c1c'}}>*</span></label>
                <input style={inp} type="date" value={form.shift_date} onChange={e=>setForm({...form,shift_date:e.target.value})} required/>
              </div>
              <div>
                <label style={lbl}>Start <span style={{color:'#b91c1c'}}>*</span></label>
                <input style={inp} type="time" value={form.shift_start_time} onChange={e=>setForm({...form,shift_start_time:e.target.value})} required/>
              </div>
            </div>
            <div style={mb('0.75rem')}>
              <label style={lbl}>Finish <span style={{color:'#b91c1c'}}>*</span></label>
              <input style={inp} type="time" value={form.shift_end_time} onChange={e=>setForm({...form,shift_end_time:e.target.value})} required/>
              {isOvernight && <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.25rem'}}>Finishes next day</div>}
            </div>
            <div style={mb('0.75rem')}>
              <label style={lbl}>Licence needed <span style={{color:'#b91c1c'}}>*</span></label>
              <div style={{display:'flex',flexDirection:'column',gap:'0.4rem',marginTop:'0.25rem'}}>
                {LICENCE_OPTS.map(lt=>(
                  <label key={lt} style={{display:'flex',gap:'0.5rem',alignItems:'center',cursor:'pointer',fontSize:'0.88rem',color:'#0b1222'}}>
                    <input type="checkbox" checked={form.licence_types.includes(lt)} onChange={e=>setForm({...form,licence_types:e.target.checked?[...form.licence_types,lt]:form.licence_types.filter(x=>x!==lt)})}/>
                    {lt}
                  </label>
                ))}
              </div>
              <div style={{fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.4rem'}}>Security Guard shifts also go to Door Supervisor and Close Protection holders.</div>
            </div>
            <div style={{...row2,...mb('0.75rem')}}>
              <div>
                <label style={lbl}>Rate per hour (£) <span style={{color:'#b91c1c'}}>*</span></label>
                <input style={inp} type="number" min="1" step="0.01" value={form.rate_per_hour} onChange={e=>setForm({...form,rate_per_hour:e.target.value})} placeholder="e.g. 13.50" required/>
              </div>
              <div>
                <label style={lbl}>Paid <span style={{color:'#b91c1c'}}>*</span></label>
                <select style={inp} value={form.pay_terms} onChange={e=>setForm({...form,pay_terms:e.target.value})} required>
                  <option value="">Select…</option>
                  {PAY_OPTS.map(([v,l])=><option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            </div>
            <div style={mb('0.75rem')}>
              <label style={lbl}>Alert guards within</label>
              <select style={inp} value={form.radius_miles} onChange={e=>setForm({...form,radius_miles:Number(e.target.value)})}>
                {RADIUS_OPTS.map(r=><option key={r} value={r}>{r} miles</option>)}
              </select>
            </div>
            <div style={mb('1rem')}>
              <label style={lbl}>Notes (optional)</label>
              <textarea style={{...inp,resize:'vertical',minHeight:60}} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="Anything the guard should know"/>
              <div style={{fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.25rem'}}>Officers see this in the alert. Leave out the site name.</div>
            </div>
            {postMsg?.ok===false && <div style={{color:'#b91c1c',fontSize:'0.85rem',...mb('0.75rem')}}>{postMsg.text}</div>}
            <button type="submit" style={btnP} disabled={posting}>{posting?'Sending…':'Send shift alert'}</button>
            <div style={{fontSize:'0.78rem',color:'#94a3b8',marginTop:'0.5rem'}}>You check right to work before confirming a guard.</div>
          </form>
        </div>
      )}

      {loadingList ? (
        <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8'}}>Loading…</div>
      ) : shifts.length===0 ? (
        <div style={{...card,textAlign:'center',color:'#94a3b8',fontSize:'0.88rem'}}>No shifts yet. Post one above.</div>
      ) : (
        <div>
          {shifts.map(shift=>{
            const fl=shiftLabel(shift);
            return (
              <div key={shift.id} style={{...card,cursor:'pointer'}} onClick={()=>openDetail(shift.id)}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:'0.75rem'}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontWeight:700,fontSize:'0.92rem',color:'#0b1222'}}>{shift.site_town}</div>
                    <div style={{fontSize:'0.8rem',color:'#64748b',marginTop:'0.15rem'}}>{fl.day} · {fl.times} · £{shift.rate_per_hour}/hr</div>
                    <div style={{fontSize:'0.75rem',color:'#94a3b8',marginTop:'0.25rem'}}>
                      <span style={{marginRight:'0.6rem'}}>{shift.responses?.yes||0} want it</span>
                      <span style={{marginRight:'0.6rem'}}>{shift.responses?.no||0} no</span>
                      <span>{shift.responses?.none||0} no reply</span>
                    </div>
                  </div>
                  <div style={{flexShrink:0}}>{statusBadge(shift.status)}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EmployerDashboard() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const [employer, setEmployer] = React.useState(null);
  const [jobs, setJobs] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [showPostJob, setShowPostJob] = React.useState(false);
  const [editJob, setEditJob] = React.useState(null);
  const [selectedJob, setSelectedJob] = React.useState(null);
  const [applicants, setApplicants] = React.useState({});
  const [loadingApplicants, setLoadingApplicants] = React.useState(false);
  const [viewingApplicant, setViewingApplicant] = React.useState(null);
  const [pauseModal, setPauseModal] = React.useState(null); // { jobId, jobTitle }
  const [pauseReason, setPauseReason] = React.useState('');
  const [pauseNotes, setPauseNotes] = React.useState('');
  const [statusUpdating, setStatusUpdating] = React.useState(null);
  const [poolTab, setPoolTab] = React.useState('jobs');
  const [activeTab, setActiveTab] = React.useState('all');
  const [rejectConfirm, setRejectConfirm] = React.useState(null);
  const [updatingApp, setUpdatingApp] = React.useState(null);
  const [appError, setAppError] = React.useState(null);

  const PAUSE_REASONS = [
    'Role filled externally',
    'Role filled via UKSecurityJobs',
    'Budget freeze',
    'Role requirements changed',
    'On hold — internal review',
    'Other',
  ];

  React.useEffect(() => {
    async function load() {
      try {
        const res = await apiRequest('/api/employers/me', 'GET', null, getToken);
        setEmployer(res.employer);
        if (res.employer) {
          const jobsRes = await apiRequest('/api/employers/jobs', 'GET', null, getToken);
          setJobs(jobsRes.jobs || []);
        }
      } catch(err) { console.error(err); }
      setLoading(false);
    }
    load();
  }, []);

  const loadApplicants = async (jobId) => {
    if (jobId !== selectedJob) { setActiveTab('all'); setAppError(null); }
    if (applicants[jobId]) { setSelectedJob(jobId === selectedJob ? null : jobId); return; }
    setLoadingApplicants(true);
    setSelectedJob(jobId);
    try {
      const res = await apiRequest(`/api/employers/jobs/${jobId}/applicants`, 'GET', null, getToken);
      if (res.error) {
        setAppError(`Could not load applicants: ${res.error}`);
      } else {
        setApplicants(prev => ({ ...prev, [jobId]: res.applicants || [] }));
      }
    } catch(e) {
      console.error(e);
      setAppError('Could not load applicants. Please try again.');
    }
    setLoadingApplicants(false);
  };

  const updateApplicationStatus = async (applicationId, status, jobId) => {
    setUpdatingApp(applicationId);
    setAppError(null);
    try {
      const res = await apiRequest(`/api/employers/applications/${applicationId}`, 'PATCH', { status }, getToken);
      if (res.success) {
        setApplicants(prev => ({
          ...prev,
          [jobId]: prev[jobId].map(a => a.id === applicationId ? { ...a, status } : a),
        }));
      } else {
        setAppError('Failed to update status. Please try again.');
      }
    } catch(e) {
      console.error(e);
      setAppError('Failed to update status. Please try again.');
    }
    setUpdatingApp(null);
  };

  const updateJobStatus = async (jobId, status, reason, notes) => {
    setStatusUpdating(jobId);
    try {
      const res = await apiRequest(`/api/employers/jobs/${jobId}/status`, 'PATCH', {
        status,
        pause_reason: reason || undefined,
        pause_notes: notes || undefined,
      }, getToken);
      if (res.success) {
        setJobs(prev => prev.map(j => j.id === jobId ? { ...j, ...res.job } : j));
        setPauseModal(null);
        setPauseReason('');
        setPauseNotes('');
      }
    } catch(e) { console.error(e); }
    setStatusUpdating(null);
  };

  const handleStatusUpdate = (applicationId, newStatus) => {
    setApplicants(prev => {
      const updated = { ...prev };
      Object.keys(updated).forEach(jobId => {
        updated[jobId] = updated[jobId].map(a => a.id === applicationId ? { ...a, status: newStatus } : a);
      });
      return updated;
    });
  };

  const statusBadge = (status) => {
    const cfg = {
      active: { bg:'#dcfce7', color:'#15803d', label:'Live' },
      paused: { bg:'#fef9c3', color:'#854d0e', label:'Paused' },
      ended: { bg:'#f1f5f9', color:'#64748b', label:'Ended' },
    };
    const c = cfg[status] || cfg.ended;
    return <span style={{fontSize:'0.72rem',fontWeight:700,padding:'0.25rem 0.625rem',borderRadius:'999px',background:c.bg,color:c.color}}>{c.label}</span>;
  };

  const daysLeft = (expiresAt) => {
    if (!expiresAt) return null;
    const days = Math.ceil((new Date(expiresAt) - new Date()) / (1000*60*60*24));
    return days;
  };

  const APP_TABS = [
    { key:'all', label:'All' },
    { key:'applied', label:'New', statuses:['applied'] },
    { key:'shortlisted', label:'Shortlisted', statuses:['shortlisted'] },
    { key:'interview', label:'Interview', statuses:['interview_proposed','interview_confirmed','interview_completed'] },
    { key:'offered', label:'Offered', statuses:['offered'] },
    { key:'rejected', label:'Rejected', statuses:['rejected'] },
    { key:'no_show', label:'No-show', statuses:['no_show'] },
    { key:'withdrawn', label:'Withdrawn', statuses:['withdrawn'] },
  ];
  const APP_TERMINAL = ['rejected','no_show','withdrawn'];
  const APP_STATUS_PILL = {
    applied:{bg:'#eff6ff',color:'#1d4ed8',label:'New'},
    shortlisted:{bg:'#f0fdf4',color:'#15803d',label:'Shortlisted'},
    interview_proposed:{bg:'#fffbeb',color:'#92400e',label:'Interview invited'},
    interview_confirmed:{bg:'#fffbeb',color:'#92400e',label:'Interview confirmed'},
    interview_completed:{bg:'#f1f5f9',color:'#475569',label:'Interviewed'},
    offered:{bg:'#fdf4ff',color:'#7e22ce',label:'Offered'},
    rejected:{bg:'#fef2f2',color:'#b91c1c',label:'Rejected'},
    no_show:{bg:'#fdf4ff',color:'#7c3aed',label:'No-show'},
    withdrawn:{bg:'#f1f5f9',color:'#64748b',label:'Withdrawn'},
  };

  if (loading) return <div style={{textAlign:'center',padding:'4rem',color:'#64748b'}}>Loading...</div>;

  if (!employer) return (
    <div className="page" style={{background:'var(--off)'}}>
      <Nav/>
      <div className="dashboard">
        <div className="dash-header">
          <div className="dash-greeting">Welcome, {user?.firstName || 'there'}</div>
          <div className="dash-sub">Register your company to start posting verified security jobs.</div>
        </div>
        <EmployerRegisterForm onSaved={(e) => { setEmployer(e); }} getToken={getToken}/>
      </div>
    </div>
  );

  return (
    <div className="page" style={{background:'var(--off)'}}>
      <Nav/>
      <div className="dashboard">
        <div className="dash-header">
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:'1rem'}}>
            <div style={{display:'flex',alignItems:'center',gap:'1rem'}}>
              {employer.logo_url && (
                <img src={employer.logo_url} alt={employer.company_name} style={{width:'52px',height:'52px',borderRadius:'10px',objectFit:'contain',border:'1px solid #e2e8f0',background:'#f8fafc',padding:'4px'}}/>
              )}
              <div>
                <div className="dash-greeting">{employer.company_name}</div>
                <div className="dash-sub">Employer Dashboard · {jobs.filter(j=>j.status==='active').length} active job{jobs.filter(j=>j.status==='active').length!==1?'s':''}</div>
              </div>
            </div>
            <div style={{display:'flex',gap:'0.75rem',alignItems:'center'}}>
              <LogoUpload currentUrl={employer.logo_url} getToken={getToken} onUploaded={url=>setEmployer({...employer,logo_url:url})}/>
              <button className="btn-next" onClick={() => { setEditJob(null); setShowPostJob(true); }}>+ Post a Job</button>
            </div>
          </div>
        </div>

        {(showPostJob || editJob) && (
          <PostJobForm
            employerName={employer.company_name}
            getToken={getToken}
            editJob={editJob}
            onSaved={(job) => {
              if (editJob) {
                setJobs(jobs.map(j => j.id === job.id ? job : j));
                setEditJob(null);
              } else {
                setJobs([job, ...jobs]);
                setShowPostJob(false);
              }
            }}
            onCancel={() => { setShowPostJob(false); setEditJob(null); }}
          />
        )}

        {/* Tab switcher — always visible */}
        <div style={{display:'flex',gap:'0.5rem',marginBottom:'1rem',flexWrap:'wrap'}}>
          <button onClick={()=>setPoolTab('jobs')}
            style={{padding:'0.5rem 1.25rem',borderRadius:'8px',border:'none',background:poolTab==='jobs'?'#0b1222':'#f1f5f9',color:poolTab==='jobs'?'#fff':'#475569',fontWeight:700,fontSize:'0.85rem',cursor:'pointer',fontFamily:'inherit'}}>
            Jobs
          </button>
          {employer.talent_pool_enabled && (
            <button onClick={()=>setPoolTab('pool')}
              style={{padding:'0.5rem 1.25rem',borderRadius:'8px',border:'none',background:poolTab==='pool'?'#0b1222':'#f1f5f9',color:poolTab==='pool'?'#fff':'#475569',fontWeight:700,fontSize:'0.85rem',cursor:'pointer',fontFamily:'inherit'}}>
              Talent Pool
            </button>
          )}
          <button onClick={()=>setPoolTab('shifts')}
            style={{padding:'0.5rem 1.25rem',borderRadius:'8px',border:'none',background:poolTab==='shifts'?'#0b1222':'#f1f5f9',color:poolTab==='shifts'?'#fff':'#475569',fontWeight:700,fontSize:'0.85rem',cursor:'pointer',fontFamily:'inherit'}}>
            Shifts
          </button>
        </div>

        {poolTab === 'pool' && employer.talent_pool_enabled && (
          <TalentPoolTab getToken={getToken}/>
        )}

        {poolTab === 'shifts' && (
          employer.verified
            ? <ShiftsTab getToken={getToken}/>
            : <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'10px',padding:'1.5rem',textAlign:'center',color:'#64748b',fontSize:'0.95rem'}}>
                Shifts are available once your account has been verified. We'll email you when it's approved.
              </div>
        )}

        {poolTab === 'jobs' && (<>{/* Job listings + applicants */}
        <div className="dash-card">
          <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222',marginBottom:'1.25rem'}}>Your Job Postings</div>
          {jobs.length === 0 ? (
            <div style={{textAlign:'center',padding:'2rem',color:'#94a3b8',fontSize:'0.88rem'}}>
              No jobs posted yet. Click <strong>+ Post a Job</strong> to get started.
            </div>
          ) : (
            <div style={{display:'flex',flexDirection:'column',gap:'0.75rem'}}>
              {jobs.map(job => {
                const jobApplicants = applicants[job.id] || [];
                const isSelected = selectedJob === job.id;
                const statusColors = { applied:'#1d4ed8', shortlisted:'#15803d', interview_scheduled:'#854d0e', rejected:'#dc2626', no_show:'#7c3aed' };
                return (
                  <div key={job.id} style={{background:'#f8fafc',borderRadius:'10px',border:`1px solid ${job.status==='paused'?'#fde68a':job.status==='ended'?'#e2e8f0':'#e2e8f0'}`,overflow:'hidden'}}>
                    <div style={{padding:'1rem 1.25rem'}}>
                      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:'1rem'}}>
                        <div style={{flex:1}}>
                          <div style={{fontWeight:700,fontSize:'0.95rem',color:'#0b1222'}}>{job.title}</div>
                          <div style={{fontSize:'0.78rem',color:'#64748b',marginTop:'0.2rem'}}>
                            {job.location} · {job.employment_type} · {job.rate_from && `£${job.rate_from}${job.rate_to?'–£'+job.rate_to:''}/hr`}
                          </div>
                          <div style={{marginTop:'0.4rem',display:'flex',flexWrap:'wrap',gap:'0.3rem',alignItems:'center'}}>
                            {statusBadge(job.status)}
                            {(job.licences_required||[]).map(l => (
                              <span key={l} style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#eff6ff',color:'#1a52a8'}}>{l}</span>
                            ))}
                            {job.status==='active' && daysLeft(job.expires_at) !== null && daysLeft(job.expires_at) <= 7 && (
                              <span style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#fef2f2',color:'#b91c1c'}}>
                                Expires in {daysLeft(job.expires_at)} day{daysLeft(job.expires_at)!==1?'s':''}
                              </span>
                            )}
                            {job.status==='paused' && job.pause_reason && (
                              <span style={{fontSize:'0.72rem',color:'#854d0e',marginLeft:'0.25rem'}}>— {job.pause_reason}</span>
                            )}
                          </div>
                        </div>
                        <div style={{display:'flex',flexDirection:'column',alignItems:'flex-end',gap:'0.4rem'}}>
                          <button onClick={() => selectedJob===job.id ? setSelectedJob(null) : loadApplicants(job.id)}
                            style={{background:selectedJob===job.id?'#0b1222':'#eff6ff',color:selectedJob===job.id?'#fff':'#1a52a8',border:'none',borderRadius:'7px',padding:'0.4rem 0.875rem',fontSize:'0.78rem',fontWeight:700,cursor:'pointer'}}>
                            {selectedJob===job.id ? 'Hide' : `Applicants (${Array.isArray(job.job_applications)?job.job_applications[0]?.count||0:0})`}
                          </button>
                          <div style={{display:'flex',gap:'0.3rem'}}>
                            {job.status!=='ended' && (
                              <button onClick={()=>{ setShowPostJob(false); setEditJob(job); }}
                                style={{padding:'0.3rem 0.75rem',borderRadius:'6px',border:'1px solid #bfdbfe',background:'#eff6ff',color:'#1a52a8',fontSize:'0.72rem',fontWeight:700,cursor:'pointer'}}>
                                Edit
                              </button>
                            )}
                            {job.status==='active' && (
                              <button onClick={()=>setPauseModal({jobId:job.id,jobTitle:job.title})}
                                style={{padding:'0.3rem 0.75rem',borderRadius:'6px',border:'1px solid #fde68a',background:'#fffbeb',color:'#854d0e',fontSize:'0.72rem',fontWeight:700,cursor:'pointer'}}>
                                Pause
                              </button>
                            )}
                            {job.status==='paused' && (
                              <button onClick={()=>updateJobStatus(job.id,'active')}
                                disabled={statusUpdating===job.id}
                                style={{padding:'0.3rem 0.75rem',borderRadius:'6px',border:'1px solid #bbf7d0',background:'#f0fdf4',color:'#15803d',fontSize:'0.72rem',fontWeight:700,cursor:'pointer'}}>
                                Reactivate
                              </button>
                            )}
                            {job.status!=='ended' && (
                              <button onClick={()=>{ if(window.confirm('End this job posting? This cannot be undone.')) updateJobStatus(job.id,'ended'); }}
                                disabled={statusUpdating===job.id}
                                style={{padding:'0.3rem 0.75rem',borderRadius:'6px',border:'1px solid #fecaca',background:'#fef2f2',color:'#b91c1c',fontSize:'0.72rem',fontWeight:700,cursor:'pointer'}}>
                                End
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      <div style={{fontSize:'0.72rem',color:'#94a3b8',marginTop:'0.5rem'}}>
                        Posted {new Date(job.created_at).toLocaleDateString('en-GB')}
                        {job.expires_at && job.status==='active' && ` · Expires ${new Date(job.expires_at).toLocaleDateString('en-GB')}`}
                      </div>
                    </div>

                    {isSelected && (
                      <div style={{borderTop:'1px solid #e2e8f0',padding:'1rem 1.25rem',background:'#fff'}}>
                        {loadingApplicants ? (
                          <div style={{textAlign:'center',padding:'1rem',color:'#94a3b8',fontSize:'0.85rem'}}>Loading...</div>
                        ) : jobApplicants.length === 0 ? (
                          <div style={{textAlign:'center',padding:'1rem',color:'#94a3b8',fontSize:'0.85rem'}}>No applications yet.</div>
                        ) : (() => {
                          const filteredApps = activeTab === 'all' ? jobApplicants
                            : jobApplicants.filter(a => APP_TABS.find(t => t.key === activeTab)?.statuses?.includes(a.status));
                          return (
                            <>
                              {appError && (
                                <div style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:'8px',padding:'0.6rem 0.875rem',marginBottom:'0.75rem',fontSize:'0.82rem',color:'#b91c1c',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                                  {appError}
                                  <button onClick={() => setAppError(null)} style={{background:'none',border:'none',color:'#b91c1c',cursor:'pointer',fontWeight:700,fontSize:'1rem',lineHeight:1,padding:'0 0.25rem'}}>×</button>
                                </div>
                              )}
                              <div style={{display:'flex',gap:'0.375rem',flexWrap:'wrap',marginBottom:'1rem'}}>
                                {APP_TABS.map(tab => {
                                  const cnt = tab.key === 'all' ? jobApplicants.length : jobApplicants.filter(a => tab.statuses.includes(a.status)).length;
                                  if (tab.key !== 'all' && cnt === 0) return null;
                                  const isActive = activeTab === tab.key;
                                  return (
                                    <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                                      style={{padding:'0.3rem 0.75rem',borderRadius:'999px',border:`1px solid ${isActive?'#0b1222':'#e2e8f0'}`,background:isActive?'#0b1222':'#f8fafc',color:isActive?'#fff':'#475569',fontSize:'0.75rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                                      {tab.label} {cnt}
                                    </button>
                                  );
                                })}
                              </div>
                              <div style={{display:'flex',flexDirection:'column',gap:'0.5rem'}}>
                                {filteredApps.length === 0 ? (
                                  <div style={{textAlign:'center',padding:'1rem',color:'#94a3b8',fontSize:'0.85rem'}}>No applicants in this tab.</div>
                                ) : filteredApps.map(app => {
                                  const p = app.candidates?.personal_details?.[0] || app.candidates?.personal_details || {};
                                  const licences = app.candidates?.sia_licences || [];
                                  const pill = APP_STATUS_PILL[app.status] || {bg:'#f1f5f9',color:'#64748b',label:app.status};
                                  const candidateName = [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Candidate';
                                  const fmtDate = d => d ? new Date(d).toLocaleDateString('en-GB', {month:'short',year:'numeric'}) : '';
                                  const empLine = (() => {
                                    if (!app.recent_job) return null;
                                    const rj = app.recent_job;
                                    const desc = [rj.job_title, rj.employer_name].filter(Boolean).join(', ');
                                    const range = rj.start_date
                                      ? `${fmtDate(rj.start_date)} – ${rj.is_current ? 'Present' : fmtDate(rj.end_date)}`
                                      : '';
                                    return [desc, range].filter(Boolean).join(' · ') || null;
                                  })();
                                  const appliedAgo = (() => {
                                    if (!app.applied_at) return '';
                                    const days = Math.floor((Date.now() - new Date(app.applied_at)) / 86400000);
                                    if (days === 0) return 'Today';
                                    if (days === 1) return 'Yesterday';
                                    if (days < 7) return `${days} days ago`;
                                    return new Date(app.applied_at).toLocaleDateString('en-GB');
                                  })();
                                  const isTerminal = APP_TERMINAL.includes(app.status);
                                  const busy = updatingApp === app.id;
                                  return (
                                    <div key={app.id} className="app-row" style={{background:'#f8fafc',borderRadius:'8px',border:'1px solid #e2e8f0',padding:'0.875rem 1rem'}}>
                                      <div>
                                        <div style={{fontWeight:700,fontSize:'0.88rem',color:'#0b1222'}}>{candidateName}</div>
                                        {p.city && <div style={{fontSize:'0.75rem',color:'#64748b',marginTop:'0.1rem'}}>{p.city}</div>}
                                        <div style={{marginTop:'0.35rem'}}>
                                          <span style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:pill.bg,color:pill.color}}>{pill.label}</span>
                                        </div>
                                        <div style={{fontSize:'0.72rem',color:'#94a3b8',marginTop:'0.3rem'}}>Applied {appliedAgo}</div>
                                      </div>
                                      <div>
                                        <div style={{display:'flex',gap:'0.3rem',flexWrap:'wrap',marginBottom:'0.35rem'}}>
                                          {app.bs7858_ready && (
                                            <span style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#eff6ff',color:'#1a52a8',border:'1px solid #bfdbfe'}}>BS7858 Ready</span>
                                          )}
                                          {licences.slice(0,2).map((l,i) => (
                                            <span key={i} style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:l.verified?'#dcfce7':'#fef9c3',color:l.verified?'#15803d':'#854d0e'}}>{l.licence_type}{l.verified?' ✓':''}</span>
                                          ))}

                                        </div>
                                        <div style={{fontSize:'0.75rem',color:empLine?'#475569':'#94a3b8'}}>{empLine || 'No employment history added'}</div>
                                      </div>
                                      <div className="app-row-actions">
                                        {isTerminal ? (
                                          <span style={{fontSize:'0.72rem',fontWeight:600,color:'#94a3b8'}}>{pill.label}</span>
                                        ) : app.status === 'applied' ? (
                                          <>
                                            <button onClick={() => updateApplicationStatus(app.id, 'shortlisted', job.id)} disabled={busy}
                                              style={{padding:'0.35rem 0.875rem',borderRadius:'6px',border:'none',background:'#0b1222',color:'#fff',fontSize:'0.75rem',fontWeight:700,cursor:busy?'default':'pointer',opacity:busy?0.6:1,fontFamily:'inherit',whiteSpace:'nowrap'}}>
                                              Shortlist
                                            </button>
                                            <button onClick={() => setRejectConfirm({applicationId:app.id, candidateName, jobId:job.id})} disabled={busy}
                                              style={{padding:'0.35rem 0.875rem',borderRadius:'6px',border:'1px solid #fecaca',background:'#fef2f2',color:'#b91c1c',fontSize:'0.75rem',fontWeight:700,cursor:busy?'default':'pointer',opacity:busy?0.6:1,fontFamily:'inherit',whiteSpace:'nowrap'}}>
                                              Reject
                                            </button>
                                          </>
                                        ) : (
                                          <button onClick={() => setViewingApplicant({applicationId:app.id, candidateId:app.candidates?.id, jobId:job.id, jobTitle:job.title})}
                                            style={{padding:'0.35rem 0.6rem',borderRadius:'6px',border:'1px solid #e2e8f0',background:'#f8fafc',color:'#475569',fontSize:'0.85rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>…</button>
                                        )}
                                        <button onClick={() => setViewingApplicant({applicationId:app.id, candidateId:app.candidates?.id, jobId:job.id, jobTitle:job.title})}
                                          style={{padding:'0.35rem 0.75rem',borderRadius:'6px',border:'1px solid #e2e8f0',background:'#fff',color:'#0b1222',fontSize:'0.72rem',fontWeight:600,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap'}}>
                                          View Profile
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right to work legal notice */}
        <div style={{background:'#fef9c3',border:'1px solid #fde047',borderRadius:'10px',padding:'1rem 1.25rem',marginTop:'0.5rem'}}>
          <div style={{fontWeight:700,fontSize:'0.82rem',color:'#854d0e',marginBottom:'0.3rem'}}>Right to Work — Employer Responsibility</div>
          <div style={{fontSize:'0.78rem',color:'#854d0e',lineHeight:1.65}}>
            You must check and verify original right to work documents for every candidate before they start work. UKSecurityJobs candidate declarations are not a substitute for a statutory right to work check. Fines of up to £60,000 per illegal worker apply. <a href="https://www.gov.uk/check-job-applicant-right-to-work" target="_blank" rel="noopener" style={{color:'#854d0e',fontWeight:700}}>Use the Home Office online service →</a>
          </div>
        </div>

        {/* Recruitment legal disclaimer */}
        <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'10px',padding:'1rem 1.25rem',marginTop:'0.75rem'}}>
          <div style={{fontWeight:700,fontSize:'0.78rem',color:'#475569',marginBottom:'0.3rem'}}>Recruitment Guidance Disclaimer</div>
          <div style={{fontSize:'0.72rem',color:'#94a3b8',lineHeight:1.7}}>
            UKSecurityJobs provides interview guidance and scoring frameworks as a reference only, based on UK employment legislation including the Equality Act 2010 and Rehabilitation of Offenders Act 1974. This does not constitute legal advice. Employers are solely responsible for their recruitment decisions and must ensure their processes comply with applicable legislation. Candidates with spent convictions cannot be automatically excluded unless the specific role is exempt. Working Time Regulations 1998 apply to all roles. Digital Software Group Ltd accepts no liability for recruitment outcomes. If in doubt, seek independent HR or legal advice.
          </div>
        </div>
        </>)}

        {/* Reject confirmation modal */}
        {rejectConfirm && (
          <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:1000,display:'flex',alignItems:'center',justifyContent:'center',padding:'1rem'}}>
            <div style={{background:'#fff',borderRadius:'14px',padding:'1.75rem',width:'100%',maxWidth:'400px'}}>
              <div style={{fontWeight:800,fontSize:'1rem',color:'#0b1222',marginBottom:'0.5rem'}}>Reject application</div>
              <div style={{fontSize:'0.88rem',color:'#475569',marginBottom:'1.5rem'}}>
                Reject <strong>{rejectConfirm.candidateName}</strong>? They will be notified by email.
              </div>
              <div style={{display:'flex',gap:'0.75rem',justifyContent:'flex-end'}}>
                <button onClick={() => setRejectConfirm(null)}
                  style={{padding:'0.6rem 1.25rem',borderRadius:'8px',border:'1px solid #e2e8f0',background:'#f8fafc',color:'#475569',fontWeight:600,fontSize:'0.88rem',cursor:'pointer',fontFamily:'inherit'}}>
                  Cancel
                </button>
                <button onClick={async () => { const c = rejectConfirm; setRejectConfirm(null); await updateApplicationStatus(c.applicationId, 'rejected', c.jobId); }}
                  style={{padding:'0.6rem 1.25rem',borderRadius:'8px',border:'none',background:'#b91c1c',color:'#fff',fontWeight:700,fontSize:'0.88rem',cursor:'pointer',fontFamily:'inherit'}}>
                  Reject
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Pause job modal */}
        {pauseModal && (
          <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:1000,display:'flex',alignItems:'center',justifyContent:'center',padding:'1rem'}}>
            <div style={{background:'#fff',borderRadius:'14px',padding:'1.75rem',width:'100%',maxWidth:'460px'}}>
              <div style={{fontWeight:800,fontSize:'1rem',color:'#0b1222',marginBottom:'0.5rem'}}>Pause Job Posting</div>
              <div style={{fontSize:'0.85rem',color:'#64748b',marginBottom:'1.25rem'}}>{pauseModal.jobTitle}</div>
              <div style={{marginBottom:'1rem'}}>
                <label style={{fontSize:'0.82rem',fontWeight:700,color:'#334155',display:'block',marginBottom:'0.5rem'}}>Reason for pausing *</label>
                <select value={pauseReason} onChange={e=>setPauseReason(e.target.value)}
                  style={{width:'100%',padding:'0.6rem 0.875rem',borderRadius:'8px',border:'1px solid #e2e8f0',fontSize:'0.88rem',fontFamily:'inherit',background:'#fff'}}>
                  <option value="">Select a reason</option>
                  {PAUSE_REASONS.map(r=><option key={r}>{r}</option>)}
                </select>
              </div>
              <div style={{marginBottom:'1.25rem'}}>
                <label style={{fontSize:'0.82rem',fontWeight:700,color:'#334155',display:'block',marginBottom:'0.5rem'}}>Additional notes (optional)</label>
                <textarea value={pauseNotes} onChange={e=>setPauseNotes(e.target.value)} rows={2}
                  placeholder="Any additional context..."
                  style={{width:'100%',padding:'0.6rem 0.875rem',borderRadius:'8px',border:'1px solid #e2e8f0',fontSize:'0.88rem',fontFamily:'inherit',resize:'vertical'}}/>
              </div>
              <div style={{display:'flex',gap:'0.75rem'}}>
                <button onClick={()=>{ if(!pauseReason){alert('Please select a reason');return;} updateJobStatus(pauseModal.jobId,'paused',pauseReason,pauseNotes); }}
                  disabled={statusUpdating===pauseModal.jobId}
                  style={{flex:1,padding:'0.65rem',borderRadius:'8px',background:'#854d0e',color:'#fff',fontWeight:700,fontSize:'0.88rem',border:'none',cursor:'pointer',fontFamily:'inherit'}}>
                  {statusUpdating===pauseModal.jobId ? 'Pausing...' : 'Pause Job'}
                </button>
                <button onClick={()=>{setPauseModal(null);setPauseReason('');setPauseNotes('');}}
                  style={{flex:1,padding:'0.65rem',borderRadius:'8px',background:'#f8fafc',color:'#475569',fontWeight:600,fontSize:'0.88rem',border:'1px solid #e2e8f0',cursor:'pointer',fontFamily:'inherit'}}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {viewingApplicant && (
          <ApplicantModal
            applicationId={viewingApplicant.applicationId}
            candidateId={viewingApplicant.candidateId}
            jobId={viewingApplicant.jobId}
            jobTitle={viewingApplicant.jobTitle}
            getToken={getToken}
            onClose={() => setViewingApplicant(null)}
            onStatusUpdate={handleStatusUpdate}
          />
        )}
      </div>
    </div>
  );
}

// ── EMPLOYER REGISTER FORM ──
function EmployerRegisterForm({ onSaved, getToken }) {
  const [form, setForm] = React.useState({
    company_name:'', company_number:'', contact_name:'', contact_position:'',
    contact_email:'', contact_mobile:'', contact_office:'', contact_dd:'',
    website:'', address_line1:'', address_line2:'', city:'', county:'', postcode:'', sia_acs:''
  });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const u = (f,v) => setForm(prev=>({...prev,[f]:v}));

  const save = async (e) => {
    e.preventDefault();
    if (!form.company_name?.trim()) { setError('Company name is required'); return; }
    if (!form.company_number?.trim()) { setError('Companies House number is required'); return; }
    if (!form.contact_name?.trim()) { setError('Contact name is required'); return; }
    if (!form.contact_position?.trim()) { setError('Contact position is required'); return; }
    if (!form.contact_email?.trim()) { setError('Contact email is required'); return; }
    if (!form.contact_mobile?.trim()) { setError('Mobile number is required'); return; }
    if (!form.contact_office?.trim()) { setError('Office number is required'); return; }
    if (!form.contact_dd?.trim()) { setError('Direct dial number is required'); return; }
    if (!form.website?.trim()) { setError('Company website is required'); return; }
    if (!form.address_line1?.trim()) { setError('Address line 1 is required'); return; }
    if (!form.city?.trim()) { setError('City is required'); return; }
    if (!form.postcode?.trim()) { setError('Postcode is required'); return; }
    setSaving(true);
    try {
      const payload = { ...form, address: [form.address_line1, form.address_line2, form.city, form.county, form.postcode].filter(Boolean).join(', ') };
      const res = await apiRequest('/api/employers/me', 'POST', payload, getToken);
      if (typeof window.fbq === 'function') window.fbq('trackCustom', 'EmployerSignup');
      gtagEvent('sign_up_employer');
      onSaved(res.employer);
    } catch(err) { setError('Failed to save. Please try again.'); }
    setSaving(false);
  };

  const rowStyle = {display:'grid', gap:'1rem', alignItems:'start'};

  return (
    <div className="dash-card">
      <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222',marginBottom:'1.25rem'}}>Register Your Company</div>
      {error && <div style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:'8px',padding:'0.75rem',marginBottom:'1rem',fontSize:'0.82rem',color:'#dc2626'}}>{error}</div>}
      <form onSubmit={save}>
        <div style={{display:'grid',gap:'1rem'}}>

          <div style={{...rowStyle, gridTemplateColumns:'1fr 1fr'}}>
            <Field label="Company Name *"><Input type="text" placeholder="e.g. Securitas UK Ltd" value={form.company_name} onChange={v=>u('company_name',fmt.titleCase(v))}/></Field>
            <Field label="Companies House Number *" hint="8-digit registration number"><Input type="text" placeholder="e.g. 12345678" value={form.company_number} onChange={v=>u('company_number',v)}/></Field>
          </div>

          <div className="divider"></div>
          <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.25rem'}}>Primary Contact</div>
          <div style={{fontSize:'0.78rem',color:'#64748b',marginBottom:'0.5rem'}}>The person responsible for this account and who candidates will be directed to.</div>

          <div style={{...rowStyle, gridTemplateColumns:'1fr 1fr'}}>
            <Field label="Contact Name *"><Input type="text" placeholder="Full name" value={form.contact_name} onChange={v=>u('contact_name',fmt.titleCase(v))}/></Field>
            <Field label="Position / Job Title *"><Input type="text" placeholder="e.g. HR Manager, Operations Director" value={form.contact_position} onChange={v=>u('contact_position',fmt.titleCase(v))}/></Field>
          </div>
          <Field label="Contact Email *"><Input type="email" placeholder="name@company.com" value={form.contact_email} onChange={v=>u('contact_email',fmt.lowercase(v))}/></Field>
          <div style={{...rowStyle, gridTemplateColumns:'1fr 1fr 1fr'}}>
            <Field label="Mobile Number *"><Input type="tel" placeholder="07700 000000" value={form.contact_mobile} onChange={v=>u('contact_mobile',fmt.phone(v))}/></Field>
            <Field label="Office Number *"><Input type="tel" placeholder="01234 567890" value={form.contact_office} onChange={v=>u('contact_office',fmt.phone(v))}/></Field>
            <Field label="Direct Dial (DD) *"><Input type="tel" placeholder="Direct line" value={form.contact_dd} onChange={v=>u('contact_dd',fmt.phone(v))}/></Field>
          </div>

          <div className="divider"></div>
          <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.5rem'}}>Company Address</div>

          <Field label="Address Line 1 *"><Input type="text" placeholder="Building number and street" value={form.address_line1} onChange={v=>u('address_line1',v)}/></Field>
          <Field label="Address Line 2"><Input type="text" placeholder="Optional" value={form.address_line2} onChange={v=>u('address_line2',v)}/></Field>
          <div style={{...rowStyle, gridTemplateColumns:'1fr 1fr 1fr'}}>
            <Field label="City *"><Input type="text" placeholder="e.g. London" value={form.city} onChange={v=>u('city',fmt.titleCase(v))}/></Field>
            <Field label="County"><Input type="text" placeholder="e.g. Greater London" value={form.county} onChange={v=>u('county',fmt.titleCase(v))}/></Field>
            <Field label="Postcode *"><Input type="text" placeholder="SW1A 1AA" value={form.postcode} onChange={v=>u('postcode',fmt.postcode(v))}/></Field>
          </div>
          <Field label="Company Website *"><Input type="text" placeholder="www.company.com" value={form.website} onChange={v=>u('website',v)}/></Field>

          <div className="divider"></div>
          <Field label="Does your company hold SIA Approved Contractor Scheme (ACS) status?" hint="SIA ACS is the quality standard for the private security industry">
            <div className="radio-row">
              <Radio name="sia_acs" value="yes" label="Yes — ACS approved" checked={form.sia_acs==='yes'} onChange={v=>u('sia_acs',v)}/>
              <Radio name="sia_acs" value="no" label="No" checked={form.sia_acs==='no'} onChange={v=>u('sia_acs',v)}/>
              <Radio name="sia_acs" value="pending" label="Application in progress" checked={form.sia_acs==='pending'} onChange={v=>u('sia_acs',v)}/>
            </div>
          </Field>

          <button className="btn-next" type="submit" disabled={saving} style={{width:'100%'}}>{saving?'Saving...':'Register Company →'}</button>
        </div>
      </form>
      {onSaved && <div style={{marginTop:'1rem',fontSize:'0.78rem',color:'#64748b',textAlign:'center'}}>You can upload your company logo after registering.</div>}
    </div>
  );
}

// ── POST JOB FORM ──
function PostJobForm({ employerName, getToken, onSaved, onCancel, editJob }) {
  const [form, setForm] = React.useState({
    title: editJob?.title || '', company_name: editJob?.company_name || employerName, location: editJob?.location || '', postcode: editJob?.postcode || '',
    sector: editJob?.sector || '', description: editJob?.description || '', duties: editJob?.duties || '',
    rate_from: editJob?.rate_from ?? '', rate_to: editJob?.rate_to ?? '', rate_type: editJob?.rate_type || 'hourly',
    contract_type: editJob?.contract_type || '', employment_type: editJob?.employment_type || '', min_hours: editJob?.min_hours ?? '',
    shift_pattern: editJob?.shift_pattern || [], benefits: editJob?.benefits || '',
    parking: editJob?.parking || '', start_date: editJob?.start_date || '',
    licences_required: editJob?.licences_required || [], driving_licence_required: editJob?.driving_licence_required || 'Not Required',
    own_transport_required: editJob?.own_transport_required || 'Not Required',
    badged_only: editJob?.badged_only ?? false,
  });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const u = (f,v) => setForm(prev=>({...prev,[f]:v}));

  const licenceTypes = ['Door Supervisor','Security Guard','CCTV Operator','Close Protection','Cash & Valuables in Transit','Key Holding'];
  const toggleLicence = (l) => {
    const list = form.licences_required.includes(l) ? form.licences_required.filter(x=>x!==l) : [...form.licences_required, l];
    setForm(prev=>({...prev, licences_required: list}));
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.title?.trim()) { setError('Job title is required'); return; }
    if (!form.location?.trim()) { setError('Location is required'); return; }
    if (form.licences_required.length === 0) { setError('Select at least one licence type'); return; }
    setSaving(true);
    try {
      const payload = { ...form, rate_from: form.rate_from ? parseFloat(form.rate_from) : null, rate_to: form.rate_to ? parseFloat(form.rate_to) : null };
      if (editJob) {
        const res = await apiRequest(`/api/employers/jobs/${editJob.id}`, 'PUT', payload, getToken);
        onSaved(res.job);
      } else {
        const res = await apiRequest('/api/employers/jobs', 'POST', payload, getToken);
        if (typeof window.fbq === 'function') window.fbq('trackCustom', 'JobPosted');
        gtagEvent('job_posted');
        onSaved(res.job);
      }
    } catch(err) {
      setError(editJob ? 'Failed to save changes. Please try again.' : 'Failed to post job. Please try again.');
    }
    setSaving(false);
  };

  const sectors = ['Door Supervisor / Manned Guarding','CCTV / Control Room','Close Protection','Retail Security','Shopping Centre','Events / Festivals','Corporate / Commercial','Distribution / Logistics / Warehousing','Construction','Healthcare / Hospital','Education','Government / MOD','Residential / Concierge','Transport Hub','Cash in Transit','Key Holding / Mobile Patrol','Nightlife / Licensed Premises','Other'];

  return (
    <div className="dash-card" style={{marginBottom:'1.5rem',border:'2px solid #1a52a8'}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'1.25rem'}}>
        <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222'}}>{editJob ? 'Edit Job' : 'Post a New Job'}</div>
        <button type="button" onClick={onCancel} style={{background:'none',border:'none',color:'#64748b',cursor:'pointer',fontSize:'1.25rem'}}>×</button>
      </div>
      <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'10px',padding:'1.25rem 1.5rem',marginBottom:'1.5rem',fontSize:'0.88rem',color:'#374151',lineHeight:'1.75'}}>
        <div style={{fontWeight:800,marginBottom:'0.6rem',fontSize:'1rem',color:'#0b1222'}}>A note on detail</div>
        <p style={{margin:'0 0 0.6rem'}}>We ask for more information than most job boards. This is deliberate.</p>
        <p style={{margin:'0 0 0.6rem'}}>Every candidate on this platform holds a valid SIA licence and has a complete, vetting-ready profile — no gaps in work history, addresses verified, supporting documents in order. They are security professionals, and they apply to roles that match their skills, location and availability. You will not be flooded with irrelevant applications, time wasters or unlicensed candidates.</p>
        <p style={{margin:'0 0 0.6rem'}}>The detail you provide here does the filtering for you. Shift times, start dates, parking, duties — candidates read all of this before they apply. A well-written posting attracts the right people and rules out the wrong ones before you ever pick up the phone.</p>
        <p style={{margin:0,color:'#64748b'}}>We handle candidate verification. Your job is simply to describe the role accurately.</p>
      </div>
      {error && <div style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:'8px',padding:'0.75rem',marginBottom:'1rem',fontSize:'0.82rem',color:'#dc2626'}}>{error}</div>}
      <form onSubmit={save}>
        <div style={{display:'grid',gap:'1rem'}}>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:"1rem",alignItems:"start"}}>
            <Field label="Job Title *"><Input type="text" placeholder="e.g. Door Supervisor" value={form.title} onChange={v=>u('title',v)}/></Field>
            <Field label="Location *" hint="Town or city"><Input type="text" placeholder="e.g. Central London" value={form.location} onChange={v=>u('location',v)}/></Field>
            <Field label="Postcode Area *" hint="e.g. SW1, B1, M1"><Input type="text" placeholder="e.g. SW1" value={form.postcode} onChange={v=>u('postcode',fmt.postcode(v))}/></Field>
          </div>

          <Field label="Sector">
            <Select value={form.sector} onChange={v=>u('sector',v)}>
              <option value="">Select sector</option>
              {sectors.map(s=><option key={s}>{s}</option>)}
            </Select>
          </Field>

          <Field label="Job Description" hint="Overview of the role and site">
            <textarea className="f-textarea" rows={3} placeholder="Describe the role, site and any specific requirements..." value={form.description} onChange={e=>u('description',e.target.value)}/>
          </Field>

          <Field label="Key Duties" hint="Day to day responsibilities — this appears on the candidate's application">
            <textarea className="f-textarea" rows={4} placeholder="e.g. Access control at main entrance, CCTV monitoring, foot patrols every 2 hours, incident reporting, first point of contact for visitors..." value={form.duties} onChange={e=>u('duties',e.target.value)}/>
          </Field>

          <div className="divider"></div>
          <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.75rem'}}>Contract & Hours</div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:"1rem",alignItems:"start"}}>
            <Field label="Contract Type *">
              <Select value={form.contract_type} onChange={v=>u('contract_type',v)}>
                <option value="">Select</option>
                <option>Permanent</option>
                <option>Temporary</option>
                <option>Zero Hours</option>
                <option>Fixed Term</option>
              </Select>
            </Field>
            <Field label="Employment Type *">
              <Select value={form.employment_type} onChange={v=>u('employment_type',v)}>
                <option value="">Select</option>
                <option>Full Time</option>
                <option>Part Time</option>
                <option>Either</option>
              </Select>
            </Field>
            <Field label="Minimum Weekly Hours" hint="Leave blank for zero hours">
              <Input type="number" placeholder="e.g. 40" value={form.min_hours} onChange={v=>u('min_hours',v)}/>
            </Field>
          </div>

          <div className="divider"></div>
          <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.5rem'}}>Shift Pattern</div>
          <div className="check-grid">
            {['Days','Nights','Weekends','Bank Holidays','Rotating','Flexible'].map(s=>(
              <Checkbox key={s} label={s} checked={(form.shift_pattern||[]).includes(s)}
                onChange={()=>{ const list=(form.shift_pattern||[]).includes(s)?(form.shift_pattern||[]).filter(x=>x!==s):[...(form.shift_pattern||[]),s]; u('shift_pattern',list); }}/>
            ))}
          </div>

          <div className="divider"></div>
          <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222',marginBottom:'0.75rem'}}>SIA Licence Required *</div>
          <div style={{fontSize:'0.78rem',color:'#64748b',marginBottom:'0.75rem'}}>Select all licence types you will accept for this role</div>
          <div className="check-grid">
            {licenceTypes.map(l=><Checkbox key={l} label={l} checked={form.licences_required.includes(l)} onChange={()=>toggleLicence(l)}/>)}
          </div>

          <div className="divider"></div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:"1rem",alignItems:"start"}}>
            <Field label="Rate From (£/hr)"><Input type="number" placeholder="13.50" value={form.rate_from} onChange={v=>u('rate_from',v)}/></Field>
            <Field label="Rate To (£/hr)"><Input type="number" placeholder="15.00" value={form.rate_to} onChange={v=>u('rate_to',v)}/></Field>
          </div>

          <Field label="Benefits" hint="e.g. pension, uniform, on-site parking, progression opportunities">
            <textarea className="f-textarea" rows={2} placeholder="e.g. Company pension, 28 days holiday, uniform provided, progression to supervisory roles" value={form.benefits} onChange={e=>u('benefits',e.target.value)}/>
          </Field>

          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:"1rem",alignItems:"start"}}>
            <Field label="On-site Parking">
              <Select value={form.parking} onChange={v=>u('parking',v)}>
                <option value="">Select</option>
                <option>No parking available</option>
                <option>Free on-site parking</option>
                <option>Paid on-site parking</option>
                <option>Nearby public parking</option>
                <option>Street parking available</option>
              </Select>
            </Field>
            <Field label="Start Date">
              <Select value={form.start_date} onChange={v=>u('start_date',v)}>
                <option value="">Select</option>
                <option>Immediately</option>
                <option>Within 1 week</option>
                <option>Within 2 weeks</option>
                <option>Within 1 month</option>
                <option>Flexible start date</option>
                <option>To be confirmed</option>
              </Select>
            </Field>
          </div>

          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:"1rem",alignItems:"start"}}>
            <Field label="Driving Licence">
              <Select value={form.driving_licence_required} onChange={v=>u('driving_licence_required',v)}>
                <option>Not Required</option>
                <option>Preferred</option>
                <option>Required</option>
              </Select>
            </Field>
            <Field label="Own Transport">
              <Select value={form.own_transport_required} onChange={v=>u('own_transport_required',v)}>
                <option>Not Required</option>
                <option>Preferred</option>
                <option>Required</option>
              </Select>
            </Field>
          </div>

          <label style={{display:'flex',alignItems:'flex-start',gap:'0.75rem',padding:'1rem',background:'#f0f9ff',border:'1px solid #bae6fd',borderRadius:'10px',cursor:'pointer'}}>
            <input type="checkbox" checked={form.badged_only} onChange={()=>u('badged_only',!form.badged_only)} style={{marginTop:'0.2rem',width:'16px',height:'16px',flexShrink:0,accentColor:'#1a52a8'}}/>
            <div>
              <div style={{fontWeight:700,fontSize:'0.85rem',color:'#0b1222'}}>BS7858 Ready applicants only</div>
              <div style={{fontSize:'0.78rem',color:'#0369a1',lineHeight:1.6,marginTop:'0.2rem'}}>When on, only candidates with a fully complete BS7858 profile appear in your applicant list. Candidates without the badge can still apply — they are hidden from your view, not blocked from submitting.</div>
            </div>
          </label>

          <div style={{display:'flex',gap:'1rem'}}>
            <button className="btn-next" type="submit" disabled={saving} style={{flex:1}}>{saving ? (editJob ? 'Saving...' : 'Posting...') : (editJob ? 'Save Changes' : 'Post Job →')}</button>
            <button type="button" onClick={onCancel} style={{padding:'0.75rem 1.5rem',borderRadius:'8px',border:'1px solid #e2e8f0',background:'#f8fafc',color:'#64748b',cursor:'pointer',fontFamily:'inherit',fontWeight:600}}>Cancel</button>
          </div>
        </div>
      </form>
    </div>
  );
}

// ── JOB LISTINGS PAGE ──
function JobListingsPage() {
  const { isSignedIn } = useUser();
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [jobs, setJobs] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [filters, setFilters] = React.useState({ licence:'', location:'', type:'' });
  const [applying, setApplying] = React.useState(null);
  const [applied, setApplied] = React.useState(new Set());
  const [profileMissing, setProfileMissing] = React.useState([]);
  const canApplyNow = isSignedIn &&
    !profileMissing.includes('Verified SIA licence') &&
    !profileMissing.includes('Personal details');

  React.useEffect(() => {
    fetch('https://uksecurityjobs-api.onrender.com/api/jobs/public')
      .then(r => r.json())
      .then(d => { setJobs(d.jobs || []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    if (!isSignedIn) return;
    (async () => {
      try {
        const result = await apiRequest('/api/candidates/me/completeness', 'GET', null, getToken);
        setProfileMissing(result.missing || []);
      } catch { setProfileMissing([]); }
    })();
  }, [isSignedIn]);

  const licenceMap = {
    'Door Supervisor': ['Door Supervisor','Security Guard'],
    'Security Guard': ['Security Guard'],
    'CCTV Operator': ['CCTV Operator'],
    'Close Protection': ['Door Supervisor','Security Guard','CCTV Operator','Close Protection','Cash & Valuables in Transit','Key Holding'],
    'Cash & Valuables in Transit': ['Cash & Valuables in Transit'],
    'Key Holding': ['Key Holding','Security Guard'],
  };

  const filtered = jobs.filter(job => {
    if (filters.licence) {
      const canApply = licenceMap[filters.licence] || [filters.licence];
      if (!(job.licences_required||[]).some(l => canApply.includes(l))) return false;
    }
    if (filters.location) {
      if (!(job.location||'').toLowerCase().includes(filters.location.toLowerCase()) &&
          !(job.postcode||'').toLowerCase().includes(filters.location.toLowerCase())) return false;
    }
    if (filters.type && job.employment_type !== filters.type) return false;
    return true;
  });

  const [confirmJob, setConfirmJob] = React.useState(null);
  const [coverNote, setCoverNote] = React.useState('');

  const applyForJob = (job) => {
    if (!isSignedIn) { navigate('/sign-in'); return; }
    if (applied.has(job.id)) return;
    setConfirmJob(job);
    setCoverNote('');
  };

  const submitApplication = async () => {
    if (!confirmJob) return;
    setApplying(confirmJob.id);
    try {
      await apiRequest('/api/jobs/apply', 'POST', { job_id: confirmJob.id, cover_note: coverNote.trim() || null }, getToken);
      setApplied(prev => new Set([...prev, confirmJob.id]));
      setConfirmJob(null);
    } catch(e) {
      const msg = e?.message || '';
      if (msg.includes('already applied') || msg.includes('duplicate')) {
        setApplied(prev => new Set([...prev, confirmJob.id]));
        setConfirmJob(null);
      } else if (msg.includes('CANNOT_APPLY')) {
        setConfirmJob(null);
        const goToStep = profileMissing.includes('Verified SIA licence') ? 1 : 2;
        navigate(`/profile?step=${goToStep}`);
      } else if (e?.code === 'ACCOUNT_SUSPENDED') {
        setConfirmJob(null);
        alert(msg);
      } else {
        alert('Failed to apply. Please try again.');
      }
    }
    setApplying(null);
  };

  return (
    <div className="page" style={{background:'var(--off)'}}>
      <Nav/>

      {/* SEO Hero */}
      <div style={{background:'#0b1222',padding:'2.5rem 1.5rem 2rem'}}>
        <div style={{maxWidth:'1100px',margin:'0 auto'}}>
          <div style={{fontSize:'0.72rem',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.15em',color:'#1a52a8',marginBottom:'0.5rem'}}>UK Security Jobs</div>
          <h1 style={{fontSize:'2rem',fontWeight:900,color:'#fff',marginBottom:'0.5rem',lineHeight:1.2}}>Security Jobs — SIA Licensed Candidates Only</h1>
          <p style={{color:'#94a3b8',fontSize:'0.9rem',maxWidth:'600px',lineHeight:1.7}}>Every role on this platform requires a valid SIA licence. BS7858 Ready candidates have completed their full profile, including 5-year address and employment history.</p>
          <div style={{display:'flex',flexWrap:'wrap',gap:'0.5rem',marginTop:'1.25rem'}}>
            {['SIA Licence Verified','BS7858 Ready','5-Year History Provided','Right to Work Declared'].map(t=>(
              <span key={t} style={{fontSize:'0.72rem',fontWeight:600,padding:'0.3rem 0.75rem',borderRadius:'999px',background:'rgba(26,82,168,0.3)',color:'#93c5fd',border:'1px solid rgba(26,82,168,0.5)'}}>{t}</span>
            ))}
          </div>
        </div>
      </div>

      <div style={{maxWidth:'1100px',margin:'0 auto',padding:'2rem 1.5rem',display:'grid',gridTemplateColumns:'1fr 300px',gap:'2rem',alignItems:'start'}}>

        {/* Main column */}
        <div>
          {/* Filters */}
          <div style={{background:'#fff',borderRadius:'12px',padding:'1rem 1.25rem',border:'1px solid #e2e8f0',marginBottom:'1.5rem',display:'flex',gap:'0.75rem',flexWrap:'wrap'}}>
            <select className="f-select" style={{flex:'1',minWidth:'150px'}} value={filters.licence} onChange={e=>setFilters({...filters,licence:e.target.value})}>
              <option value="">All licences</option>
              <option>Door Supervisor</option>
              <option>Security Guard</option>
              <option>CCTV Operator</option>
              <option>Close Protection</option>
              <option>Cash &amp; Valuables in Transit</option>
              <option>Key Holding</option>
            </select>
            <input className="f-input" style={{flex:'2',minWidth:'150px'}} placeholder="Location or postcode" value={filters.location} onChange={e=>setFilters({...filters,location:e.target.value})}/>
            <select className="f-select" style={{flex:'1',minWidth:'120px'}} value={filters.type} onChange={e=>setFilters({...filters,type:e.target.value})}>
              <option value="">All types</option>
              <option>Full Time</option>
              <option>Part Time</option>
              <option>Contract</option>
            </select>
          </div>

          {loading ? (
            <div style={{textAlign:'center',padding:'3rem',color:'#94a3b8'}}>Loading jobs...</div>
          ) : filtered.length === 0 ? (
            <div style={{textAlign:'center',padding:'3rem',color:'#94a3b8',background:'#fff',borderRadius:'12px',border:'1px solid #e2e8f0'}}>
              <div style={{fontSize:'2rem',marginBottom:'0.5rem'}}>🔍</div>
              <div style={{fontWeight:600,color:'#64748b'}}>No jobs match your filters</div>
              <div style={{fontSize:'0.82rem',marginTop:'0.25rem'}}>Try broadening your search or check back soon</div>
            </div>
          ) : (
            <div style={{display:'flex',flexDirection:'column',gap:'1rem'}}>
              <div style={{fontSize:'0.82rem',color:'#64748b',marginBottom:'0.25rem'}}>{filtered.length} job{filtered.length!==1?'s':''} found</div>
              {filtered.map(job => (
                <div key={job.id} style={{background:'#fff',borderRadius:'12px',padding:'1.5rem',border:'1px solid #e2e8f0',boxShadow:'0 1px 3px rgba(0,0,0,0.04)'}}>
                  <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:'1rem',flexWrap:'wrap'}}>
                    <div style={{flex:1}}>
                      <div style={{display:'flex',alignItems:'flex-start',gap:'0.75rem',marginBottom:'0.5rem'}}>
                        {canApplyNow && job.employers?.logo_url && <img src={job.employers.logo_url} alt={job.company_name} style={{width:'44px',height:'44px',borderRadius:'8px',objectFit:'contain',border:'1px solid #e2e8f0',background:'#f8fafc',padding:'3px',flexShrink:0}}/>}
                        <div>
                          <div style={{fontWeight:800,fontSize:'1.05rem',color:'#0b1222',marginBottom:'0.1rem'}}>{job.title}</div>
                          <div style={{fontWeight:600,fontSize:'0.85rem',color:'#1a52a8',display:'flex',alignItems:'center',gap:'0.4rem'}}>
                            {canApplyNow ? job.company_name : 'Verified Employer'}
                            {job.employers?.reputation_score && (
                              <span style={{fontSize:'0.7rem',fontWeight:700,color:'#15803d',background:'#f0fdf4',padding:'0.1rem 0.4rem',borderRadius:'4px'}}>
                                ★ {job.employers.reputation_score}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div style={{fontSize:'0.8rem',color:'#64748b',display:'flex',flexWrap:'wrap',gap:'0.75rem',marginBottom:'0.75rem'}}>
                        <span>{job.location}{job.postcode?' · '+job.postcode:''}</span>
                        {job.rate_from && <span>£{job.rate_from}{job.rate_to?'–£'+job.rate_to:''}/hr</span>}
                        {job.employment_type && <span>{job.employment_type}</span>}
                        {job.contract_type && <span>{job.contract_type}</span>}
                        {job.min_hours > 0 && <span>Min {job.min_hours}hrs/wk</span>}
                        {job.sector && <span>{job.sector}</span>}
                        {job.start_date && <span>Start: {job.start_date}</span>}
                        {job.parking && job.parking!=='No parking available' && <span>{job.parking}</span>}
                      </div>
                      {job.description && <div style={{fontSize:'0.78rem',color:'#374151',lineHeight:'1.6',marginBottom:'0.5rem',whiteSpace:'pre-line'}}>{job.description}</div>}
                      {job.duties && <div style={{fontSize:'0.75rem',color:'#475569',lineHeight:'1.6',marginBottom:'0.5rem',background:'#f8fafc',borderRadius:'6px',padding:'0.5rem 0.75rem',whiteSpace:'pre-line'}}><span style={{fontWeight:700,color:'#0b1222'}}>Key duties: </span>{job.duties}</div>}
                      {job.benefits && <div style={{fontSize:'0.75rem',color:'#475569',lineHeight:'1.6',marginBottom:'0.75rem',whiteSpace:'pre-line'}}><span style={{fontWeight:700,color:'#0b1222'}}>Benefits: </span>{job.benefits}</div>}
                      {(job.shift_pattern||[]).length>0 && <div style={{fontSize:'0.72rem',color:'#64748b',marginBottom:'0.75rem'}}><span style={{fontWeight:600}}>Shifts: </span>{(job.shift_pattern||[]).join(', ')}</div>}
                      <div style={{display:'flex',flexWrap:'wrap',gap:'0.3rem'}}>
                        {(job.licences_required||[]).map(l=><span key={l} style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#eff6ff',color:'#1a52a8',border:'1px solid #bfdbfe'}}>{l}</span>)}
                        {job.driving_licence_required!=='Not Required' && <span style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#f0fdf4',color:'#15803d',border:'1px solid #bbf7d0'}}>Driving {job.driving_licence_required}</span>}
                        {job.own_transport_required!=='Not Required' && <span style={{fontSize:'0.65rem',fontWeight:700,padding:'0.15rem 0.5rem',borderRadius:'999px',background:'#f0fdf4',color:'#15803d',border:'1px solid #bbf7d0'}}>Own Transport {job.own_transport_required}</span>}
                      </div>
                    </div>
                    <div style={{display:'flex',flexDirection:'column',alignItems:'flex-end',gap:'0.5rem',flexShrink:0}}>
                      <div style={{fontSize:'0.68rem',color:'#94a3b8'}}>{new Date(job.created_at).toLocaleDateString('en-GB')}</div>
                      {applied.has(job.id)
                        ? <div style={{background:'#dcfce7',color:'#15803d',borderRadius:'8px',padding:'0.6rem 1.25rem',fontSize:'0.85rem',fontWeight:700}}>✓ Applied</div>
                        : isSignedIn && !canApplyNow
                        ? <div style={{textAlign:'right'}}>
                            <button disabled style={{background:'#94a3b8',color:'#fff',border:'none',borderRadius:'8px',padding:'0.65rem 1.5rem',fontSize:'0.85rem',fontWeight:700,cursor:'not-allowed',fontFamily:'inherit',whiteSpace:'nowrap',opacity:0.7}}>
                              Apply Now
                            </button>
                            <div style={{background:'#fef3c7',color:'#92400e',borderRadius:'6px',padding:'0.4rem 0.75rem',fontSize:'0.7rem',fontWeight:600,lineHeight:1.5,marginTop:'0.4rem'}}>
                              {profileMissing.includes('Verified SIA licence') ? 'SIA licence not yet verified' : 'Personal details required'}
                            </div>
                            <a href="/profile" style={{fontSize:'0.72rem',color:'#1a52a8',fontWeight:600,marginTop:'0.3rem',display:'inline-block'}}>Complete profile →</a>
                          </div>
                        : <button onClick={()=>applyForJob(job)} disabled={applying===job.id} style={{background:'#1a52a8',color:'#fff',border:'none',borderRadius:'8px',padding:'0.65rem 1.5rem',fontSize:'0.85rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap'}}>
                            {applying===job.id?'Applying...':isSignedIn?'Apply Now':'Sign in to Apply'}
                          </button>
                      }
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div style={{display:'flex',flexDirection:'column',gap:'1.25rem'}}>

          {/* CTA - not signed in */}
          {!isSignedIn && (
            <div style={{background:'#0b1222',borderRadius:'12px',padding:'1.25rem',color:'#fff'}}>
              <div style={{fontWeight:800,fontSize:'0.95rem',marginBottom:'0.4rem'}}>Ready to apply?</div>
              <div style={{fontSize:'0.78rem',color:'#94a3b8',marginBottom:'1rem',lineHeight:1.6}}>Create your free verified profile. SIA-licensed candidates only.</div>
              <a href="/sign-up" style={{display:'block',textAlign:'center',background:'#1a52a8',color:'#fff',borderRadius:'8px',padding:'0.65rem',fontSize:'0.85rem',fontWeight:700,textDecoration:'none'}}>Create Free Profile →</a>
            </div>
          )}

          {/* What is BS7858 */}
          <div style={{background:'#fff',borderRadius:'12px',padding:'1.25rem',border:'1px solid #e2e8f0'}}>
            <div style={{fontWeight:700,fontSize:'0.82rem',color:'#0b1222',marginBottom:'0.75rem',display:'flex',alignItems:'center',gap:'0.4rem'}}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1a52a8" strokeWidth="2.5" strokeLinecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              What is BS7858 Vetting?
            </div>
            <p style={{fontSize:'0.78rem',color:'#64748b',lineHeight:1.65,margin:'0 0 0.5rem'}}>BS7858 is the British Standard for screening individuals in security environments. It requires a verified 5-year employment history, full address history, identity checks and criminal record disclosure.</p>
            <p style={{fontSize:'0.78rem',color:'#64748b',lineHeight:1.65,margin:0}}>Officers with the BS7858 Ready badge have filled in every section of their profile, which helps a company start its own checks sooner.</p>
            <a href="/blog/what-is-bs7858-vetting" style={{display:'inline-block',marginTop:'0.75rem',fontSize:'0.75rem',color:'#1a52a8',fontWeight:600}}>Read more about BS7858 →</a>
          </div>

          {/* SIA Licence types */}
          <div style={{background:'#fff',borderRadius:'12px',padding:'1.25rem',border:'1px solid #e2e8f0'}}>
            <div style={{fontWeight:700,fontSize:'0.82rem',color:'#0b1222',marginBottom:'0.75rem'}}>Browse by Licence Type</div>
            {[
              {title:'Door Supervisor Jobs',desc:'Working doors, events and retail security.',href:'https://www.uksecurityjobs.co.uk/door-supervisor-jobs'},
              {title:'Security Guard Jobs',desc:'Static guarding — warehouses, construction, corporate.',href:'https://www.uksecurityjobs.co.uk/security-guard-jobs'},
              {title:'CCTV Operator Jobs',desc:'Public space surveillance and control room roles.',href:'https://www.uksecurityjobs.co.uk/cctv-jobs'},
              {title:'Close Protection Jobs',desc:'CP officer licence — personal protection roles.',href:'https://www.uksecurityjobs.co.uk/close-protection-jobs'},
              {title:'Key Holding Jobs',desc:'Mobile patrol and key holding response roles.',href:null},
            ].map(({title,desc,href})=>(
              <div key={title} style={{marginBottom:'0.75rem',paddingBottom:'0.75rem',borderBottom:'1px solid #f1f5f9'}}>
                {href
                  ? <a href={href} style={{fontWeight:600,fontSize:'0.78rem',color:'#1a52a8',marginBottom:'0.2rem',display:'block',textDecoration:'none'}}>{title} →</a>
                  : <div style={{fontWeight:600,fontSize:'0.78rem',color:'#0b1222',marginBottom:'0.2rem'}}>{title}</div>
                }
                <div style={{fontSize:'0.72rem',color:'#64748b',lineHeight:1.5}}>{desc}</div>
              </div>
            ))}
          </div>

          {/* Quick links */}
          <div style={{background:'#fff',borderRadius:'12px',padding:'1.25rem',border:'1px solid #e2e8f0'}}>
            <div style={{fontWeight:700,fontSize:'0.82rem',color:'#0b1222',marginBottom:'0.75rem'}}>Useful Links</div>
            {[
              {label:'What is BS7858 Vetting?',href:'https://www.uksecurityjobs.co.uk/blog/what-is-bs7858-vetting'},
              {label:'Register as a Security Officer',href:'/sign-up'},
              {label:'For Security Companies',href:'https://www.uksecurityjobs.co.uk/employers'},
              {label:'SIA Licence Information',href:'https://www.sia.homeoffice.gov.uk/'},
              {label:'Security Officer Blog',href:'https://www.uksecurityjobs.co.uk/blog'},
            ].map(({label,href})=>(
              <a key={label} href={href} style={{display:'flex',alignItems:'center',gap:'0.4rem',fontSize:'0.78rem',color:'#1a52a8',marginBottom:'0.55rem',textDecoration:'none',fontWeight:500}}>
                <span style={{color:'#94a3b8'}}>›</span>{label}
              </a>
            ))}
          </div>

          {/* Employer CTA */}
          <div style={{background:'#f0f9ff',borderRadius:'12px',padding:'1.25rem',border:'1px solid #bae6fd'}}>
            <div style={{fontWeight:700,fontSize:'0.82rem',color:'#0b1222',marginBottom:'0.4rem'}}>Hiring security staff?</div>
            <div style={{fontSize:'0.75rem',color:'#0369a1',marginBottom:'0.875rem',lineHeight:1.6}}>Post your vacancy to our verified pool of SIA-licensed candidates. No unsuitable applicants.</div>
            <a href="/employer/sign-up" style={{display:'block',textAlign:'center',background:'#0b1222',color:'#fff',borderRadius:'8px',padding:'0.6rem',fontSize:'0.8rem',fontWeight:700,textDecoration:'none'}}>Post a Job →</a>
          </div>

        </div>
      </div>

      {/* SEO footer content */}
      <div style={{background:'#fff',borderTop:'1px solid #e2e8f0',padding:'2.5rem 1.5rem'}}>
        <div style={{maxWidth:'1100px',margin:'0 auto'}}>
          <h2 style={{fontSize:'1.1rem',fontWeight:800,color:'#0b1222',marginBottom:'0.5rem'}}>Security Jobs in the UK — Verified Candidates Only</h2>
          <p style={{fontSize:'0.82rem',color:'#64748b',lineHeight:1.75,maxWidth:'800px',margin:'0 0 1rem'}}>UKSecurityJobs.co.uk is a UK job site built for the licensed security industry. Officers need an SIA licence we have checked on the SIA register before they can apply for a job. Those with the BS7858 Ready badge have also filled in every section of their profile, including their address and work history. Security companies still carry out their own vetting.</p>
          <div style={{display:'flex',flexWrap:'wrap',gap:'0.5rem'}}>
            {[
              {t:'Door Supervisor Jobs UK', href:'https://www.uksecurityjobs.co.uk/door-supervisor-jobs'},
              {t:'Security Guard Jobs', href:'https://www.uksecurityjobs.co.uk/security-guard-jobs'},
              {t:'CCTV Operator Jobs', href:'https://www.uksecurityjobs.co.uk/cctv-jobs'},
              {t:'Close Protection Jobs', href:'https://www.uksecurityjobs.co.uk/close-protection-jobs'},
              {t:'Security Jobs London', href:'/jobs'},
              {t:'Security Jobs Manchester', href:'/jobs'},
              {t:'Security Jobs Birmingham', href:'/jobs'},
              {t:'SIA Licensed Jobs', href:'/jobs'},
              {t:'BS7858 Security Jobs', href:'https://www.uksecurityjobs.co.uk/blog/what-is-bs7858-vetting'},
              {t:'Manned Guarding Jobs UK', href:'/jobs'},
            ].map(({t,href})=>(
              <a key={t} href={href} style={{fontSize:'0.72rem',color:'#1a52a8',background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:'999px',padding:'0.2rem 0.6rem',textDecoration:'none'}}>{t}</a>
            ))}
          </div>
          <div style={{marginTop:'1.25rem',paddingTop:'1rem',borderTop:'1px solid #f1f5f9',display:'flex',gap:'1.25rem',flexWrap:'wrap'}}>
            <a href="https://www.uksecurityjobs.co.uk/privacy" target="_blank" rel="noopener" style={{fontSize:'0.75rem',color:'#94a3b8',textDecoration:'none'}}>Privacy Policy</a>
            <a href="https://www.uksecurityjobs.co.uk/cookies" target="_blank" rel="noopener" style={{fontSize:'0.75rem',color:'#94a3b8',textDecoration:'none'}}>Cookie Policy</a>
            <button onClick={() => {
              if (typeof window.showCookieBanner === 'function') window.showCookieBanner();
            }} style={{fontSize:'0.75rem',color:'#94a3b8',background:'none',border:'none',padding:0,cursor:'pointer',fontFamily:'inherit',textDecoration:'underline'}}>Cookie Settings</button>
          </div>
        </div>
      </div>
    {/* Application confirmation modal */}
      {confirmJob && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:1000,display:'flex',alignItems:'center',justifyContent:'center',padding:'1rem'}}>
          <div style={{background:'#fff',borderRadius:'16px',padding:'2rem',width:'100%',maxWidth:'480px'}}>
            <div style={{fontWeight:800,fontSize:'1.05rem',color:'#0b1222',marginBottom:'0.25rem'}}>Confirm Application</div>
            <div style={{fontSize:'0.85rem',color:'#64748b',marginBottom:'1.25rem'}}>{confirmJob.title} — {confirmJob.company_name || confirmJob.employers?.company_name}</div>
            <div style={{background:'#f8fafc',borderRadius:'8px',padding:'0.875rem 1rem',marginBottom:'1.25rem',fontSize:'0.82rem',color:'#475569',lineHeight:1.65}}>
              By applying you confirm you hold the required SIA licence and have the legal right to work in the UK. Your verified profile will be shared with this employer.
            </div>
            <div style={{marginBottom:'1.25rem'}}>
              <label style={{fontSize:'0.82rem',fontWeight:700,color:'#334155',display:'block',marginBottom:'0.4rem'}}>Cover note <span style={{fontWeight:400,color:'#94a3b8'}}>(optional — 200 characters max)</span></label>
              <textarea value={coverNote} onChange={e=>setCoverNote(e.target.value.slice(0,200))} rows={3}
                placeholder="e.g. I have 4 years door supervision experience at city centre venues and am available immediately..."
                style={{width:'100%',padding:'0.6rem 0.875rem',border:'1px solid #e2e8f0',borderRadius:'8px',fontSize:'0.85rem',fontFamily:'inherit',resize:'vertical'}}/>
              <div style={{fontSize:'0.72rem',color:'#94a3b8',textAlign:'right',marginTop:'0.2rem'}}>{coverNote.length}/200</div>
            </div>
            <div style={{display:'flex',gap:'0.75rem'}}>
              <button onClick={submitApplication} disabled={applying===confirmJob.id}
                style={{flex:2,padding:'0.75rem',borderRadius:'8px',background:'#1a52a8',color:'#fff',fontWeight:700,fontSize:'0.88rem',border:'none',cursor:'pointer',fontFamily:'inherit'}}>
                {applying===confirmJob.id ? 'Submitting...' : 'Submit Application'}
              </button>
              <button onClick={()=>setConfirmJob(null)}
                style={{flex:1,padding:'0.75rem',borderRadius:'8px',background:'#f8fafc',color:'#475569',fontWeight:600,fontSize:'0.88rem',border:'1px solid #e2e8f0',cursor:'pointer',fontFamily:'inherit'}}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

// ── INVITE PAGE (/invite/:token) ──
function InvitePage() {
  const { token } = useParams();
  const { getToken } = useAuth();
  const [invite, setInvite] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [pageError, setPageError] = React.useState(null);
  const [expired, setExpired] = React.useState(false);
  const [acting, setActing] = React.useState(false);
  const [done, setDone] = React.useState(null); // 'accepted' | 'declined'

  React.useEffect(() => {
    async function load() {
      try {
        const data = await getInviteByToken(getToken, token);
        setInvite(data);
      } catch(e) {
        if (e.status === 410 || e.code === 'invite_expired') {
          setExpired(true);
        } else {
          setPageError(e.message || 'Failed to load invite');
        }
      }
      setLoading(false);
    }
    load();
  }, [token]);

  const handleAccept = async () => {
    setActing(true);
    try {
      await acceptInvite(getToken, token, invite.invite_wording_version);
      setDone('accepted');
    } catch(e) {
      if (e.status === 410 || e.code === 'invite_expired') {
        setExpired(true);
      } else if (e.code === 'wording_version_mismatch') {
        setPageError('The consent wording has been updated. Please reload this page and read again before accepting.');
      } else {
        setPageError(e.message || 'Failed to accept invite');
      }
    }
    setActing(false);
  };

  const handleDecline = async () => {
    setActing(true);
    try {
      await declineInvite(getToken, token);
      setDone('declined');
    } catch(e) {
      if (e.status === 410 || e.code === 'invite_expired') {
        setExpired(true);
      } else {
        setPageError(e.message || 'Failed to decline invite');
      }
    }
    setActing(false);
  };

  if (loading) return (
    <div className="page" style={{background:'var(--off)'}}>
      <Nav/>
      <div style={{textAlign:'center',padding:'4rem',color:'#94a3b8'}}>Loading...</div>
    </div>
  );

  return (
    <div className="page" style={{background:'var(--off)'}}>
      <Nav/>
      <div style={{maxWidth:'560px',margin:'0 auto',padding:'2rem 1.5rem'}}>
        {expired ? (
          <div className="dash-card">
            <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222',marginBottom:'0.5rem'}}>This invitation has expired</div>
            <div style={{fontSize:'0.88rem',color:'#64748b',lineHeight:1.7}}>
              The invitation link is no longer valid. Contact the employer directly if you are still interested in the role.
            </div>
          </div>
        ) : done === 'accepted' ? (
          <div className="dash-card" style={{textAlign:'center'}}>
            <div style={{fontSize:'2.5rem',marginBottom:'0.75rem',color:'#15803d'}}>&#10003;</div>
            <div style={{fontWeight:800,fontSize:'1.1rem',color:'#0b1222',marginBottom:'0.5rem'}}>Invitation accepted</div>
            <div style={{fontSize:'0.88rem',color:'#64748b',lineHeight:1.7}}>
              {invite?.accept_confirmation || `Thanks — ${invite?.employer_name || 'the employer'} will be in touch.`}
            </div>
          </div>
        ) : done === 'declined' ? (
          <div className="dash-card" style={{textAlign:'center'}}>
            <div style={{fontWeight:800,fontSize:'1.1rem',color:'#0b1222',marginBottom:'0.5rem'}}>Invitation declined</div>
            <div style={{fontSize:'0.88rem',color:'#64748b'}}>You have declined this invitation. No further action is needed.</div>
          </div>
        ) : pageError && !invite ? (
          <div className="dash-card">
            <div style={{fontWeight:700,color:'#b91c1c',marginBottom:'0.5rem'}}>Error</div>
            <div style={{fontSize:'0.88rem',color:'#64748b'}}>{pageError}</div>
          </div>
        ) : invite && invite.status !== 'invited' ? (
          <div className="dash-card">
            <div style={{fontWeight:700,fontSize:'1rem',color:'#0b1222',marginBottom:'0.5rem'}}>Invitation from {invite.employer_name}</div>
            <div style={{fontSize:'0.88rem',color:'#64748b'}}>
              This invitation has already been {invite.status}.
            </div>
          </div>
        ) : invite ? (
          <div className="dash-card">
            <div style={{fontWeight:800,fontSize:'1.1rem',color:'#0b1222',marginBottom:'0.5rem'}}>Talent pool invitation</div>
            <div style={{fontSize:'0.92rem',color:'#475569',marginBottom:'1.25rem'}}>
              <strong>{invite.employer_name}</strong> has invited you to join their talent pool.
            </div>
            <div style={{background:'#f0f9ff',border:'1px solid #bae6fd',borderRadius:'8px',padding:'1rem',fontSize:'0.85rem',color:'#0369a1',lineHeight:1.7,marginBottom:'1.5rem',whiteSpace:'pre-line'}}>
              {invite.invite_consent_copy}
            </div>
            {pageError && <div style={{color:'#b91c1c',fontSize:'0.85rem',marginBottom:'1rem'}}>{pageError}</div>}
            <div style={{display:'flex',gap:'0.75rem'}}>
              <button onClick={handleAccept} disabled={acting}
                style={{flex:1,padding:'0.75rem',borderRadius:'8px',background:'#1a52a8',color:'#fff',border:'none',fontWeight:700,fontSize:'0.88rem',cursor:'pointer',fontFamily:'inherit',opacity:acting?0.7:1}}>
                {acting ? 'Processing...' : 'Accept invitation'}
              </button>
              <button onClick={handleDecline} disabled={acting}
                style={{flex:1,padding:'0.75rem',borderRadius:'8px',background:'#f8fafc',color:'#475569',border:'1px solid #e2e8f0',fontWeight:600,fontSize:'0.88rem',cursor:'pointer',fontFamily:'inherit'}}>
                Decline
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ── CALLOUT RESPONSE PAGE (/callout/:token) ──
// Public — no auth required. Candidate responds to a shift callout from this page.
function CalloutResponsePage() {
  const { token } = useParams();
  const [data, setData] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [pageError, setPageError] = React.useState(null);
  const [saving, setSaving] = React.useState(false);
  const [currentResponse, setCurrentResponse] = React.useState(null);

  React.useEffect(() => {
    getCalloutPublic(token)
      .then(d => { setData(d); setCurrentResponse(d.response !== 'none' ? d.response : null); })
      .catch(e => setPageError(e.message || 'Failed to load callout'))
      .finally(() => setLoading(false));
  }, [token]);

  const handleRespond = async (response) => {
    setSaving(true);
    try {
      await respondToCallout(token, response);
      setCurrentResponse(response);
    } catch(e) {
      alert(e.message || 'Failed to record response');
    }
    setSaving(false);
  };

  const navStyle = { background: '#0b1222', padding: '1rem 1.5rem', display: 'flex', alignItems: 'center' };
  const logoStyle = { fontWeight: 800, fontSize: '1.1rem', textDecoration: 'none' };

  return (
    <div style={{ minHeight: '100vh', background: '#f9fafb' }}>
      <nav style={navStyle}>
        <a href="https://www.uksecurityjobs.co.uk" style={logoStyle}>
          <span style={{ color: '#3b82f6' }}>UK</span><span style={{ color: '#fff' }}>Security</span><span style={{ color: '#3b82f6' }}>Jobs</span>
        </a>
      </nav>
      <div style={{ maxWidth: 520, margin: '3rem auto', padding: '0 1rem' }}>
        {loading ? (
          <div style={{ textAlign: 'center', color: '#94a3b8', padding: '3rem' }}>Loading…</div>
        ) : pageError ? (
          <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: '2rem', textAlign: 'center', color: '#64748b' }}>
            <div style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>⚠</div>
            <div>{pageError}</div>
          </div>
        ) : data?.expired ? (
          <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: '2rem', textAlign: 'center', color: '#64748b' }}>
            <div style={{ fontWeight: 700, fontSize: '1rem', marginBottom: '0.5rem', color: '#0b1222' }}>Callout expired</div>
            <div style={{ fontSize: '0.88rem' }}>This callout link expired at shift start. No action needed.</div>
          </div>
        ) : data?.closed ? (
          <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: '2rem', textAlign: 'center', color: '#64748b' }}>
            <div style={{ fontWeight: 700, fontSize: '1rem', marginBottom: '0.5rem', color: '#0b1222' }}>Callout closed</div>
            <div style={{ fontSize: '0.88rem' }}>This callout has been closed by the employer.</div>
          </div>
        ) : (
          <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: '2rem' }}>
            <div style={{ fontWeight: 800, fontSize: '1.1rem', color: '#0b1222', marginBottom: '0.25rem' }}>
              Shift callout from {data.employer_name}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#64748b', marginBottom: '1.5rem' }}>
              Are you available for this shift?
            </div>
            <div style={{ background: '#f8fafc', borderRadius: 8, padding: '1rem', marginBottom: '1.5rem', fontSize: '0.88rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', borderBottom: '1px solid #f1f5f9' }}>
                <span style={{ color: '#94a3b8', fontWeight: 600 }}>Shift</span>
                <span style={{ fontWeight: 500, color: '#0b1222', textAlign: 'right', maxWidth: '65%' }}>
                  {fmtShiftRange(data.shift_start, data.shift_end)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', borderBottom: '1px solid #f1f5f9' }}>
                <span style={{ color: '#94a3b8', fontWeight: 600 }}>Site</span>
                <span style={{ fontWeight: 500, color: '#0b1222' }}>{data.site_town}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', borderBottom: data.rate ? '1px solid #f1f5f9' : 'none' }}>
                <span style={{ color: '#94a3b8', fontWeight: 600 }}>Role</span>
                <span style={{ fontWeight: 500, color: '#0b1222', textAlign: 'right', maxWidth: '60%' }}>{data.job_summary}</span>
              </div>
              {data.rate && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0' }}>
                  <span style={{ color: '#94a3b8', fontWeight: 600 }}>Rate</span>
                  <span style={{ fontWeight: 500, color: '#0b1222' }}>{data.rate}</span>
                </div>
              )}
            </div>
            {currentResponse ? (
              <div>
                <div style={{ textAlign: 'center', marginBottom: '1rem', padding: '0.75rem', borderRadius: 8,
                  background: currentResponse === 'yes' ? '#dcfce7' : '#f1f5f9',
                  color:      currentResponse === 'yes' ? '#15803d' : '#475569',
                  fontWeight: 700, fontSize: '0.88rem' }}>
                  {currentResponse === 'yes' ? 'You responded: Yes, I\'m available' : 'You responded: Not available'}
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button onClick={() => handleRespond('yes')} disabled={saving || currentResponse === 'yes'}
                    style={{ flex: 1, padding: '0.65rem', borderRadius: 8, border: 'none', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer', fontFamily: 'inherit',
                      background: currentResponse === 'yes' ? '#dcfce7' : '#15803d',
                      color:      currentResponse === 'yes' ? '#15803d' : '#fff',
                      opacity: saving ? 0.7 : 1 }}>
                    Yes, available
                  </button>
                  <button onClick={() => handleRespond('no')} disabled={saving || currentResponse === 'no'}
                    style={{ flex: 1, padding: '0.65rem', borderRadius: 8, border: 'none', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer', fontFamily: 'inherit',
                      background: currentResponse === 'no' ? '#f1f5f9' : '#f8fafc',
                      color: '#475569', border: '1px solid #e2e8f0',
                      opacity: saving ? 0.7 : 1 }}>
                    Not available
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button onClick={() => handleRespond('yes')} disabled={saving}
                  style={{ flex: 1, padding: '0.75rem', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff',
                    fontWeight: 700, fontSize: '0.92rem', cursor: 'pointer', fontFamily: 'inherit', opacity: saving ? 0.7 : 1 }}>
                  {saving ? 'Saving…' : 'Yes, I\'m available'}
                </button>
                <button onClick={() => handleRespond('no')} disabled={saving}
                  style={{ flex: 1, padding: '0.75rem', borderRadius: 8, border: '1px solid #e2e8f0', background: '#f8fafc', color: '#475569',
                    fontWeight: 700, fontSize: '0.92rem', cursor: 'pointer', fontFamily: 'inherit', opacity: saving ? 0.7 : 1 }}>
                  {saving ? 'Saving…' : 'Not available'}
                </button>
              </div>
            )}
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', textAlign: 'center', marginTop: '1rem' }}>
              You can change your response at any time before the shift starts.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ShiftAlertOptInPage() {
  const { token } = useParams();
  const API = 'https://uksecurityjobs-api.onrender.com';
  const [state, setState] = React.useState('loading'); // loading | ready | already | done | expired | error
  const [firstName, setFirstName] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    fetch(`${API}/api/shift-alerts/optin/${token}`)
      .then(r => r.json())
      .then(data => {
        if (!data.ok) { setState(data.error === 'expired' ? 'expired' : 'error'); return; }
        if (data.alreadyOptedIn) { setState('already'); return; }
        setFirstName(data.firstName || '');
        setState('ready');
      })
      .catch(() => setState('error'));
  }, [token]);

  const handleOptIn = async () => {
    setBusy(true);
    try {
      const r = await fetch(`${API}/api/shift-alerts/optin/${token}`, { method: 'POST' });
      const data = await r.json();
      if (data.ok) { setState('done'); return; }
      setState(data.error === 'expired' ? 'expired' : 'error');
    } catch { setState('error'); }
    finally { setBusy(false); }
  };

  const navStyle = { background: '#0b1222', padding: '1rem 1.5rem', display: 'flex', alignItems: 'center' };
  const logoStyle = { fontWeight: 800, fontSize: '1.1rem', textDecoration: 'none' };
  const card = { maxWidth: 520, margin: '3rem auto', padding: '0 1rem' };
  const inner = { background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: '2rem', fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif' };
  const h1s = { fontSize: '1.2rem', fontWeight: 800, color: '#0b1222', marginBottom: '0.75rem' };
  const ps = { fontSize: '0.9rem', color: '#4a5568', lineHeight: 1.75, marginBottom: '0.75rem' };
  const btn = { background: '#1a52a8', color: '#fff', fontWeight: 700, fontSize: '0.92rem', padding: '0.75rem 2rem', borderRadius: 8, border: 'none', cursor: 'pointer', marginTop: '0.5rem' };

  return (
    <div style={{ minHeight: '100vh', background: '#f9fafb' }}>
      <nav style={navStyle}>
        <a href="https://www.uksecurityjobs.co.uk" style={logoStyle}>
          <span style={{ color: '#3b82f6' }}>UK</span><span style={{ color: '#fff' }}>Security</span><span style={{ color: '#3b82f6' }}>Jobs</span>
        </a>
      </nav>
      <div style={card}>
        <div style={inner}>
          {state === 'loading' && <p style={{ ...ps, marginBottom: 0, color: '#94a3b8' }}>Loading…</p>}

          {state === 'ready' && (<>
            <h1 style={h1s}>Get shifts near you</h1>
            <p style={ps}>Send me shift alerts by email, text and WhatsApp. I can stop any time.</p>
            <button style={btn} onClick={handleOptIn} disabled={busy}>
              {busy ? 'Saving…' : 'Yes, send me shifts'}
            </button>
          </>)}

          {state === 'done' && (<>
            <h1 style={h1s}>Done</h1>
            <p style={ps}>We'll let you know when a shift comes up near you.</p>
            <p style={{ ...ps, marginBottom: 0 }}>
              <a href="https://app.uksecurityjobs.co.uk/profile" style={{ color: '#1a52a8', fontWeight: 600 }}>Finish your profile</a> to make sure employers can find you.
            </p>
          </>)}

          {state === 'already' && (<>
            <h1 style={h1s}>You're already signed up</h1>
            <p style={{ ...ps, marginBottom: 0 }}>You'll receive shift alerts when employers post near you. No action needed.</p>
          </>)}

          {state === 'expired' && (<>
            <h1 style={h1s}>This link has expired</h1>
            <p style={{ ...ps, marginBottom: 0 }}>Opt-in links are valid for 30 days. Log in and update your notification settings from your profile if you'd still like to receive shift alerts.</p>
          </>)}

          {state === 'error' && (<>
            <h1 style={h1s}>Something went wrong</h1>
            <p style={{ ...ps, marginBottom: 0 }}>This link doesn't look right. Contact <a href="mailto:admin@uksecurityjobs.co.uk" style={{ color: '#1a52a8' }}>admin@uksecurityjobs.co.uk</a> if you need help.</p>
          </>)}
        </div>
      </div>
    </div>
  );
}

function UnsubscribePage() {
  const { token } = useParams();
  const API = 'https://uksecurityjobs-api.onrender.com';
  const [state, setState] = React.useState('ready'); // ready | busy | done | error
  const navStyle = { background: '#0b1222', padding: '1rem 1.5rem', display: 'flex', alignItems: 'center' };
  const logoStyle = { fontWeight: 800, fontSize: '1.1rem', textDecoration: 'none' };
  const card = { maxWidth: 520, margin: '3rem auto', padding: '0 1rem' };
  const inner = { background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: '2rem', fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif' };
  const h1s = { fontSize: '1.2rem', fontWeight: 800, color: '#0b1222', marginBottom: '0.75rem' };
  const ps = { fontSize: '0.9rem', color: '#4a5568', lineHeight: 1.75, marginBottom: '1rem' };
  const btn = { background: '#0b1222', color: '#fff', fontWeight: 700, fontSize: '0.92rem', padding: '0.75rem 2rem', borderRadius: 8, border: 'none', cursor: 'pointer' };

  const handleUnsubscribe = async () => {
    setState('busy');
    try {
      const r = await fetch(`${API}/api/unsubscribe/${token}`, { method: 'POST' });
      const data = await r.json();
      setState(data.ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#f9fafb' }}>
      <nav style={navStyle}>
        <a href="https://www.uksecurityjobs.co.uk" style={logoStyle}>
          <span style={{ color: '#3b82f6' }}>UK</span><span style={{ color: '#fff' }}>Security</span><span style={{ color: '#3b82f6' }}>Jobs</span>
        </a>
      </nav>
      <div style={card}>
        <div style={inner}>
          {state === 'ready' && (<>
            <h1 style={h1s}>Unsubscribe from UKSecurityJobs emails?</h1>
            <p style={ps}>Click below to stop receiving these emails. You can re-subscribe at any time from your profile.</p>
            <button style={btn} onClick={handleUnsubscribe}>Unsubscribe</button>
          </>)}
          {state === 'busy' && <p style={ps}>Unsubscribing…</p>}
          {state === 'done' && (<>
            <h1 style={h1s}>Done</h1>
            <p style={{ ...ps, marginBottom: 0 }}>You won't get these emails any more.</p>
          </>)}
          {state === 'error' && (<>
            <h1 style={h1s}>Something went wrong</h1>
            <p style={{ ...ps, marginBottom: 0 }}>This link may no longer be valid. Contact <a href="mailto:admin@uksecurityjobs.co.uk" style={{ color: '#1a52a8' }}>admin@uksecurityjobs.co.uk</a> if you need help.</p>
          </>)}
        </div>
      </div>
    </div>
  );
}

// ── /shift-response/:token ────────────────────────────────────────────────────
function shiftDateLabel(startUtc) {
  const opts = { timeZone: 'Europe/London' };
  const today    = new Date().toLocaleDateString('en-GB', opts);
  const shiftDay = new Date(startUtc).toLocaleDateString('en-GB', opts);
  if (shiftDay === today) return 'Tonight';
  const tmr = new Date(); tmr.setDate(tmr.getDate() + 1);
  if (shiftDay === tmr.toLocaleDateString('en-GB', opts)) return 'Tomorrow';
  return new Date(startUtc).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long' });
}

const PAY_TERM_LABEL = { next_day: 'Next day', weekly: 'Weekly', monthly: 'Monthly' };

function ShiftResponsePage() {
  const { token } = useParams();
  const API = 'https://uksecurityjobs-api.onrender.com';
  const [shift, setShift]       = React.useState(null);
  const [state, setState]       = React.useState('loading'); // loading|ready|answered|filled|cancelled|expired|invalid
  const [response, setResponse] = React.useState(null);
  const [saving, setSaving]     = React.useState(false);

  React.useEffect(() => {
    fetch(`${API}/api/shift-response/${token}`)
      .then(r => { if (r.status === 404) { setState('invalid'); return null; } return r.json(); })
      .then(data => {
        if (!data) return;
        setShift(data);
        if (data.expired)                                  setState('expired');
        else if (data.shift_status === 'filled')           setState('filled');
        else if (data.shift_status === 'cancelled')        setState('cancelled');
        else if (data.response && data.response !== 'none') { setState('answered'); setResponse(data.response); }
        else                                               setState('ready');
      })
      .catch(() => setState('invalid'));
  }, [token]);

  const handleRespond = async (r) => {
    setSaving(true);
    try {
      const res  = await fetch(`${API}/api/shift-response/${token}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ response: r }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'token_expired')   { setState('expired');   return; }
        if (data.code === 'shift_filled')    { setState('filled');    return; }
        if (data.code === 'shift_cancelled') { setState('cancelled'); return; }
        return;
      }
      setResponse(r);
      setState('answered');
    } catch { /* silent */ } finally { setSaving(false); }
  };

  const navStyle  = { background: '#0b1222', padding: '1rem 1.5rem', display: 'flex', alignItems: 'center' };
  const logoStyle = { fontWeight: 800, fontSize: '1.1rem', textDecoration: 'none' };
  const cardWrap  = { maxWidth: 520, margin: '3rem auto', padding: '0 1rem' };
  const innerBox  = { background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: '2rem', fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif' };
  const h1s       = { fontSize: '1.2rem', fontWeight: 800, color: '#0b1222', marginBottom: '0.25rem', marginTop: 0 };
  const ps        = { fontSize: '0.88rem', color: '#64748b', marginBottom: '0.75rem' };
  const row       = { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0.45rem 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.88rem' };
  const lbl       = { color: '#94a3b8', fontWeight: 600, flexShrink: 0, marginRight: '1rem' };
  const val       = { fontWeight: 500, color: '#0b1222', textAlign: 'right' };

  const NavBar = () => (
    <nav style={navStyle}>
      <a href="https://www.uksecurityjobs.co.uk" style={logoStyle}>
        <span style={{ color: '#3b82f6' }}>UK</span><span style={{ color: '#fff' }}>Security</span><span style={{ color: '#3b82f6' }}>Jobs</span>
      </a>
    </nav>
  );

  const SimpleCard = ({ title, body }) => (
    <div style={{ minHeight: '100vh', background: '#f9fafb' }}>
      <NavBar/>
      <div style={cardWrap}><div style={innerBox}>
        <p style={{ fontWeight: 700, color: '#0b1222', marginBottom: '0.5rem', marginTop: 0 }}>{title}</p>
        <p style={{ ...ps, marginBottom: 0 }}>{body}</p>
      </div></div>
    </div>
  );

  if (state === 'loading')   return <SimpleCard title="Loading…" body=""/>;
  if (state === 'invalid')   return <SimpleCard title="Link not found" body={<>This link isn't valid. Contact <a href="mailto:admin@uksecurityjobs.co.uk" style={{ color: '#1a52a8' }}>admin@uksecurityjobs.co.uk</a> if you need help.</>}/>;
  if (state === 'expired')   return <SimpleCard title="Shift has started" body="This link expired when the shift started. No action needed."/>;
  if (state === 'filled')    return <SimpleCard title="This shift has been filled" body="Thanks for replying."/>;
  if (state === 'cancelled') return <SimpleCard title="This shift has been cancelled" body="No action needed."/>;

  const durationHours = (new Date(shift.shift_end) - new Date(shift.shift_start)) / 3_600_000;
  const estPay        = Math.round(shift.rate_per_hour * durationHours);
  const roleLabel     = shift.licence_types?.length ? shift.licence_types[0] : null;
  const headingLine   = roleLabel ? `${roleLabel}, ${shift.site_town}` : shift.site_town;
  const distLine      = shift.distance_miles != null ? `${Number(shift.distance_miles).toFixed(1)} miles from you` : null;

  return (
    <div style={{ minHeight: '100vh', background: '#f9fafb' }}>
      <NavBar/>
      <div style={cardWrap}>
        <div style={innerBox}>
          <p style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1a52a8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.2rem', marginTop: 0 }}>
            {shiftDateLabel(shift.shift_start)}
          </p>
          <h1 style={h1s}>{headingLine}</h1>
          {distLine && <p style={{ ...ps, marginBottom: '1.5rem' }}>{distLine}</p>}

          <div style={{ background: '#f8fafc', borderRadius: 8, padding: '0.25rem 1rem', marginBottom: '1.25rem' }}>
            <div style={row}>
              <span style={lbl}>Hours</span>
              <span style={val}>{fmtShiftRange(shift.shift_start, shift.shift_end)}</span>
            </div>
            <div style={row}>
              <span style={lbl}>Rate</span>
              <span style={val}>£{shift.rate_per_hour}/hr · est. £{estPay}</span>
            </div>
            <div style={row}>
              <span style={lbl}>Paid</span>
              <span style={val}>{PAY_TERM_LABEL[shift.pay_terms] || shift.pay_terms}</span>
            </div>
            <div style={row}>
              <span style={lbl}>Licence</span>
              <span style={{ ...val, textAlign: 'right', maxWidth: '60%' }}>{(shift.licence_types || []).join(', ')}</span>
            </div>
            <div style={{ ...row, borderBottom: 'none' }}>
              <span style={lbl}>Company</span>
              <span style={val}>{shift.employer_name || 'Confidential'}</span>
            </div>
          </div>

          {shift.notes && (
            <p style={{ ...ps, marginBottom: '0.75rem', whiteSpace: 'pre-line' }}>
              <strong style={{ color: '#0b1222' }}>About this shift:</strong> {shift.notes}
            </p>
          )}

          <p style={{ ...ps, marginBottom: '0.75rem' }}>
            The exact site address, contacts and tasks show once you're booked.
          </p>

          <div style={{ background: '#fef9c3', border: '1px solid #fde68a', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1.5rem', fontSize: '0.82rem', color: '#92400e', lineHeight: 1.6 }}>
            Have your passport or share code ready. The company checks your right to work when they call.
          </div>

          {state === 'answered' ? (
            <div>
              <div style={{ textAlign: 'center', padding: '0.75rem', borderRadius: 8, marginBottom: '0.75rem', fontWeight: 700, fontSize: '0.88rem',
                background: response === 'yes' ? '#dcfce7' : '#f1f5f9',
                color:      response === 'yes' ? '#15803d' : '#475569' }}>
                {response === 'yes' ? 'You said yes to this shift' : "You said this shift isn't for you"}
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button onClick={() => handleRespond('yes')} disabled={saving || response === 'yes'}
                  style={{ flex: 1, padding: '0.65rem', borderRadius: 8, border: 'none', fontWeight: 700, fontSize: '0.88rem',
                    cursor: response === 'yes' ? 'default' : 'pointer', fontFamily: 'inherit',
                    background: response === 'yes' ? '#dcfce7' : '#15803d',
                    color:      response === 'yes' ? '#15803d' : '#fff', opacity: saving ? 0.7 : 1 }}>
                  I want this shift
                </button>
                <button onClick={() => handleRespond('no')} disabled={saving || response === 'no'}
                  style={{ flex: 1, padding: '0.65rem', borderRadius: 8, fontWeight: 700, fontSize: '0.88rem',
                    cursor: response === 'no' ? 'default' : 'pointer', fontFamily: 'inherit',
                    background: response === 'no' ? '#f1f5f9' : '#f8fafc',
                    color: '#475569', border: '1px solid #e2e8f0', opacity: saving ? 0.7 : 1 }}>
                  Not for me
                </button>
              </div>
              <p style={{ fontSize: '0.75rem', color: '#94a3b8', textAlign: 'center', marginTop: '0.75rem', marginBottom: 0 }}>
                You can change your answer while the shift is open.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button onClick={() => handleRespond('yes')} disabled={saving}
                style={{ flex: 1, padding: '0.75rem', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff',
                  fontWeight: 700, fontSize: '0.92rem', cursor: 'pointer', fontFamily: 'inherit', opacity: saving ? 0.7 : 1 }}>
                {saving ? 'Saving…' : 'I want this shift'}
              </button>
              <button onClick={() => handleRespond('no')} disabled={saving}
                style={{ flex: 1, padding: '0.75rem', borderRadius: 8, border: '1px solid #e2e8f0', background: '#f8fafc', color: '#475569',
                  fontWeight: 700, fontSize: '0.92rem', cursor: 'pointer', fontFamily: 'inherit', opacity: saving ? 0.7 : 1 }}>
                {saving ? 'Saving…' : 'Not for me'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── /stop-shift-alerts/:token ─────────────────────────────────────────────────
function StopShiftAlertsPage() {
  const { token } = useParams();
  const API = 'https://uksecurityjobs-api.onrender.com';
  const [state, setState] = React.useState('ready'); // ready | busy | done | error

  const handleStop = async () => {
    setState('busy');
    try {
      const r    = await fetch(`${API}/api/shift-response/${token}/stop-alerts`, { method: 'POST' });
      const data = await r.json();
      setState(data.ok ? 'done' : 'error');
    } catch { setState('error'); }
  };

  const navStyle  = { background: '#0b1222', padding: '1rem 1.5rem', display: 'flex', alignItems: 'center' };
  const logoStyle = { fontWeight: 800, fontSize: '1.1rem', textDecoration: 'none' };
  const card      = { maxWidth: 520, margin: '3rem auto', padding: '0 1rem' };
  const inner     = { background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: '2rem', fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif' };
  const h1s       = { fontSize: '1.2rem', fontWeight: 800, color: '#0b1222', marginBottom: '0.75rem', marginTop: 0 };
  const ps        = { fontSize: '0.9rem', color: '#4a5568', lineHeight: 1.75, marginBottom: '0.75rem' };
  const btn       = { background: '#0b1222', color: '#fff', fontWeight: 700, fontSize: '0.92rem', padding: '0.75rem 2rem', borderRadius: 8, border: 'none', cursor: 'pointer' };

  return (
    <div style={{ minHeight: '100vh', background: '#f9fafb' }}>
      <nav style={navStyle}>
        <a href="https://www.uksecurityjobs.co.uk" style={logoStyle}>
          <span style={{ color: '#3b82f6' }}>UK</span><span style={{ color: '#fff' }}>Security</span><span style={{ color: '#3b82f6' }}>Jobs</span>
        </a>
      </nav>
      <div style={card}><div style={inner}>
        {state === 'ready' && (<>
          <h1 style={h1s}>Stop shift alerts?</h1>
          <p style={ps}>You won't receive any more shift alerts by email.</p>
          <button style={btn} onClick={handleStop}>Stop alerts</button>
        </>)}
        {state === 'busy' && <p style={{ ...ps, marginBottom: 0 }}>Saving…</p>}
        {state === 'done' && (<>
          <h1 style={h1s}>Done</h1>
          <p style={ps}>You won't get shift alerts any more.</p>
          <p style={{ ...ps, marginBottom: 0 }}>
            You can turn them back on from your{' '}
            <a href="https://app.uksecurityjobs.co.uk/profile" style={{ color: '#1a52a8', fontWeight: 600 }}>profile settings</a>.
          </p>
        </>)}
        {state === 'error' && (<>
          <h1 style={h1s}>Something went wrong</h1>
          <p style={{ ...ps, marginBottom: 0 }}>Contact <a href="mailto:admin@uksecurityjobs.co.uk" style={{ color: '#1a52a8' }}>admin@uksecurityjobs.co.uk</a> if you need help.</p>
        </>)}
      </div></div>
    </div>
  );
}

// ── MY SHIFTS PAGE ─────────────────────────────────────────────────────────────
function MyShiftsPage() {
  const { getToken } = useAuth();
  const navigate     = useNavigate();

  const [data, setData]               = React.useState(null);
  const [loading, setLoading]         = React.useState(true);
  const [expanded, setExpanded]       = React.useState(null);
  const [alertsOn, setAlertsOn]       = React.useState(false);
  const [alertPending, setAlertPending] = React.useState(false);
  const [alertSaving, setAlertSaving]   = React.useState(false);
  const [deferPrompt, setDeferPrompt]   = React.useState(null);
  const [showInstall, setShowInstall]   = React.useState(false);
  const [isIos, setIsIos]               = React.useState(false);

  React.useEffect(() => {
    apiRequest('/api/candidates/me/shifts', 'GET', null, getToken)
      .then(d => { setData(d); setAlertsOn(!!d.alerts); })
      .catch(() => setData({ booked: [], near_you: [], alerts: false }))
      .finally(() => setLoading(false));
  }, []);

  // PWA install prompt — show once, only outside standalone mode
  React.useEffect(() => {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || window.navigator.standalone;
    if (standalone) return;
    let dismissed = false;
    try { dismissed = !!localStorage.getItem('uksj_install_dismissed'); } catch(e) {}
    if (dismissed) return;
    setIsIos(ios);
    if (ios) {
      setShowInstall(true);
    } else {
      const handler = (e) => { e.preventDefault(); setDeferPrompt(e); setShowInstall(true); };
      window.addEventListener('beforeinstallprompt', handler);
      return () => window.removeEventListener('beforeinstallprompt', handler);
    }
  }, []);

  const dismissInstall = () => {
    setShowInstall(false);
    try { localStorage.setItem('uksj_install_dismissed', '1'); } catch(e) {}
  };

  const doInstall = async () => {
    if (!deferPrompt) return;
    deferPrompt.prompt();
    const { outcome } = await deferPrompt.userChoice;
    if (outcome === 'accepted') dismissInstall();
    else { setShowInstall(false); setDeferPrompt(null); }
  };

  const handleAlertToggle = (val) => {
    if (val && !alertsOn)  { setAlertPending(true); return; }
    if (!val && alertsOn) {
      setAlertSaving(true);
      apiRequest('/api/candidates/me/shift-alerts', 'PATCH', { opt_in: false }, getToken)
        .then(() => setAlertsOn(false))
        .catch(() => {})
        .finally(() => setAlertSaving(false));
    }
  };

  const confirmAlerts = () => {
    setAlertSaving(true);
    apiRequest('/api/candidates/me/shift-alerts', 'PATCH', { opt_in: true }, getToken)
      .then(() => { setAlertsOn(true); setAlertPending(false); })
      .catch(() => setAlertPending(false))
      .finally(() => setAlertSaving(false));
  };

  const PAY = { next_day: 'Next day', weekly: 'Weekly', monthly: 'Monthly' };

  const pg       = { minHeight:'100vh', background:'#0E1B2E', paddingBottom:72, fontFamily:"-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif" };
  const topBar   = { background:'#0b1222', padding:'1rem 1.25rem', display:'flex', alignItems:'center', justifyContent:'space-between', borderBottom:'1px solid #1e293b' };
  const logoA    = { fontWeight:800, fontSize:'1rem', textDecoration:'none', color:'#fff' };
  const sec      = { padding:'1.25rem 1rem 0' };
  const sTitle   = { fontWeight:800, fontSize:'0.95rem', color:'#fff', marginBottom:'0.75rem', textTransform:'uppercase', letterSpacing:'0.05em' };
  const bCard    = { background:'linear-gradient(135deg,#1a52a8,#1e3a8a)', borderRadius:12, padding:'1rem 1.1rem', marginBottom:'0.75rem', color:'#fff' };
  const nCard    = { background:'#fff', borderRadius:12, padding:'1rem 1.1rem', marginBottom:'0.75rem', border:'1px solid #e2e8f0' };
  const btmNav   = { position:'fixed', bottom:0, left:0, right:0, height:56, background:'#0b1222', display:'flex', borderTop:'1px solid #1e293b' };
  const navBtn   = (active) => ({ flex:1, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:2, cursor:'pointer', color: active?'#3b82f6':'#64748b', fontSize:'0.65rem', fontWeight:700, border:'none', background:'none', fontFamily:'inherit' });

  return (
    <div style={pg}>
      {/* Top bar */}
      <nav style={topBar}>
        <a href="https://www.uksecurityjobs.co.uk" style={logoA}>
          <span style={{color:'#3b82f6'}}>UK</span>Security<span style={{color:'#3b82f6'}}>Jobs</span>
        </a>
        <span style={{fontSize:'0.8rem',color:'#94a3b8',fontWeight:600}}>My Shifts</span>
      </nav>

      {/* Install prompt (mockup 11) */}
      {showInstall && (
        <div style={{margin:'1rem 1rem 0',background:'#1e293b',border:'1px solid #334155',borderRadius:12,padding:'1rem 1.1rem'}}>
          <div style={{fontWeight:700,fontSize:'0.92rem',color:'#fff',marginBottom:'0.5rem'}}>
            Add to your home screen
          </div>
          {isIos ? (
            <div style={{fontSize:'0.83rem',color:'#94a3b8',lineHeight:1.75}}>
              <div>1. Tap the <strong style={{color:'#fff'}}>Share</strong> button{' '}
                <svg style={{verticalAlign:'text-bottom'}} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
              </div>
              <div>2. Tap <strong style={{color:'#fff'}}>Add to Home Screen</strong></div>
              <div>3. Tap <strong style={{color:'#fff'}}>Add</strong></div>
            </div>
          ) : (
            <div style={{fontSize:'0.83rem',color:'#94a3b8',lineHeight:1.7}}>
              Install the app for one-tap access to your shifts from your home screen.
            </div>
          )}
          <div style={{display:'flex',gap:'0.5rem',marginTop:'0.75rem'}}>
            {!isIos && deferPrompt && (
              <button onClick={doInstall} style={{flex:1,padding:'0.55rem',borderRadius:8,background:'#1a52a8',color:'#fff',fontWeight:700,fontSize:'0.82rem',border:'none',cursor:'pointer',fontFamily:'inherit'}}>
                Install
              </button>
            )}
            <button onClick={dismissInstall} style={{flex:1,padding:'0.55rem',borderRadius:8,background:'transparent',color:'#94a3b8',fontWeight:600,fontSize:'0.82rem',border:'1px solid #334155',cursor:'pointer',fontFamily:'inherit'}}>
              {isIos ? 'Got it' : 'Not now'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div style={{padding:'3rem 1rem',textAlign:'center',color:'#64748b',fontSize:'0.9rem'}}>Loading your shifts…</div>
      ) : (
        <>
          {/* ── BOOKED SHIFTS ── */}
          <div style={sec}>
            <div style={sTitle}>Booked</div>
            {data.booked.length === 0 ? (
              <div style={{fontSize:'0.88rem',color:'#64748b',marginBottom:'0.5rem'}}>No upcoming booked shifts.</div>
            ) : data.booked.map(s => {
              const open = expanded === s.id;
              return (
                <div key={s.id} style={bCard}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'0.25rem'}}>
                    <div style={{fontWeight:800,fontSize:'1.05rem'}}>{shiftDateLabel(s.shift_start)}</div>
                    <div style={{fontSize:'0.73rem',background:'rgba(255,255,255,0.18)',padding:'0.18rem 0.6rem',borderRadius:999,fontWeight:700}}>Booked</div>
                  </div>
                  <div style={{fontWeight:700,fontSize:'0.92rem',marginBottom:'0.1rem'}}>{s.site_town}</div>
                  <div style={{fontSize:'0.82rem',opacity:0.82,marginBottom:'0.3rem'}}>{fmtShiftRange(s.shift_start, s.shift_end)}</div>
                  <div style={{fontSize:'0.8rem',opacity:0.78,marginBottom:'0.6rem'}}>
                    {s.employer_name}{s.site_name ? ` · ${s.site_name}` : ''}
                  </div>
                  <div style={{fontSize:'0.82rem',opacity:0.82,marginBottom:'0.75rem'}}>
                    £{s.rate_per_hour}/hr · {PAY[s.pay_terms] || s.pay_terms}
                  </div>
                  <button onClick={() => setExpanded(open ? null : s.id)}
                    style={{background:'rgba(255,255,255,0.15)',color:'#fff',border:'none',borderRadius:8,padding:'0.45rem 0.9rem',fontSize:'0.82rem',fontWeight:700,cursor:'pointer',fontFamily:'inherit',display:'inline-flex',alignItems:'center',gap:'0.4rem'}}>
                    Site details and contacts
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                      <polyline points={open ? '18 15 12 9 6 15' : '6 9 12 15 18 9'}/>
                    </svg>
                  </button>
                  {open && (
                    <div style={{marginTop:'0.75rem',paddingTop:'0.75rem',borderTop:'1px solid rgba(255,255,255,0.2)',fontSize:'0.83rem',lineHeight:1.75}}>
                      {s.site_address && (
                        <div style={{marginBottom:'0.35rem'}}>
                          <span style={{opacity:0.7}}>Address: </span>
                          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.site_address)}`}
                            target="_blank" rel="noopener noreferrer"
                            style={{color:'#93c5fd',fontWeight:600}}>{s.site_address}</a>
                        </div>
                      )}
                      {s.report_to && (
                        <div style={{marginBottom:'0.35rem'}}>
                          <span style={{opacity:0.7}}>Report to: </span>{s.report_to}
                        </div>
                      )}
                      {s.escalation_contacts && (
                        <div style={{marginBottom:'0.35rem'}}>
                          <span style={{opacity:0.7}}>Escalation: </span>{s.escalation_contacts}
                        </div>
                      )}
                      {s.site_tasks && (
                        <div>
                          <span style={{opacity:0.7}}>Tasks: </span>{s.site_tasks}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* ── SHIFTS NEAR YOU ── */}
          <div style={sec}>
            <div style={sTitle}>Shifts near you</div>
            {data.near_you.length === 0 ? (
              <div style={{fontSize:'0.88rem',color:'#64748b',marginBottom:'0.5rem'}}>
                No shifts near you right now. New shifts appear here and by email.
              </div>
            ) : data.near_you.map(s => {
              const yes = s.response === 'yes';
              const no  = s.response === 'no';
              return (
                <div key={s.id} style={nCard}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'0.2rem'}}>
                    <div style={{fontWeight:800,fontSize:'0.98rem',color:'#0b1222'}}>{shiftDateLabel(s.shift_start)}</div>
                    {s.distance_miles != null && (
                      <div style={{fontSize:'0.75rem',color:'#64748b',fontWeight:600}}>{s.distance_miles} mi</div>
                    )}
                  </div>
                  <div style={{fontWeight:700,fontSize:'0.9rem',color:'#0b1222',marginBottom:'0.1rem'}}>{s.site_town}</div>
                  <div style={{fontSize:'0.82rem',color:'#475569',marginBottom:'0.2rem'}}>{fmtShiftRange(s.shift_start, s.shift_end)}</div>
                  {s.employer_name && <div style={{fontSize:'0.8rem',color:'#64748b',marginBottom:'0.2rem'}}>{s.employer_name}</div>}
                  <div style={{fontSize:'0.82rem',color:'#475569',marginBottom:'0.7rem'}}>
                    £{s.rate_per_hour}/hr · {PAY[s.pay_terms] || s.pay_terms}
                  </div>
                  {yes ? (
                    <div style={{fontSize:'0.85rem',color:'#15803d',fontWeight:700,padding:'0.5rem 0.75rem',background:'#f0fdf4',borderRadius:8,border:'1px solid #bbf7d0'}}>
                      You said yes. Waiting for the company.
                    </div>
                  ) : no ? (
                    <div style={{fontSize:'0.85rem',color:'#64748b'}}>
                      You said no.{' '}
                      <a href={`/shift-response/${s.token}`} style={{color:'#1a52a8',fontWeight:600}}>
                        Change your answer
                      </a>
                    </div>
                  ) : (
                    <div style={{display:'flex',gap:'0.5rem'}}>
                      <a href={`/shift-response/${s.token}`}
                        style={{flex:1,display:'block',textAlign:'center',padding:'0.55rem',borderRadius:8,background:'#1a52a8',color:'#fff',fontWeight:700,fontSize:'0.85rem',textDecoration:'none'}}>
                        I want it
                      </a>
                      <a href={`/shift-response/${s.token}`}
                        style={{flex:1,display:'block',textAlign:'center',padding:'0.55rem',borderRadius:8,background:'#f1f5f9',color:'#475569',fontWeight:700,fontSize:'0.85rem',textDecoration:'none'}}>
                        Details
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* ── SHIFT ALERTS TOGGLE ── */}
          <div style={{...sec, paddingBottom:'1.25rem'}}>
            <div style={{background:'#1e293b',borderRadius:12,padding:'1rem 1.1rem',border:'1px solid #334155'}}>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'0.35rem'}}>
                <div style={{fontWeight:700,fontSize:'0.92rem',color:'#fff'}}>Shift alerts</div>
                <button
                  disabled={alertSaving}
                  onClick={() => handleAlertToggle(!alertsOn)}
                  aria-label={alertsOn ? 'Turn off shift alerts' : 'Turn on shift alerts'}
                  style={{width:48,height:26,borderRadius:13,border:'none',cursor:alertSaving?'default':'pointer',
                    background:alertsOn?'#1a52a8':'#374151',position:'relative',transition:'background 0.2s',padding:0,flexShrink:0}}>
                  <span style={{position:'absolute',top:3,left:alertsOn?24:3,width:20,height:20,
                    borderRadius:'50%',background:'#fff',transition:'left 0.2s',display:'block'}}/>
                </button>
              </div>
              <div style={{fontSize:'0.82rem',color:'#94a3b8',lineHeight:1.6}}>
                {alertsOn
                  ? "You're receiving shift alerts by email, text and WhatsApp."
                  : 'Turn on to get shift alerts by email, text and WhatsApp.'}
              </div>
              {alertPending && (
                <div style={{marginTop:'0.75rem',paddingTop:'0.75rem',borderTop:'1px solid #334155'}}>
                  <div style={{fontSize:'0.85rem',color:'#e2e8f0',lineHeight:1.65,marginBottom:'0.75rem'}}>
                    Send me shift alerts by email, text and WhatsApp. I can stop any time.
                  </div>
                  <div style={{display:'flex',gap:'0.5rem'}}>
                    <button onClick={confirmAlerts} disabled={alertSaving}
                      style={{flex:1,padding:'0.55rem',borderRadius:8,background:'#1a52a8',color:'#fff',fontWeight:700,fontSize:'0.82rem',border:'none',cursor:'pointer',fontFamily:'inherit'}}>
                      {alertSaving ? 'Saving…' : 'Turn on'}
                    </button>
                    <button onClick={() => setAlertPending(false)} disabled={alertSaving}
                      style={{flex:1,padding:'0.55rem',borderRadius:8,background:'transparent',color:'#94a3b8',fontWeight:600,fontSize:'0.82rem',border:'1px solid #334155',cursor:'pointer',fontFamily:'inherit'}}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Bottom nav */}
      <div style={btmNav}>
        <button style={navBtn(true)} onClick={() => navigate('/shifts')}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <rect x="3" y="4" width="18" height="18" rx="2"/>
            <line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/>
            <line x1="3" y1="10" x2="21" y2="10"/>
          </svg>
          Shifts
        </button>
        <button style={navBtn(false)} onClick={() => navigate('/dashboard')}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
            <circle cx="12" cy="7" r="4"/>
          </svg>
          Profile
        </button>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { isLoaded, isSignedIn } = useUser();
  const location = useLocation();
  if (!isLoaded) return null;
  if (!isSignedIn) {
    const intended = location.pathname + location.search;
    return <Navigate to={`/sign-in?redirect=${encodeURIComponent(intended)}`} replace/>;
  }
  return children;
}

export default function App() {
  return (
    <ClerkProvider publishableKey={CLERK_KEY}>
      <BrowserRouter>
        <MetaPixelPageView/>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace/>}/>
          <Route path="/sign-up" element={<SignUpPage/>}/>
          <Route path="/sign-in" element={<SignInPage/>}/>
          <Route path="/employer/sign-up" element={<EmployerSignUpPage/>}/>
          <Route path="/forgot-password" element={<ForgotPasswordPage/>}/>
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard/></ProtectedRoute>}/>
          <Route path="/employer" element={<ProtectedRoute><EmployerDashboard/></ProtectedRoute>}/>
          <Route path="/jobs" element={<JobListingsPage/>}/>
          <Route path="/profile" element={<ProtectedRoute><div className="page" style={{background:'var(--off)'}}><Nav/><ProfileBuilder/></div></ProtectedRoute>}/>
          <Route path="/invite/:token" element={<ProtectedRoute><InvitePage/></ProtectedRoute>}/>
          <Route path="/callout/:token" element={<CalloutResponsePage/>}/>
          <Route path="/shift-alerts/:token" element={<ShiftAlertOptInPage/>}/>
          <Route path="/unsubscribe/:token" element={<UnsubscribePage/>}/>
          <Route path="/shifts" element={<ProtectedRoute><MyShiftsPage/></ProtectedRoute>}/>
          <Route path="/shift-response/:token" element={<ShiftResponsePage/>}/>
          <Route path="/stop-shift-alerts/:token" element={<StopShiftAlertsPage/>}/>
          <Route path="*" element={<Navigate to="/dashboard" replace/>}/>
        </Routes>
      </BrowserRouter>
    </ClerkProvider>
  );
}
