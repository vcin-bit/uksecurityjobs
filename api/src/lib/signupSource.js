// Counts where new officers heard about the site, as weekly totals only.
// Nothing here is saved, or logged, against the officer.
const SOURCES = new Set([
  'google', 'facebook', 'linkedin', 'youtube', 'indeed', 'workmate',
  'training_centre', 'employer', 'email', 'other',
]);

function cleanSource(value) {
  const s = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return SOURCES.has(s) ? s : 'not_given';
}

// Never throws: a missed count must not break a sign-up.
async function countSignupSource(supabase, value) {
  try {
    const { error } = await supabase.rpc('count_signup_source', { p_source: cleanSource(value) });
    if (error) console.error('Sign-up source count failed:', error.message);
  } catch (err) {
    console.error('Sign-up source count failed:', err.message);
  }
}

module.exports = { cleanSource, countSignupSource };
