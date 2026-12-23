/**
 * functions/vacancies/index.js
 *
 * Pages Function for /vacancies (the job list page).
 * Puts the live jobs from public_active_jobs into the static vacancies.html,
 * so search engines and visitors without JavaScript can see and follow them.
 * The page's own script still loads afterwards and runs the filters.
 *
 * No JobPosting markup here: Google wants that on the single job pages only.
 *
 * Resilient: on a Supabase error, or with no live jobs, serves the page
 * unchanged. Never returns 5xx because of the job list.
 */

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const RATE_SUFFIX = { hourly: '/hr', daily: '/day', annual: '/yr' };

export function countText(n) {
  return `${n} vacanc${n === 1 ? 'y' : 'ies'} available`;
}

// Same markup as renderJobs() in vacancies.html, so nothing jumps when the script runs.
export function renderJobs(jobs) {
  return jobs.map(job => {
    const href    = `/vacancies/${esc(job.id)}`;
    const hi      = job.rate_to && String(job.rate_to) !== String(job.rate_from) ? `\u2013${esc(job.rate_to)}` : '';
    const licence = Array.isArray(job.licences_required) ? job.licences_required[0] : null;
    return `<div class="job-card">
      <div style="flex:1">
        <a href="${href}" class="job-title" style="text-decoration:none;color:inherit;">${esc(job.title)}</a>
        <div class="job-company">${esc(job.company_name)} &mdash; ${esc(job.location)}</div>
        <div class="job-meta">
          <span class="job-badge badge-green">Verified Employer</span>
          ${licence ? `<span class="job-badge badge-blue">${esc(licence)}</span>` : ''}
        </div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        ${job.rate_from ? `<div class="job-rate">\u00a3${esc(job.rate_from)}${hi}<span class="job-rate-sub">${RATE_SUFFIX[job.rate_type] || ''}</span></div>` : ''}
        <a href="${href}" class="job-apply">View job &rarr;</a>
      </div>
    </div>`;
  }).join('\n');
}

export async function onRequestGet({ request, env }) {
  let jobs = [];
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) {
    try {
      const url = new URL(`${env.SUPABASE_URL}/rest/v1/public_active_jobs`);
      url.searchParams.set('select', 'id,title,company_name,location,rate_from,rate_to,rate_type,licences_required');
      url.searchParams.set('order', 'created_at.desc');
      const res = await fetch(url.toString(), {
        headers: {
          apikey:        env.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
          Accept:        'application/json',
        },
      });
      if (res.ok) jobs = await res.json();
      else console.error('[vacancies] Supabase', res.status, await res.text());
    } catch (err) {
      console.error('[vacancies] Supabase fetch failed:', err.message);
    }
  } else {
    console.error('[vacancies] SUPABASE_URL or SUPABASE_ANON_KEY not set');
  }

  const shell = await env.ASSETS.fetch(request);
  if (!jobs.length || !shell.ok) return shell;

  const rewritten = new HTMLRewriter()
    .on('#jobsCount', { element(el) { el.setInnerContent(countText(jobs.length)); } })
    .on('#jobsList', {
      element(el) {
        el.setAttribute('data-server-list', 'true');
        el.setInnerContent(renderJobs(jobs), { html: true });
      },
    })
    .transform(shell);

  return new Response(rewritten.body, {
    status: 200,
    headers: {
      'Content-Type':  'text/html;charset=UTF-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
