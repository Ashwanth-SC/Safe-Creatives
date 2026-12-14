/* Sensory Spaces by Safe Creatives — shared site script.
 * - Renders the header and footer (one source for every page; body[data-page] marks the current link)
 * - Pricing rules and software plans shared by /pricing and /price-your-home
 * - Small UI helpers: mobile nav, scroll reveal */
(function () {
  'use strict';

  const CONTACT = {
    phone: '+91 97898 90877',
    tel: '+919789890877',
    wa: '919789890877',
    email: 'ashwanth@sensoryspaces.life',
    gstin: '33AFGFS9309R1Z8',
  };

  // ---------- pricing rules ----------
  const PRICE = {
    pkg: 59999,        // per room: 1 panel, 4 on/off switches, 2 IR blasters, local software, installation
    onoff: 5999,       // each on/off appliance beyond 4 in a room
    remote: 9999,      // each remote-controlled product beyond 2 in a room
    incOnOff: 4,
    incRemote: 2,
    gst: 0.18,
    advance: 0.8,      // 80% after the initial consultation, balance at delivery
  };

  // ---------- software plans (chosen at step 3 of the deployment plan) ----------
  // Subscription prices are not public yet: they are quoted at the consultation.
  const SOFTWARE = [
    { key: 'basic', tag: 'Basic', name: 'In-house, local control', desc: 'Panels in every room, run inside the home. No app integration.', sub: false },
    { key: 'app', tag: '+ App', name: 'App and home control', desc: 'Control your home over Wi-Fi from the app, even when you are away.', sub: true },
    { key: 'ai', tag: '+ AI', name: 'AI assistant in each room', desc: 'Talk to an AI assistant in every room, through the panel.', sub: true },
  ];
  const swByKey = (k) => SOFTWARE.find((x) => x.key === k) || SOFTWARE[0];
  function loadSoftware() {
    const q = new URLSearchParams(location.search).get('sw');
    if (q && SOFTWARE.some((x) => x.key === q)) return q;
    try { const s = localStorage.getItem('ss_sw'); if (s && SOFTWARE.some((x) => x.key === s)) return s; } catch (e) { /* storage off */ }
    return 'basic';
  }
  function saveSoftware(k) { try { localStorage.setItem('ss_sw', k); } catch (e) { /* storage off */ } }

  // Radio cards for the three plans; calls onChange(key).
  function mountSoftware(root, onChange) {
    let current = loadSoftware();
    function render() {
      root.innerHTML = '<div class="sw-opts" role="radiogroup" aria-label="Software plan">' + SOFTWARE.map((o) => `
        <button type="button" class="sw-opt${o.key === current ? ' on' : ''}" role="radio" aria-checked="${o.key === current}" data-k="${o.key}">
          <span class="sw-tag">${o.tag}</span>
          <b>${o.name}</b>
          <span class="sw-desc">${o.desc}</span>
          <span class="sw-sub">${o.sub ? 'Subscription, quoted at your consultation' : 'No subscription'}</span>
        </button>`).join('') + '</div>';
      root.querySelectorAll('.sw-opt').forEach((b) => b.addEventListener('click', () => {
        current = b.dataset.k; saveSoftware(current);
        try { const u = new URL(location.href); u.searchParams.set('sw', current); history.replaceState(null, '', u); } catch (e) { /* ignore */ }
        render(); if (onChange) onChange(current);
      }));
    }
    render();
    if (onChange) onChange(current);
    return { get value() { return current; } };
  }

  const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- header / footer ----------
  const NAV = [
    ['how', '/how-it-works', 'How it works'],
    ['demo', '/demo', 'Live demo'],
    ['pricing', '/pricing', 'Pricing'],
    ['contact', '/contact', 'Contact'],
  ];

  function header(page) {
    return `
    <div class="wrap head-inner">
      <a class="brand" href="/" aria-label="Sensory Spaces by Safe Creatives, home">
        <img src="/assets/sc-wordmark.png" alt="Safe Creatives" class="brand-logo" width="76" height="30" />
        <span class="brand-txt"><b>Sensory Spaces</b><small>by Safe Creatives</small></span>
      </a>
      <button class="nav-toggle" aria-label="Menu" aria-expanded="false" aria-controls="siteNav">
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      </button>
      <nav class="nav" id="siteNav" aria-label="Main">
        ${NAV.map(([k, href, t]) => `<a href="${href}"${k === page ? ' aria-current="page"' : ''}>${t}</a>`).join('')}
        <a class="btn btn-sm" href="/price-your-home">Price your home</a>
      </nav>
    </div>`;
  }

  function footer() {
    const y = new Date().getFullYear();
    return `
    <div class="wrap">
      <div class="foot-grid">
        <div>
          <div class="foot-brand">
            <span class="logo-chip"><img src="/assets/sc-wordmark.png" alt="Safe Creatives" width="61" height="24" /></span>
            <span><b>Sensory Spaces</b><small>by Safe Creatives</small></span>
          </div>
          <p>One panel per room for every light, the AC, TV, fans and curtains. Touch, voice, app and motion. Designed and installed in Chennai.</p>
        </div>
        <div>
          <h4>Explore</h4>
          <ul>
            <li><a href="/how-it-works">How it works</a></li>
            <li><a href="/demo">Live demo</a></li>
            <li><a href="/pricing">Pricing</a></li>
            <li><a href="/price-your-home">Price your home</a></li>
          </ul>
        </div>
        <div>
          <h4>Talk to us</h4>
          <ul>
            <li><a href="tel:${CONTACT.tel}">${CONTACT.phone}</a></li>
            <li><a href="https://wa.me/${CONTACT.wa}" target="_blank" rel="noopener">WhatsApp</a></li>
            <li><a href="mailto:${CONTACT.email}">${CONTACT.email}</a></li>
            <li><a href="/contact">Book a consultation</a></li>
          </ul>
        </div>
      </div>
      <div class="foot-base">
        <span>© ${y} Safe Creatives, Chennai · GSTIN ${CONTACT.gstin}</span>
        <span>Prices exclude 18% GST.</span>
      </div>
    </div>`;
  }

  function initChrome() {
    const page = document.body.dataset.page || '';
    const h = document.getElementById('site-head');
    if (h) { h.className = 'site-head'; h.innerHTML = header(page); }
    const f = document.getElementById('site-foot');
    if (f) { f.className = 'site-foot'; f.innerHTML = footer(); }
    const tgl = document.querySelector('.nav-toggle');
    const nav = document.getElementById('siteNav');
    if (tgl && nav) tgl.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      tgl.setAttribute('aria-expanded', String(open));
    });
    // Fill in contact placeholders anywhere on the page.
    document.querySelectorAll('[data-contact]').forEach((el) => {
      const k = el.dataset.contact;
      if (k === 'phone') { el.textContent = CONTACT.phone; if (el.tagName === 'A') el.href = 'tel:' + CONTACT.tel; }
      if (k === 'email') { el.textContent = CONTACT.email; if (el.tagName === 'A') el.href = 'mailto:' + CONTACT.email; }
      if (k === 'wa' && el.tagName === 'A') el.href = 'https://wa.me/' + CONTACT.wa;
    });
    document.querySelectorAll('[data-price]').forEach((el) => { el.textContent = inr(PRICE[el.dataset.price]); });
  }

  function initReveal() {
    const els = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -8% 0px' });
    els.forEach((e) => io.observe(e));
  }

  window.SS = { CONTACT, PRICE, SOFTWARE, swByKey, inr, mountSoftware, esc };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { initChrome(); initReveal(); });
  else { initChrome(); initReveal(); }
})();
