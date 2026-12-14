/* Sensory Spaces — "Price your home" builder.
 * Steps: 1 rooms → 2 appliances per room (3 kinds) → 3 software plan → 4 BOQ and price → 5 call-back request.
 * The call-back posts to the sensory-callback edge function, which recomputes prices and emails the BOQ. */
(function () {
  'use strict';
  const { PRICE, inr, esc, swByKey } = window.SS;
  const FN = 'https://zcdcalwgyvlcawcflojl.supabase.co/functions/v1/sensory-callback';

  const ROOM_PRESETS = ['Living room', 'Bedroom', 'Master bedroom', 'Kids room', 'Dining', 'Home office', 'Guest room', 'Study'];
  const CATS = [
    { key: 'onoff', label: 'On/off appliances', short: 'On/off',
      guide: 'Anything a normal switch turns on and off. Each one gets its own relay. 4 are included per room; more are ' + inr(PRICE.onoff) + ' each.',
      chips: ['Ceiling lights', 'Chandelier', 'Cove light', 'Spot lights', 'Wall light', 'Profile light', 'Fan (no remote)', 'Exhaust fan'] },
    { key: 'remote', label: 'Remote-controlled products', short: 'Remote',
      guide: 'Anything you run with an IR remote today. An IR blaster works it like the remote. 2 are included per room; more are ' + inr(PRICE.remote) + ' each.',
      chips: ['AC', 'TV', 'Fan with remote', 'Set-top box', 'Projector', 'Soundbar'] },
    { key: 'wifi', label: 'Wi-Fi products', short: 'Wi-Fi',
      guide: 'Smart products that already connect to Wi-Fi. They join the panel directly, free, any number.',
      chips: ['Smart curtain', 'Wi-Fi bulb', 'LED strip', 'Smart plug'] },
  ];

  // ---------- state ----------
  let state = load() || { rooms: [], active: 0 };
  let sw = 'basic';
  let step = 1;

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem('ss_build') || 'null');
      if (s && Array.isArray(s.rooms)) return { rooms: s.rooms.slice(0, 12), active: 0 };
    } catch (e) { /* storage off */ }
    return null;
  }
  function save() { try { localStorage.setItem('ss_build', JSON.stringify({ rooms: state.rooms })); } catch (e) { /* storage off */ } }

  const count = (r, cat) => r.items.filter((i) => i.cat === cat).reduce((s, i) => s + i.qty, 0);
  function roomPrice(r) {
    const onoff = count(r, 'onoff'), remote = count(r, 'remote'), wifi = count(r, 'wifi');
    const xo = Math.max(0, onoff - PRICE.incOnOff), xr = Math.max(0, remote - PRICE.incRemote);
    return { onoff, remote, wifi, xo, xr, total: PRICE.pkg + xo * PRICE.onoff + xr * PRICE.remote };
  }
  function totals() {
    const sub = state.rooms.reduce((s, r) => s + roomPrice(r).total, 0);
    const gst = sub * PRICE.gst, total = sub + gst, advance = Math.round(total * PRICE.advance);
    return { sub, gst, total, advance, balance: Math.round(total) - advance };
  }

  const $ = (id) => document.getElementById(id);

  // ---------- step 1: rooms ----------
  function uniqueName(base) {
    const names = state.rooms.map((r) => r.name.toLowerCase());
    if (!names.includes(base.toLowerCase())) return base;
    for (let i = 2; i < 20; i++) if (!names.includes((base + ' ' + i).toLowerCase())) return base + ' ' + i;
    return base;
  }
  function addRoom(name) {
    name = String(name || '').trim().slice(0, 40);
    if (!name || state.rooms.length >= 12) return;
    state.rooms.push({ name: uniqueName(name), items: [] });
    save(); renderRooms(); renderSummary();
  }
  function renderRooms() {
    $('roomChips').innerHTML = ROOM_PRESETS.map((n) => `<button type="button" class="chip" data-n="${esc(n)}">+ ${esc(n)}</button>`).join('');
    $('roomChips').querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => addRoom(b.dataset.n)));
    const list = $('roomList');
    if (!state.rooms.length) {
      list.innerHTML = '<p class="empty">No rooms yet. Add your first room above.</p>';
    } else {
      list.innerHTML = state.rooms.map((r, i) => `
        <div class="room-row">
          <span class="rn">${i + 1}</span>
          <input class="room-name" value="${esc(r.name)}" maxlength="40" aria-label="Room ${i + 1} name" data-i="${i}" />
          <span class="muted rr-meta">${r.items.length ? r.items.reduce((s, x) => s + x.qty, 0) + ' appliances' : 'No appliances yet'}</span>
          <button type="button" class="room-del" data-i="${i}">Remove</button>
        </div>`).join('');
      list.querySelectorAll('.room-name').forEach((inp) => inp.addEventListener('input', () => {
        state.rooms[+inp.dataset.i].name = inp.value.trim().slice(0, 40) || 'Room'; save(); renderSummary();
      }));
      list.querySelectorAll('.room-del').forEach((b) => b.addEventListener('click', () => {
        state.rooms.splice(+b.dataset.i, 1); state.active = 0; save(); renderRooms(); renderSummary();
      }));
    }
    $('toAppl').disabled = !state.rooms.length;
    $('roomChips').style.display = state.rooms.length >= 12 ? 'none' : '';
  }
  $('roomForm').addEventListener('submit', (e) => { e.preventDefault(); addRoom($('roomName').value); $('roomName').value = ''; });

  // ---------- step 2: appliances ----------
  function addItem(r, cat, name) {
    name = String(name || '').trim().slice(0, 40);
    if (!name) return;
    const hit = r.items.find((i) => i.cat === cat && i.name.toLowerCase() === name.toLowerCase());
    if (hit) hit.qty = Math.min(20, hit.qty + 1);
    else if (r.items.length < 60) r.items.push({ cat, name, qty: 1 });
    save(); renderAppl(); renderSummary();
  }
  function renderAppl() {
    if (state.active >= state.rooms.length) state.active = 0;
    $('roomTabs').innerHTML = state.rooms.map((r, i) =>
      `<button type="button" role="tab" class="rtab${i === state.active ? ' on' : ''}" aria-selected="${i === state.active}" data-i="${i}">${esc(r.name)}<small>${r.items.reduce((s, x) => s + x.qty, 0)}</small></button>`).join('');
    $('roomTabs').querySelectorAll('.rtab').forEach((b) => b.addEventListener('click', () => { state.active = +b.dataset.i; renderAppl(); }));
    const r = state.rooms[state.active];
    if (!r) { $('applEditor').innerHTML = ''; return; }
    const p = roomPrice(r);
    $('applEditor').innerHTML = CATS.map((c) => {
      const items = r.items.map((it, idx) => ({ it, idx })).filter((x) => x.it.cat === c.key);
      const n = count(r, c.key);
      let status = '';
      if (c.key === 'onoff') status = n <= PRICE.incOnOff ? `${n} of ${PRICE.incOnOff} included` : `${PRICE.incOnOff} included · ${p.xo} extra × ${inr(PRICE.onoff)}`;
      if (c.key === 'remote') status = n <= PRICE.incRemote ? `${n} of ${PRICE.incRemote} included` : `${PRICE.incRemote} included · ${p.xr} extra × ${inr(PRICE.remote)}`;
      if (c.key === 'wifi') status = n ? `${n} · free` : 'Free, any number';
      return `
      <div class="cat card" data-cat="${c.key}">
        <div class="cat-head"><h3>${c.label}</h3><span class="cat-status">${status}</span></div>
        <p class="cat-guide">${c.guide}</p>
        <div class="chips sm">${c.chips.map((ch) => `<button type="button" class="chip" data-add="${esc(ch)}">+ ${esc(ch)}</button>`).join('')}</div>
        <div class="items">${items.length ? items.map(({ it, idx }) => `
          <div class="item-row">
            <span>${esc(it.name)}</span>
            <div class="counter">
              <button type="button" data-d="-1" data-idx="${idx}" aria-label="One fewer ${esc(it.name)}">−</button>
              <output>${it.qty}</output>
              <button type="button" data-d="1" data-idx="${idx}" aria-label="One more ${esc(it.name)}"${it.qty >= 20 ? ' disabled' : ''}>+</button>
            </div>
          </div>`).join('') : '<p class="empty sm">Nothing added yet.</p>'}</div>
        <form class="add-line sm" autocomplete="off"><input maxlength="40" placeholder="Something else? Type it here" aria-label="Add another ${c.short} appliance" /><button class="btn btn-sm btn-alt" type="submit">Add</button></form>
      </div>`;
    }).join('') + `<div class="room-total"><span>${esc(r.name)} total <span class="muted">(before GST)</span></span><b>${inr(p.total)}</b></div>`;

    $('applEditor').querySelectorAll('.cat').forEach((box) => {
      const cat = box.dataset.cat;
      box.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => addItem(r, cat, b.dataset.add)));
      box.querySelectorAll('.counter button').forEach((b) => b.addEventListener('click', () => {
        const it = r.items[+b.dataset.idx];
        it.qty += +b.dataset.d;
        if (it.qty <= 0) r.items.splice(+b.dataset.idx, 1);
        save(); renderAppl(); renderSummary();
      }));
      box.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); addItem(r, cat, e.target.querySelector('input').value); });
    });
    const last = state.active >= state.rooms.length - 1;
    $('nextRoomBtn').textContent = last ? 'Next: choose software' : 'Next room: ' + state.rooms[state.active + 1].name;
  }
  $('nextRoomBtn').addEventListener('click', () => {
    if (state.active < state.rooms.length - 1) { state.active++; renderAppl(); $('stepper').scrollIntoView({ behavior: 'smooth' }); }
    else go(3);
  });

  // ---------- step 3: software ----------
  window.SS.mountSoftware($('swPick'), (k) => { sw = k; renderSummary(); });

  // ---------- step 4: BOQ ----------
  function renderBoq() {
    const t = totals(), plan = swByKey(sw);
    let rows = '';
    state.rooms.forEach((r, i) => {
      const p = roomPrice(r);
      const lists = CATS.map((c) => {
        const its = r.items.filter((x) => x.cat === c.key);
        return its.length ? `<div class="boq-appl"><span>${c.short}</span> ${its.map((x) => esc(x.name) + ' × ' + x.qty).join(', ')}</div>` : '';
      }).join('') || '<div class="boq-appl muted">No appliances added. The package still covers 4 on/off and 2 remote products.</div>';
      rows += `<tr class="room-h"><td colspan="4">${i + 1}. ${esc(r.name)}</td></tr>`;
      rows += `<tr class="appl"><td colspan="4">${lists}</td></tr>`;
      rows += `<tr><td>Room package<small>Panel with speaker, mic, IR motion sensor, 4 relays, 2 IR blasters, software, installation</small><small class="qr">1 × ${inr(PRICE.pkg)}</small></td><td>1</td><td>${inr(PRICE.pkg)}</td><td>${inr(PRICE.pkg)}</td></tr>`;
      if (p.xo) rows += `<tr><td>Extra on/off appliances<small>${p.onoff} in this room, 4 included</small><small class="qr">${p.xo} × ${inr(PRICE.onoff)}</small></td><td>${p.xo}</td><td>${inr(PRICE.onoff)}</td><td>${inr(p.xo * PRICE.onoff)}</td></tr>`;
      if (p.xr) rows += `<tr><td>Extra remote-controlled products<small>${p.remote} in this room, 2 included</small><small class="qr">${p.xr} × ${inr(PRICE.remote)}</small></td><td>${p.xr}</td><td>${inr(PRICE.remote)}</td><td>${inr(p.xr * PRICE.remote)}</td></tr>`;
      if (p.wifi) rows += `<tr><td>Wi-Fi product integration<small class="qr">${p.wifi} × free</small></td><td>${p.wifi}</td><td>Free</td><td>Free</td></tr>`;
      rows += `<tr class="room-sub"><td colspan="3">${esc(r.name)} total</td><td>${inr(p.total)}</td></tr>`;
    });
    $('boq').innerHTML = `
      <h4>Bill of quantities</h4>
      <div class="tbl-scroll"><table class="boq-tbl">
        <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot>
          <tr><td colspan="3">Subtotal</td><td>${inr(t.sub)}</td></tr>
          <tr><td colspan="3">GST 18%</td><td>${inr(t.gst)}</td></tr>
          <tr class="grand"><td colspan="3">Total</td><td>${inr(t.total)}</td></tr>
          <tr><td colspan="3">80% after your consultation</td><td>${inr(t.advance)}</td></tr>
          <tr><td colspan="3">Balance at delivery</td><td>${inr(t.balance)}</td></tr>
          <tr><td colspan="3">Software: ${esc(plan.tag + ', ' + plan.name)}</td><td>${plan.sub ? 'Subscription' : 'Included'}</td></tr>
        </tfoot>
      </table></div>
      ${plan.sub ? '<p class="note">The subscription for your plan is quoted at your consultation.</p>' : ''}`;
  }

  // ---------- summary ----------
  function renderSummary() {
    const t = totals(), plan = swByKey(sw);
    $('sumLines').innerHTML = (state.rooms.length ? state.rooms.map((r) => `<li><span>${esc(r.name)}</span><span>${inr(roomPrice(r).total)}</span></li>`).join('') : '<li class="dim"><span>Add a room to start</span><span></span></li>') +
      `<li class="dim"><span>Subtotal</span><span>${inr(t.sub)}</span></li><li class="dim"><span>GST 18%</span><span>${inr(t.gst)}</span></li>`;
    $('sumTotal').textContent = inr(t.total);
    $('sumAdv').textContent = inr(t.advance);
    $('sumBal').textContent = inr(t.balance);
    $('sumSw').textContent = plan.sub ? `${plan.tag} plan: subscription, quoted at consultation` : 'Basic plan: no subscription';
    $('mbarTotal').textContent = inr(t.total);
  }
  $('mbarBtn').addEventListener('click', () => $('summary').scrollIntoView({ behavior: 'smooth' }));

  // ---------- navigation ----------
  const steps = document.querySelectorAll('.panel-step');
  function go(n, quiet) {
    if (n >= 2 && !state.rooms.length) n = 1;
    if (n === 2) renderAppl();
    if (n === 4) renderBoq();
    step = n;
    steps.forEach((s) => { s.hidden = +s.dataset.step !== n; });
    document.querySelectorAll('#stepper li').forEach((li) => {
      const s = +li.dataset.s;
      li.classList.toggle('on', s === n);
      li.classList.toggle('done', s < n);
    });
    $('mbar').hidden = n === 6;
    if (!quiet) $('stepper').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); go(+b.dataset.go); }));
  // Let people jump back to steps they've already been through.
  document.querySelectorAll('#stepper li').forEach((li) => li.addEventListener('click', () => { if (+li.dataset.s < step && step !== 6) go(+li.dataset.s); }));

  // ---------- step 5: call back ----------
  const form = $('details');
  try {
    const saved = JSON.parse(localStorage.getItem('ss_contact') || '{}');
    Object.keys(saved).forEach((k) => { if (form.elements[k] && k !== 'botcheck') form.elements[k].value = saved[k]; });
  } catch (e) { /* storage off */ }
  const val = (k) => (form.elements[k].value || '').trim();
  form.addEventListener('input', () => {
    try { localStorage.setItem('ss_contact', JSON.stringify({ name: val('name'), phone: val('phone'), email: val('email'), address: val('address'), city: val('city'), pin: val('pin') })); } catch (e) { /* storage off */ }
  });
  const RULES = {
    name: (v) => v.length >= 2,
    phone: (v) => /^(\+?91[\s-]?)?[6-9]\d{9}$/.test(v.replace(/[\s-]/g, '')),
    email: (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v),
    address: (v) => v.length >= 8,
    city: (v) => v.length >= 2,
    pin: (v) => /^[1-9]\d{5}$/.test(v),
  };
  $('agree').addEventListener('change', () => { $('sendBtn').disabled = !$('agree').checked; });
  $('sendBtn').addEventListener('click', async () => {
    let first = null;
    Object.keys(RULES).forEach((k) => {
      const ok = RULES[k](val(k));
      form.elements[k].closest('.field').classList.toggle('bad', !ok);
      if (!ok && !first) first = form.elements[k];
    });
    if (first) { first.focus(); return; }
    const btn = $('sendBtn'), err = $('sendErr');
    btn.disabled = true; btn.textContent = 'Sending…'; err.hidden = true;
    const payload = {
      botcheck: form.elements.botcheck.value,
      software: sw,
      rooms: state.rooms.map((r) => ({ name: r.name, items: r.items })),
      customer: { name: val('name'), phone: val('phone'), email: val('email'), address: val('address'), city: val('city'), pin: val('pin'), stage: val('stage'), callTime: val('callTime'), notes: val('notes') },
    };
    try {
      const res = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Something went wrong.');
      $('doneRef').textContent = data.ref;
      go(6);
    } catch (e) {
      err.innerHTML = esc(e.message) + ' You can also call <a href="tel:' + window.SS.CONTACT.tel + '">' + window.SS.CONTACT.phone + '</a>.';
      err.hidden = false;
      btn.disabled = false; btn.textContent = 'Request call back';
    }
  });

  // ---------- start ----------
  renderRooms();
  renderSummary();
  go(1, true);
})();
