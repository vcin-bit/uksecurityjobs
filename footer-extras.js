/* ============================================================
   UKSecurityJobs — shared cookie consent
   Single source of truth. Include on every public page with:
     <script src="/footer-extras.js?v=2" defer></script>
   Browsers may keep this file for a month: raise the number on every page when it changes.
   Do NOT include on admin.html or sign-in pages.

   - Injects the consent banner and its styles.
   - Google Analytics (G-23Z2MEN8N5) loads ONLY after "Accept".
   - Meta Pixel (1080163437752517) loads ONLY after "Accept".
   - Choice stored in localStorage key 'cookie_consent'.
   - window.openCookieSettings() re-opens the banner so users
     can change their choice (wire a footer link to it).
   ============================================================ */
(function () {
  var GA_ID    = 'G-23Z2MEN8N5';
  var PIXEL_ID = '1080163437752517';
  var STORE_KEY = 'cookie_consent';

  // ---- styles (matches the existing site banner) ----
  var css = ''
    + '#cookie-banner{position:fixed;bottom:0;left:0;right:0;z-index:9999;'
    + 'background:#0b1222;border-top:1px solid #1e293b;padding:1.25rem 2rem;'
    + 'display:flex;align-items:center;justify-content:space-between;'
    + 'flex-wrap:wrap;gap:1rem;transform:translateY(100%);'
    + 'transition:transform 0.3s ease;font-family:-apple-system,BlinkMacSystemFont,'
    + "'Segoe UI','Helvetica Neue',Arial,sans-serif;}"
    + '#cookie-banner.show{transform:translateY(0);}'
    + '#cookie-banner p{font-size:0.82rem;color:#94a3b8;line-height:1.65;'
    + 'margin:0;max-width:700px;}'
    + '#cookie-banner p a{color:#93c5fd;text-decoration:none;font-weight:600;}'
    + '#cookie-banner p a:hover{text-decoration:underline;}'
    + '.cookie-btns{display:flex;gap:0.75rem;flex-shrink:0;}'
    + '.cookie-accept{background:#1a52a8;color:#fff;border:none;border-radius:7px;'
    + 'padding:0.6rem 1.5rem;font-size:0.85rem;font-weight:700;cursor:pointer;'
    + 'font-family:inherit;white-space:nowrap;}'
    + '.cookie-reject{background:transparent;color:#94a3b8;border:1px solid #334155;'
    + 'border-radius:7px;padding:0.6rem 1.5rem;font-size:0.85rem;font-weight:700;'
    + 'cursor:pointer;font-family:inherit;white-space:nowrap;}'
    + '.cookie-reject:hover{color:#cbd5e1;border-color:#475569;}'
    + '@media(max-width:600px){#cookie-banner{padding:1rem 1.25rem;}'
    + '.cookie-btns{width:100%;}.cookie-accept,.cookie-reject{flex:1;text-align:center;}}'
    // Menu on phones: wrap it, so the page fits the screen and the join button shows.
    + '@media(max-width:768px){.nav{height:auto;position:static;}'
    + '.nav .nav-inner{flex-wrap:wrap;gap:0.6rem 1rem;padding:0.75rem 1.25rem;}'
    + '.nav .nav-links{flex-wrap:wrap;gap:0.6rem 1rem;}}';

  // ---- banner markup ----
  var bannerHTML = ''
    + '<div id="cookie-banner" role="dialog" aria-label="Cookie consent">'
    + '<p>We use essential cookies to keep the site working, and analytics '
    + 'and advertising cookies (Google Analytics, Meta Pixel) to understand '
    + 'how it is used. These are set only with your consent. '
    + '<a href="/cookies">Cookie Policy</a> &middot; '
    + '<a href="/privacy">Privacy Policy</a></p>'
    + '<div class="cookie-btns">'
    + '<button type="button" class="cookie-reject" id="cookie-reject-btn">Reject</button>'
    + '<button type="button" class="cookie-accept" id="cookie-accept-btn">Accept</button>'
    + '</div></div>';

  // ---- GA4 loader: runs only on consent ----
  function loadGA() {
    if (window._gaLoaded) return;
    window._gaLoaded = true;
    var s = document.createElement('script');
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    s.async = true;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    function gtag() { dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag('js', new Date());
    gtag('config', GA_ID);
  }

  // ---- Meta Pixel loader: runs only on consent ----
  function loadPixel() {
    if (window._pixelLoaded) return;
    window._pixelLoaded = true;
    // Standard Meta Pixel base code (no personal data sent).
    !function(f,b,e,v,n,t,s){
      if(f.fbq)return;n=f.fbq=function(){n.callMethod?
      n.callMethod.apply(n,arguments):n.queue.push(arguments)};
      if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
      n.queue=[];t=b.createElement(e);t.async=!0;
      t.src=v;s=b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t,s)
    }(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', PIXEL_ID);
    fbq('track', 'PageView');
  }

  function show() {
    var b = document.getElementById('cookie-banner');
    if (b) b.classList.add('show');
  }
  function hide() {
    var b = document.getElementById('cookie-banner');
    if (b) b.classList.remove('show');
  }

  function accept() {
    try { localStorage.setItem(STORE_KEY, 'accepted'); } catch (e) {}
    hide();
    loadGA();
    loadPixel();
  }
  function reject() {
    try { localStorage.setItem(STORE_KEY, 'rejected'); } catch (e) {}
    hide();
  }

  // Re-open the banner so the user can change their choice.
  window.openCookieSettings = function () {
    show();
  };

  function init() {
    // styles
    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    // banner
    var wrap = document.createElement('div');
    wrap.innerHTML = bannerHTML;
    document.body.appendChild(wrap.firstChild);

    document.getElementById('cookie-accept-btn').addEventListener('click', accept);
    document.getElementById('cookie-reject-btn').addEventListener('click', reject);

    // footer link
    var footerBlock = document.querySelector('.foot-legal') || document.querySelector('.foot-links');
    if (footerBlock) {
      var rightsLink = document.createElement('a');
      rightsLink.href = '/privacy#your-rights';
      rightsLink.textContent = 'Your Rights';
      footerBlock.appendChild(rightsLink);

      var link = document.createElement('a');
      link.href = '#';
      link.textContent = 'Cookie Settings';
      link.addEventListener('click', function (e) {
        e.preventDefault();
        openCookieSettings();
      });
      footerBlock.appendChild(link);
    }

    // Carry a link's utm_source tag on to the app's sign-up links, and through our own
    // pages on the way there, so sign-ups can be counted in totals. Nothing is stored on
    // the visitor's device.
    var tag = new URLSearchParams(window.location.search).get('utm_source');
    if (tag && /^[a-z_]{1,30}$/.test(tag)) {
      document.querySelectorAll('a[href]').forEach(function (a) {
        var ourPage = a.host === window.location.host && a.protocol === window.location.protocol
          && a.pathname !== window.location.pathname;
        var signUp = a.host === 'app.uksecurityjobs.co.uk' && a.pathname === '/sign-up';
        if (!ourPage && !signUp) return;
        var url = new URL(a.href);
        if (!url.searchParams.has('utm_source')) {
          url.searchParams.set('utm_source', tag);
          a.href = url.toString();
        }
      });
    }

    // apply any stored choice
    var consent = null;
    try { consent = localStorage.getItem(STORE_KEY); } catch (e) {}

    if (consent === 'accepted') {
      loadGA();
      loadPixel();
    } else if (consent === 'rejected') {
      // do nothing — GA stays off
    } else {
      // no choice yet — show the banner shortly after load
      setTimeout(show, 800);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
