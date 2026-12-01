/* Sensory Spaces — interactive demo
 *
 * Structure (mirrors the real system so the simulator can be swapped out):
 *   UI (plan + room panel + assistant)  --set-->  Controller  --state-->  UI
 * The Controller here is SimController: it fakes module latency and the
 * "confirm every action" step (IR devices are confirmed by power draw).
 * A real adapter would speak MQTT over WebSocket to the home controller
 * using the same topics:  home/{room}/{device}/set | state.
 */
(() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const IMG = 'ASSET/sensory-spaces/demo-floorplan.jpg';

  /* ---------------- floor plan geometry (image px, 1577×2000) ---------------- */
  const ZONES = {
    bath:    { label: 'Bath',     pts: [[80,70],[455,70],[455,295],[80,295]], win: false, panel: 'bedroom' },
    dress:   { label: 'Dressing', pts: [[458,70],[890,70],[890,325],[458,325]], win: false, panel: 'bedroom' },
    bed:     { label: 'Bedroom',  pts: [[75,328],[890,328],[890,1000],[75,1000]], win: 'bed_curtains', panel: 'bedroom' },
    balcony: { label: 'Balcony',  pts: [[920,40],[1505,40],[1505,255],[920,255]], win: 'outdoor', panel: 'living' },
    living:  { label: 'Living',   pts: [[920,258],[1505,258],[1505,1010],[920,1010]], win: 'liv_curtains', panel: 'living' },
    dining:  { label: 'Dining',   pts: [[75,1010],[1505,1010],[1505,1100],[1325,1100],[1325,1390],[75,1390]], win: 'din_curtains', panel: 'dining' },
    foyer:   { label: 'Entry',    pts: [[1325,1100],[1505,1100],[1505,1410],[1325,1410]], win: false, panel: 'dining' },
    kitchen: { label: 'Kitchen',  pts: [[75,1390],[835,1390],[835,1950],[75,1950]], win: 'kit_blind', panel: 'kitchen' },
  };
  const OUTLINE = '45,38 1540,38 1540,1418 865,1418 865,1965 45,1965';

  const PANELS = {
    bedroom: { name: 'Bedroom',        zones: ['bed', 'dress', 'bath'], modes: ['sleep', 'leisure', 'dressing', 'focus'], scenes: [] },
    living:  { name: 'Living room',    zones: ['living', 'balcony'],    modes: ['leisure', 'focus'], scenes: ['movie'] },
    dining:  { name: 'Dining & entry', zones: ['dining', 'foyer'],      modes: ['dinner', 'leisure'], scenes: [] },
    kitchen: { name: 'Kitchen',        zones: ['kitchen'],              modes: ['work', 'serve'], scenes: [] },
  };

  /* cls: 6A light/socket circuits, 16A power circuits, IR remote-controlled.
   * glows: [x, y, radius, weight]  — weight = how much the fixture lights its zone. */
  const DEVICES = [
    // Bedroom panel
    { id: 'bed_main',     panel: 'bedroom', zone: 'bed',   type: 'light', name: 'Ceiling lights', cls: '6A', w: 36, ct: true, at: [470, 690], glows: [[480, 660, 470, 1]] },
    { id: 'bed_lamps',    panel: 'bedroom', zone: 'bed',   type: 'light', name: 'Bedside lamps',  cls: '6A', w: 14, at: [185, 378], glows: [[185, 378, 190, .3], [518, 378, 190, .3]] },
    { id: 'dress_light',  panel: 'bedroom', zone: 'dress', type: 'light', name: 'Dressing',       cls: '6A', w: 18, at: [680, 255], glows: [[675, 200, 280, 1]] },
    { id: 'bath_light',   panel: 'bedroom', zone: 'bath',  type: 'light', name: 'Bathroom',       cls: '6A', w: 12, at: [270, 250], glows: [[270, 180, 260, 1]] },
    { id: 'bed_fan',      panel: 'bedroom', zone: 'bed',   type: 'fan',   name: 'Ceiling fan',    cls: '6A', w: 55, at: [640, 560] },
    { id: 'bed_ac',       panel: 'bedroom', zone: 'bed',   type: 'ac',    name: 'Air conditioner', cls: 'IR', w: 1100, at: [720, 360], air: 'down' },
    { id: 'bed_tv',       panel: 'bedroom', zone: 'bed',   type: 'tv',    name: 'TV',             cls: 'IR', w: 90,  at: [443, 930], tv: [360, 760, 170, 200, 'up'] },
    { id: 'bed_curtains', panel: 'bedroom', zone: 'bed',   type: 'curtains', name: 'Curtains',    cls: '6A', w: 0,   at: [128, 640],
      windows: [['v', 80, 332, 133], ['v', 80, 795, 190]] },
    { id: 'bath_geyser',  panel: 'bedroom', zone: 'bath',  type: 'geyser', name: 'Geyser',        cls: '16A', w: 2000, at: [410, 255] },
    { id: 'bed_aroma',    panel: 'bedroom', zone: 'bed',   type: 'aroma', name: 'Bedroom fragrance', cls: '6A', w: 6, at: [820, 410] },
    { id: 'bath_aroma',   panel: 'bedroom', zone: 'bath',  type: 'aroma', name: 'Bathroom fragrance', cls: '6A', w: 6, at: [420, 165] },
    { id: 'bed_desk',     panel: 'bedroom', zone: 'bed',   type: 'light', name: 'Study desk lamp', cls: '6A', w: 8, ct: true, at: [292, 912], glows: [[240, 900, 190, .3]] },
    { id: 'bed_pc',       panel: 'bedroom', zone: 'bed',   type: 'switch', name: 'PC system', cls: '6A', w: 220, at: [196, 912], label: 'PC',
      onText: 'On · ready at the study desk' },
    { id: 'bath_exhaust', panel: 'bedroom', zone: 'bath',  type: 'switch', name: 'Exhaust fan', cls: '6A', w: 30, at: [175, 262], label: 'EX',
      onText: 'Clearing steam · auto-off in 15 min' },

    // Living panel
    { id: 'liv_main',     panel: 'living', zone: 'living',  type: 'light', name: 'Ceiling lights', cls: '6A', w: 48, ct: true, at: [1090, 860], glows: [[1210, 640, 500, 1]] },
    { id: 'liv_lamp',     panel: 'living', zone: 'living',  type: 'light', name: 'Floor lamp',     cls: '6A', w: 10, at: [1015, 393], glows: [[1015, 393, 230, .35]] },
    { id: 'bal_light',    panel: 'living', zone: 'balcony', type: 'light', name: 'Balcony',        cls: '6A', w: 12, at: [1100, 210], glows: [[1210, 150, 360, 1]] },
    { id: 'liv_fan',      panel: 'living', zone: 'living',  type: 'fan',   name: 'Ceiling fan',    cls: '6A', w: 55, at: [1240, 470] },
    { id: 'liv_ac',       panel: 'living', zone: 'living',  type: 'ac',    name: 'Air conditioner', cls: 'IR', w: 1500, at: [1470, 395], air: 'left' },
    { id: 'liv_tv',       panel: 'living', zone: 'living',  type: 'tv',    name: 'TV',             cls: 'IR', w: 120, at: [1430, 760], tv: [1240, 515, 245, 220, 'left'] },
    { id: 'liv_curtains', panel: 'living', zone: 'living',  type: 'curtains', name: 'Balcony curtains', cls: '6A', w: 0, at: [1350, 300],
      windows: [['h', 922, 262, 582]] },
    { id: 'liv_aroma',    panel: 'living', zone: 'living',  type: 'aroma', name: 'Fragrance', cls: '6A', w: 6, at: [1300, 960] },
    { id: 'liv_audio',    panel: 'living', zone: 'living',  type: 'switch', name: 'Sound system', cls: 'IR', w: 60, at: [1470, 880], label: '♫',
      onText: 'Playing · lounge playlist' },
    { id: 'bal_water',    panel: 'living', zone: 'balcony', type: 'switch', name: 'Plant watering', cls: '6A', w: 15, at: [1450, 130], label: 'H₂O',
      onText: 'Watering · stops in 10 min' },

    // Dining & entry panel
    { id: 'din_pendant',  panel: 'dining', zone: 'dining', type: 'light', name: 'Pendant over table', cls: '6A', w: 24, ct: true, at: [465, 1200], glows: [[465, 1200, 330, .7]] },
    { id: 'din_main',     panel: 'dining', zone: 'dining', type: 'light', name: 'Ceiling lights', cls: '6A', w: 36, at: [1000, 1240], glows: [[1000, 1200, 420, 1], [420, 1200, 380, .6]] },
    { id: 'foyer_light',  panel: 'dining', zone: 'foyer',  type: 'light', name: 'Entry light',    cls: '6A', w: 10, at: [1415, 1180], glows: [[1415, 1260, 230, 1]] },
    { id: 'door_lock',    panel: 'dining', zone: 'foyer',  type: 'lock',  name: 'Front door',     cls: '6A', w: 0, at: [1415, 1360] },
    { id: 'din_curtains', panel: 'dining', zone: 'dining', type: 'curtains', name: 'Blinds',      cls: '6A', w: 0, at: [128, 1100],
      windows: [['v', 80, 1015, 180]] },
    { id: 'din_aroma',    panel: 'dining', zone: 'dining', type: 'aroma', name: 'Dining fragrance', cls: '6A', w: 6, at: [760, 1330] },
    { id: 'foyer_aroma',  panel: 'dining', zone: 'foyer',  type: 'aroma', name: 'Entry fragrance',  cls: '6A', w: 6, at: [1360, 1280] },
    { id: 'door_cam',     panel: 'dining', zone: 'foyer',  type: 'sensor', name: 'Doorbell camera', cls: '6A', w: 5, at: [1480, 1300], label: 'CAM',
      states: { clear: 'No one at the door', alert: 'Visitor at the door' }, test: 'Simulate a visitor' },

    // Kitchen panel
    { id: 'kit_main',     panel: 'kitchen', zone: 'kitchen', type: 'light', name: 'Overhead lights', cls: '6A', w: 30, ct: true, at: [430, 1760], glows: [[430, 1650, 420, 1]] },
    { id: 'kit_under',    panel: 'kitchen', zone: 'kitchen', type: 'light', name: 'Ambient lights',  cls: '6A', w: 16, at: [610, 1800], glows: [[450, 1880, 260, .35], [765, 1640, 220, .35]] },
    { id: 'kit_coffee',   panel: 'kitchen', zone: 'kitchen', type: 'switch', name: 'Coffee machine', cls: '16A', w: 1200, at: [765, 1845], label: '☕',
      onText: 'Brewing · ready in 3 min' },
    { id: 'kit_gas',      panel: 'kitchen', zone: 'kitchen', type: 'sensor', name: 'Gas leak sensor', cls: '6A', w: 2, at: [765, 1490], label: 'GAS',
      states: { clear: 'All clear', alert: 'Gas detected · chimney on, family alerted' }, test: 'Test alarm' },
    { id: 'kit_chimney',  panel: 'kitchen', zone: 'kitchen', type: 'switch', name: 'Chimney',       cls: '6A', w: 180, at: [640, 1640] },
    { id: 'kit_washer',   panel: 'kitchen', zone: 'kitchen', type: 'switch', name: 'Washing machine', cls: '16A', w: 520, at: [130, 1465] },
    { id: 'kit_fridge',   panel: 'kitchen', zone: 'kitchen', type: 'fixed', name: 'Refrigerator',   cls: '16A', w: 140, at: [398, 1450] },
    { id: 'kit_blind',    panel: 'kitchen', zone: 'kitchen', type: 'curtains', name: 'Window blind', cls: '6A', w: 0, at: [128, 1650],
      windows: [['v', 80, 1515, 265]] },
    { id: 'kit_aroma',    panel: 'kitchen', zone: 'kitchen', type: 'aroma', name: 'Fragrance', cls: '6A', w: 6, at: [560, 1450] },
  ];
  const DEV = Object.fromEntries(DEVICES.map(d => [d.id, d]));

  const INITIAL = {
    liv_main: { on: true, level: 70, ct: 'warm' },
    liv_lamp: { on: true, level: 80 },
    din_pendant: { on: true, level: 60, ct: 'warm' },
    kit_main: { on: true, level: 80, ct: 'neutral' },
    liv_curtains: { open: 0 },
    bed_curtains: { open: 0 },
    din_curtains: { open: 0 },
    kit_blind: { open: 0 },
    door_lock: { locked: true },
    kit_fridge: { on: true },
    liv_aroma: { on: true, scent: 'sandalwood', intensity: 2 },
  };

  function defaultState(d) {
    switch (d.type) {
      case 'light': return { on: false, level: 80, ct: d.ct ? 'warm' : undefined };
      case 'fan': return { on: false, speed: 3 };
      case 'ac': return { on: false, temp: 24 };
      case 'curtains': return { open: 100 };          // percent open, 0–100
      case 'lock': return { locked: true };
      case 'fixed': return { on: true };
      case 'aroma': return { on: false, scent: 'jasmine', intensity: 2 };
      case 'tv': return { on: false, channel: 'Home screen' };
      case 'sensor': return { status: 'clear' };
      default: return { on: false };
    }
  }

  /* ---------------- controller (simulated) ---------------- */
  class SimController {
    constructor() {
      this.state = {};
      for (const d of DEVICES) this.state[d.id] = { ...defaultState(d), ...(INITIAL[d.id] || {}) };
      this.listeners = new Set();
    }
    subscribe(fn) { this.listeners.add(fn); }
    emit(id, phase, src) { for (const fn of this.listeners) fn(id, phase, src); }
    topic(id, kind) { const d = DEV[id]; return `home/${d.panel}/${id}/${kind}`; }

    /* Sends a command. Resolves once the module confirms the new state. */
    set(id, patch, src = 'panel') {
      const d = DEV[id];
      if (d.type === 'fixed') return Promise.resolve(false);
      // curtains take a percentage; true/false mean fully open/closed
      if (typeof patch.open === 'boolean') patch = { ...patch, open: patch.open ? 100 : 0 };
      log('out', this.topic(id, 'set'), { src, cmd: patch });
      this.emit(id, 'pending', src);
      const ir = d.cls === 'IR';
      const latency = ir ? 650 + Math.random() * 350 : 140 + Math.random() * 160;
      return new Promise(res => setTimeout(() => {
        Object.assign(this.state[id], patch);
        const s = this.state[id];
        const conf = ir ? { confirmedBy: 'power-draw', watts: isOn(d, s) ? Math.round(d.w * (0.85 + Math.random() * .2)) : 1 }
                        : { confirmedBy: 'relay-feedback' };
        log('in', this.topic(id, 'state'), { ...s, ...conf });
        this.emit(id, 'confirmed');
        res(true);
      }, latency));
    }
    alert(payload) { log('out', 'home/system/alert', payload, true); }
  }

  const ctl = new SimController();

  function isOn(d, s) {
    if (d.type === 'curtains') return s.open > 0;
    if (d.type === 'lock') return !s.locked;
    if (d.type === 'sensor') return s.status !== 'clear';
    return !!s.on;
  }
  // Fragrance cartridges a dispenser can switch between.
  const SCENTS = {
    jasmine:    { label: 'Jasmine',    color: '#fff1b8', note: 'fresh malli, for welcomes' },
    sandalwood: { label: 'Sandalwood', color: '#e2bf93', note: 'warm and calm, for leisure' },
    lavender:   { label: 'Lavender',   color: '#c7b3ee', note: 'soft, for sleep' },
    citrus:     { label: 'Citrus',     color: '#ffd166', note: 'bright, for focus' },
  };

  function watts(d, s) {
    if (d.type === 'sensor') return d.w;
    if (!s.on || !d.w) return 0;
    if (d.type === 'light') return d.w * (s.level / 100);
    if (d.type === 'fan') return d.w * (0.3 + s.speed * 0.14);
    if (d.type === 'ac') return d.w * (0.6 + (28 - s.temp) * 0.06);
    return d.w;
  }

  /* ---------------- app state ---------------- */
  let tod = 'night';
  let activePanel = 'living';
  const pending = new Set();
  const confirmedAt = {};

  /* ---------------- build SVG ---------------- */
  const svg = document.getElementById('plan');
  const el = (tag, attrs = {}, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  };
  const ptsStr = pts => pts.map(p => p.join(',')).join(' ');

  const defs = el('defs', {}, svg);
  const blur = el('filter', { id: 'soft', x: '-10%', y: '-10%', width: '120%', height: '120%' }, defs);
  el('feGaussianBlur', { stdDeviation: 16 }, blur);
  const outlineClip = el('clipPath', { id: 'clipOutline' }, defs);
  el('polygon', { points: OUTLINE }, outlineClip);
  for (const [z, Z] of Object.entries(ZONES)) {
    const cp = el('clipPath', { id: 'clip-' + z }, defs);
    el('polygon', { points: ptsStr(Z.pts) }, cp);
  }
  const GLOW_COL = { warm: '#ffb257', neutral: '#ffe2a8', cool: '#e3f1ff' };
  for (const [k, c] of Object.entries(GLOW_COL)) {
    const g = el('radialGradient', { id: 'g-' + k }, defs);
    el('stop', { offset: '0', 'stop-color': c, 'stop-opacity': '1' }, g);
    el('stop', { offset: '.45', 'stop-color': c, 'stop-opacity': '.55' }, g);
    el('stop', { offset: '1', 'stop-color': c, 'stop-opacity': '0' }, g);
  }
  const tvg = el('radialGradient', { id: 'g-tv' }, defs);
  el('stop', { offset: '0', 'stop-color': '#bcd8ff', 'stop-opacity': '.75' }, tvg);
  el('stop', { offset: '1', 'stop-color': '#7aa6ff', 'stop-opacity': '0' }, tvg);
  const fab = el('pattern', { id: 'fabric', width: 12, height: 12, patternUnits: 'userSpaceOnUse' }, defs);
  el('rect', { width: 12, height: 12, fill: '#D0B28E' }, fab);
  el('rect', { width: 5, height: 12, fill: '#c2a17a' }, fab);

  el('image', { href: IMG, x: 0, y: 0, width: 1577, height: 2000 }, svg);

  // darkness (per zone, softened, clipped to the flat)
  const darkG = el('g', { 'clip-path': 'url(#clipOutline)' }, svg);
  const darkInner = el('g', { filter: 'url(#soft)', class: 'dark-layer' }, darkG);
  const darkEls = {};
  for (const [z, Z] of Object.entries(ZONES)) {
    darkEls[z] = el('polygon', { points: ptsStr(Z.pts), fill: '#06161c', 'fill-opacity': 0, class: 'zone-dark' }, darkInner);
  }
  // seal the seams between zones so blur doesn't leave bright cracks
  const seam = el('polygon', { points: OUTLINE, fill: '#06161c', 'fill-opacity': 0, class: 'zone-dark' }, darkG);
  darkG.insertBefore(seam, darkInner);

  // light glows
  const glowG = el('g', {}, svg);
  const glowEls = {};
  for (const d of DEVICES.filter(d => d.glows)) {
    glowEls[d.id] = d.glows.map(([x, y, r]) =>
      el('circle', { cx: x, cy: y, r, fill: 'url(#g-warm)', class: 'glow', opacity: 0, 'clip-path': `url(#clip-${d.zone})` }, glowG));
  }

  // TV glows + AC airflow + curtains
  const fxG = el('g', {}, svg);
  const tvEls = {}, airEls = {}, curtainEls = {};
  for (const d of DEVICES) {
    if (d.tv) {
      const [x, y, w, h] = d.tv;
      tvEls[d.id] = el('ellipse', { cx: x + w / 2, cy: y + h / 2, rx: w / 1.3, ry: h / 1.5, fill: 'url(#g-tv)', class: 'tvglow',
        'clip-path': `url(#clip-${d.zone})` }, fxG);
    }
    if (d.air) {
      const g = el('g', { class: 'air' }, fxG);
      const [x, y] = d.at;
      for (let i = -1; i <= 1; i++) {
        const p = d.air === 'down'
          ? `M${x + i * 60},${y + 30} q20,60 0,120 q-20,60 0,120`
          : `M${x - 40},${y + i * 55} q-60,20 -120,0 q-60,-20 -120,0`;
        el('path', { d: p, style: `animation-delay:${i * .25}s` }, g);
      }
      airEls[d.id] = g;
    }
    if (d.windows) {
      curtainEls[d.id] = [];
      for (const [dir, x, y, len] of d.windows) {
        const half = len / 2;
        if (dir === 'v') {
          const a = el('rect', { x, y, width: 18, height: half, class: 'curtain', style: 'transform-origin: top' }, fxG);
          const b = el('rect', { x, y: y + half, width: 18, height: half, class: 'curtain', style: 'transform-origin: bottom' }, fxG);
          curtainEls[d.id].push([a, 'Y'], [b, 'Y']);
        } else {
          const a = el('rect', { x, y, width: half, height: 18, class: 'curtain', style: 'transform-origin: left' }, fxG);
          const b = el('rect', { x: x + half, y, width: half, height: 18, class: 'curtain', style: 'transform-origin: right' }, fxG);
          curtainEls[d.id].push([a, 'X'], [b, 'X']);
        }
      }
    }
  }

  const sosFlash = el('polygon', { points: OUTLINE, class: 'sos-flash' }, svg);

  // zone hit areas + selection outlines + labels
  const hitG = el('g', {}, svg);
  const selEls = {}, labelEls = {};
  for (const [z, Z] of Object.entries(ZONES)) {
    const hit = el('polygon', { points: ptsStr(Z.pts), class: 'zone-hit' }, hitG);
    hit.addEventListener('click', () => selectPanel(Z.panel));
    selEls[z] = el('polygon', { points: ptsStr(Z.pts), class: 'zone-sel' }, hitG);
    const xs = Z.pts.map(p => p[0]), ys = Z.pts.map(p => p[1]);
    const lx = (Math.min(...xs) + Math.max(...xs)) / 2, ly = Math.min(...ys) + 44;
    labelEls[z] = el('text', { x: z === 'dining' ? 700 : lx, y: z === 'dining' ? 1054 : ly, 'text-anchor': 'middle', class: 'zone-label' }, hitG);
    labelEls[z].textContent = Z.label;
  }

  // device markers
  const fixG = el('g', {}, svg);
  const fixEls = {}, fanBlades = {}, pulseEls = {};
  const ABBR = { light: 'L', fan: '', ac: 'AC', tv: 'TV', curtains: '⇆', geyser: 'GY', lock: '', switch: '', fixed: '', aroma: '✿' };
  const mistEls = {};
  for (const d of DEVICES) {
    const [x, y] = d.at;
    const g = el('g', { class: 'fix' + (d.type === 'ac' ? ' cool' : '') + (d.type === 'geyser' ? ' hot' : '') + (d.type === 'fixed' ? ' fixed' : '') + (d.type === 'aroma' ? ' aroma' : ''),
      transform: `translate(${x},${y})`, tabindex: 0, role: 'button' }, fixG);
    const title = el('title', {}, g); title.textContent = d.name;
    if (d.type === 'geyser') pulseEls[d.id] = el('circle', { r: 26, class: 'pulse', style: 'display:none' }, g);
    if (d.type === 'aroma') {
      // soft scented mist that drifts up from the dispenser while it runs
      const m = el('g', { class: 'mist' }, g);
      for (let i = 0; i < 4; i++) el('circle', { r: 16 + i * 3, cx: (i % 2 ? 9 : -9), cy: -10, style: `animation-delay:${i * .7}s` }, m);
      mistEls[d.id] = m;
    }
    if (d.type === 'fan') {
      el('circle', { r: 46, class: 'ring' }, g);
      const b = el('g', { class: 'fan-blades' }, g);
      for (let i = 0; i < 3; i++) el('path', { d: 'M0,-4 C10,-14 12,-36 0,-40 C-12,-36 -10,-14 0,-4Z', transform: `rotate(${i * 120})` }, b);
      el('circle', { r: 6, fill: '#0C4444' }, g);
      fanBlades[d.id] = b;
    } else {
      el('circle', { r: d.type === 'light' ? 24 : 27, class: 'ring' }, g);
      const t = el('text', { class: 'txt' }, g);
      t.textContent = d.label || (d.type === 'lock' ? '🔒' : d.type === 'switch' ? (d.id === 'kit_washer' ? 'WM' : 'CH') : d.type === 'fixed' ? 'FR' : ABBR[d.type]);
      if (d.type === 'light') t.textContent = '✺';
    }
    g.addEventListener('click', e => { e.stopPropagation(); selectPanel(d.panel, false); quickToggle(d.id, 'plan'); });
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); quickToggle(d.id, 'plan'); } });
    fixEls[d.id] = g;
  }

  /* ---------------- rendering ---------------- */
  const AMBIENT = { day: .0, evening: .5, night: .8 };

  function zoneDarkness(z) {
    const Z = ZONES[z];
    let amb;
    if (tod === 'day') {
      if (Z.win === 'outdoor') amb = 0;
      else if (!Z.win) amb = .38;
      else amb = .42 - .39 * (ctl.state[Z.win].open / 100);
    } else amb = AMBIENT[tod] - (Z.win === 'outdoor' ? .06 : 0);
    let b = 0;
    for (const d of DEVICES) {
      if (!d.glows || d.zone !== z) continue;
      const s = ctl.state[d.id];
      if (!s.on) continue;
      const wsum = Math.max(...d.glows.map(g => g[3]));
      b += wsum * s.level / 100;
    }
    // TV light a room a little
    for (const d of DEVICES) if (d.tv && d.zone === z && ctl.state[d.id].on) b += .12;
    return amb * (1 - .9 * Math.min(1, b));
  }

  function renderPlan() {
    let maxDark = 0;
    for (const z of Object.keys(ZONES)) {
      const v = zoneDarkness(z);
      maxDark = Math.max(maxDark, v);
      darkEls[z].setAttribute('fill-opacity', v.toFixed(3));
    }
    seam.setAttribute('fill-opacity', (tod === 'day' ? 0 : AMBIENT[tod] * .55).toFixed(3));

    for (const d of DEVICES) {
      const s = ctl.state[d.id];
      const g = fixEls[d.id];
      g.classList.toggle('on', isOn(d, s) && d.type !== 'fixed' && d.type !== 'sensor');
      if (d.type === 'sensor') g.classList.toggle('sensor-alert', s.status !== 'clear');
      g.classList.toggle('pending', pending.has(d.id));
      if (glowEls[d.id]) {
        const night = tod === 'day' ? .45 : 1;
        glowEls[d.id].forEach((c, i) => {
          c.setAttribute('fill', `url(#g-${s.ct || 'warm'})`);
          c.style.opacity = s.on ? (Math.min(1, d.glows[i][3] + .25) * (s.level / 100) * .8 * night).toFixed(3) : 0;
        });
      }
      if (fanBlades[d.id]) {
        fanBlades[d.id].classList.toggle('on', s.on);
        fanBlades[d.id].style.setProperty('--fan-dur', (1.6 - s.speed * .26).toFixed(2) + 's');
      }
      if (airEls[d.id]) airEls[d.id].classList.toggle('on', s.on);
      if (tvEls[d.id]) tvEls[d.id].classList.toggle('on', s.on);
      if (pulseEls[d.id]) pulseEls[d.id].style.display = s.on ? '' : 'none';
      if (mistEls[d.id]) {
        mistEls[d.id].classList.toggle('on', s.on);
        mistEls[d.id].style.setProperty('--mist', SCENTS[s.scent].color);
        mistEls[d.id].style.setProperty('--mist-o', (.25 + s.intensity * .15).toFixed(2));
        g.style.setProperty('--scent', SCENTS[s.scent].color);
      }
      if (curtainEls[d.id]) for (const [r, ax] of curtainEls[d.id]) r.style.transform = `scale${ax}(${(1 - .84 * s.open / 100).toFixed(3)})`;
      if (d.type === 'lock') g.querySelector('.txt').textContent = s.locked ? '🔒' : '🔓';
    }
    for (const z of Object.keys(ZONES)) {
      const mine = ZONES[z].panel === activePanel;
      selEls[z].classList.toggle('on', mine);
      labelEls[z].classList.toggle('show', mine || tod !== 'day');
    }

    let w = 40; // controller, panels, network
    for (const d of DEVICES) w += watts(d, ctl.state[d.id]);
    document.getElementById('liveLoad').textContent = (w / 1000).toFixed(2) + ' kW';
  }

  /* ---------------- panel UI ---------------- */
  const tabsEl = document.getElementById('roomTabs');
  for (const [k, P] of Object.entries(PANELS)) {
    const b = document.createElement('button');
    b.textContent = P.name; b.role = 'tab'; b.dataset.panel = k;
    b.addEventListener('click', () => selectPanel(k));
    tabsEl.appendChild(b);
  }

  function selectPanel(k, scroll = true) {
    if (activePanel === k && tilesBuilt) return;
    activePanel = k;
    for (const b of tabsEl.children) b.setAttribute('aria-selected', b.dataset.panel === k);
    document.getElementById('scrRoom').textContent = PANELS[k].name;
    buildTiles();
    renderPlan();
    if (scroll && window.innerWidth < 1080) document.querySelector('.panel-col').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const SCENE_LABEL = { relax: 'Relax', read: 'Read', sleep: 'Sleep', movie: 'Movie', entertain: 'Entertain', bright: 'All bright',
    dinner: 'Dinner', cook: 'Cooking', cleanup: 'Clean-up' };

  let tilesBuilt = false;
  function buildTiles() {
    tilesBuilt = true;
    const md = document.getElementById('scrModes');
    md.innerHTML = '';
    md.style.setProperty('--n', PANELS[activePanel].modes.length);
    for (const k of PANELS[activePanel].modes) {
      const M = MODES[k];
      const b = document.createElement('button');
      b.className = 'mode'; b.dataset.mode = k; b.setAttribute('aria-pressed', 'false');
      b.innerHTML = `<span class="m-name">${M.label}</span><span class="m-sub">${modeSub(activePanel, k)}</span>`;
      b.addEventListener('click', () => runRoomMode(activePanel, k, 'panel'));
      md.appendChild(b);
    }
    const sc = document.getElementById('scrScenes');
    sc.innerHTML = '';
    sc.hidden = !PANELS[activePanel].scenes.length;
    for (const s of PANELS[activePanel].scenes) {
      const b = document.createElement('button');
      b.textContent = SCENE_LABEL[s];
      b.addEventListener('click', () => { flash(b); runRoomScene(activePanel, s, 'panel'); });
      sc.appendChild(b);
    }
    const t = document.getElementById('tiles');
    t.innerHTML = '';
    for (const d of DEVICES.filter(d => d.panel === activePanel)) t.appendChild(tile(d));
    renderModes();
    renderTiles();
  }

  function tile(d) {
    const n = document.createElement('div');
    n.className = 'tile'; n.dataset.id = d.id;
    if (['ac', 'fan', 'aroma', 'tv', 'curtains'].includes(d.type) || (d.type === 'light' && d.ct)) n.classList.add('wide');
    n.innerHTML = `<div class="t-top"><span class="t-name">${d.name}</span><span class="t-cls">${d.cls === 'IR' ? 'REMOTE' : d.cls}</span></div>
      <div class="t-state"></div><div class="t-ctl"></div>`;
    const c = n.querySelector('.t-ctl');
    const pw = () => { const b = document.createElement('button'); b.className = 'pw'; b.setAttribute('aria-label', 'Power');
      b.addEventListener('click', () => quickToggle(d.id, 'panel')); c.appendChild(b); };
    switch (d.type) {
      case 'light': {
        pw();
        const r = document.createElement('input');
        r.type = 'range'; r.min = 5; r.max = 100; r.step = 5; r.className = 'rng'; r.setAttribute('aria-label', 'Brightness');
        r.addEventListener('change', () => ctl.set(d.id, { on: true, level: +r.value }));
        c.appendChild(r);
        if (d.ct) for (const k of ['warm', 'neutral', 'cool']) {
          const b = document.createElement('button'); b.className = 'chip'; b.dataset.ct = k; b.textContent = k[0].toUpperCase() + k.slice(1);
          b.addEventListener('click', () => ctl.set(d.id, { on: true, ct: k }));
          c.appendChild(b);
        }
        break;
      }
      case 'fan':
        pw();
        for (let i = 1; i <= 5; i++) {
          const b = document.createElement('button'); b.className = 'chip'; b.dataset.speed = i; b.textContent = i;
          b.addEventListener('click', () => ctl.set(d.id, { on: true, speed: i }));
          c.appendChild(b);
        }
        break;
      case 'ac': {
        pw();
        const m = document.createElement('button'); m.className = 'step'; m.textContent = '−';
        const v = document.createElement('span'); v.className = 'tval';
        const p = document.createElement('button'); p.className = 'step'; p.textContent = '+';
        m.addEventListener('click', () => ctl.set(d.id, { on: true, temp: Math.max(16, ctl.state[d.id].temp - 1) }));
        p.addEventListener('click', () => ctl.set(d.id, { on: true, temp: Math.min(30, ctl.state[d.id].temp + 1) }));
        c.append(m, v, p);
        break;
      }
      case 'curtains':
        for (const [k, lbl] of [[100, 'Open'], [50, 'Half'], [20, '80%'], [0, 'Close']]) {
          const b = document.createElement('button'); b.className = 'chip'; b.dataset.open = k; b.textContent = lbl;
          b.title = k === 20 ? '80% closed' : lbl;
          b.addEventListener('click', () => ctl.set(d.id, { open: k }));
          c.appendChild(b);
        }
        break;
      case 'tv':
        pw();
        for (const ch of ['News', 'Movies', 'Music', 'Sports']) {
          const b = document.createElement('button'); b.className = 'chip'; b.dataset.channel = ch; b.textContent = ch;
          b.addEventListener('click', () => ctl.set(d.id, { on: true, channel: ch }));
          c.appendChild(b);
        }
        break;
      case 'sensor': {
        const b = document.createElement('button'); b.className = 'chip'; b.textContent = d.test;
        b.addEventListener('click', () => sensorEvent(d.id));
        c.appendChild(b);
        break;
      }
      case 'lock':
        for (const [k, lbl] of [[true, 'Lock'], [false, 'Unlock']]) {
          const b = document.createElement('button'); b.className = 'chip'; b.dataset.locked = k; b.textContent = lbl;
          b.addEventListener('click', () => ctl.set(d.id, { locked: k }));
          c.appendChild(b);
        }
        break;
      case 'aroma':
        pw();
        for (const [k, sc] of Object.entries(SCENTS)) {
          const b = document.createElement('button'); b.className = 'chip'; b.dataset.scent = k; b.textContent = sc.label;
          b.title = sc.note;
          b.addEventListener('click', () => ctl.set(d.id, { on: true, scent: k }));
          c.appendChild(b);
        }
        // strength on its own row
        const br = document.createElement('span'); br.className = 'ctl-break'; c.appendChild(br);
        const lab = document.createElement('span'); lab.className = 'ctl-label'; lab.textContent = 'Strength'; c.appendChild(lab);
        for (const [i, lbl] of [[1, 'Low'], [2, 'Med'], [3, 'High']]) {
          const b = document.createElement('button'); b.className = 'chip'; b.dataset.intensity = i; b.textContent = lbl;
          b.addEventListener('click', () => ctl.set(d.id, { on: true, intensity: i }));
          c.appendChild(b);
        }
        break;
      case 'fixed':
        break;
      default:
        pw();
    }
    return n;
  }

  function stateText(d, s) {
    if (pending.has(d.id)) return d.cls === 'IR' ? 'Sending · checking power draw…' : 'Sending…';
    const fresh = confirmedAt[d.id] && Date.now() - confirmedAt[d.id] < 1800;
    const tick = fresh ? ' ✓' : '';
    switch (d.type) {
      case 'light': return (s.on ? `On · ${s.level}%${s.ct ? ' · ' + s.ct : ''}` : 'Off') + tick;
      case 'fan': return (s.on ? `Speed ${s.speed}` : 'Off') + tick;
      case 'ac': return (s.on ? `Cooling to ${s.temp}°` : 'Off') + (fresh ? ' · confirmed by power draw ✓' : '');
      case 'tv': return (s.on ? `On · ${s.channel}` : 'Off') + (fresh ? ' · confirmed ✓' : '');
      case 'curtains': return (s.open >= 100 ? 'Open' : s.open <= 0 ? 'Closed' : `${100 - s.open}% closed`) + tick;
      case 'sensor': return (s.status === 'clear' ? '● ' : '▲ ') + d.states[s.status];
      case 'lock': return (s.locked ? 'Locked' : 'Unlocked') + tick;
      case 'geyser': return (s.on ? 'Heating · auto-off in 30 min' : 'Off') + tick;
      case 'aroma': return (s.on ? `${SCENTS[s.scent].label} · ${['', 'low', 'medium', 'high'][s.intensity]}` : 'Off') + tick;
      case 'fixed': return `Always on · ${Math.round(d.w * (0.9 + Math.random() * .2))} W · never switched`;
      default: return (s.on ? (d.onText || `On · ${d.w} W`) : 'Off') + tick;
    }
  }

  function renderTiles() {
    for (const n of document.querySelectorAll('#tiles .tile')) {
      const d = DEV[n.dataset.id], s = ctl.state[d.id];
      n.classList.toggle('on', isOn(d, s) && d.type !== 'lock');
      n.classList.toggle('pending', pending.has(d.id));
      const st = n.querySelector('.t-state');
      st.textContent = stateText(d, s);
      st.classList.toggle('ok', !!(confirmedAt[d.id] && Date.now() - confirmedAt[d.id] < 1800));
      const pw = n.querySelector('.pw'); if (pw) pw.classList.toggle('on', !!s.on);
      const r = n.querySelector('.rng'); if (r && document.activeElement !== r) r.value = s.level;
      n.querySelectorAll('[data-ct]').forEach(b => b.classList.toggle('on', s.on && s.ct === b.dataset.ct));
      n.querySelectorAll('[data-speed]').forEach(b => b.classList.toggle('on', s.on && s.speed === +b.dataset.speed));
      n.querySelectorAll('[data-open]').forEach(b => b.classList.toggle('on', s.open === +b.dataset.open));
      n.querySelectorAll('[data-channel]').forEach(b => b.classList.toggle('on', s.on && s.channel === b.dataset.channel));
      n.classList.toggle('alert', d.type === 'sensor' && s.status !== 'clear');
      n.querySelectorAll('[data-locked]').forEach(b => b.classList.toggle('on', String(s.locked) === b.dataset.locked));
      n.querySelectorAll('[data-scent]').forEach(b => b.classList.toggle('on', s.on && s.scent === b.dataset.scent));
      n.querySelectorAll('[data-intensity]').forEach(b => b.classList.toggle('on', s.on && s.intensity === +b.dataset.intensity));
      const v = n.querySelector('.tval'); if (v) v.textContent = s.temp + '°';
    }
    // inside temperature for the active room
    const ac = DEVICES.find(d => d.type === 'ac' && d.panel === activePanel);
    const temp = ac && ctl.state[ac.id].on ? ctl.state[ac.id].temp + 1 : 30;
    document.getElementById('scrTemp').textContent = temp + '°';
  }

  /* Sensors: a visitor at the door, or a gas leak in the kitchen. */
  function sensorEvent(id) {
    const d = DEV[id];
    if (ctl.state[id].status !== 'clear') return;
    set(id, { status: 'alert' }, 'sensor');
    if (id === 'door_cam') {
      ctl.alert({ type: 'doorbell', room: 'entry', snapshot: true });
      set('foyer_light', { on: true, level: 100 }, 'sensor');
      say('Someone is at the door. Their picture is on every panel and your phone; say “unlock the door” to let them in.');
      setTimeout(() => set(id, { status: 'clear' }, 'timer'), 12000);
    } else if (id === 'kit_gas') {
      ctl.alert({ type: 'gas', room: 'kitchen', notify: ['family', 'security-desk'] });
      set('kit_chimney', { on: true }, 'sensor');
      set('kit_blind', { open: 100 }, 'sensor');
      say('Gas detected in the kitchen. The chimney is on, the window blind is open and your family and the security desk have been alerted. Please turn off the gas at the cylinder.');
      setTimeout(() => set(id, { status: 'clear' }, 'timer'), 9000);
    }
    selectPanel(d.panel, false);
  }

  // Devices that switch themselves off after a while (demo timings are short).
  const AUTO_OFF = { bal_water: 15000, bath_exhaust: 20000 };
  const autoOffTimers = {};

  ctl.subscribe((id, phase, src) => {
    if (phase === 'confirmed' && AUTO_OFF[id] && ctl.state[id].on) {
      clearTimeout(autoOffTimers[id]);
      autoOffTimers[id] = setTimeout(() => ctl.state[id].on && set(id, { on: false }, 'timer'), AUTO_OFF[id]);
    }
    // Any change that isn't part of a mode means the room has left that mode.
    if (phase === 'pending' && src !== 'mode' && src !== 'timer') {
      const p = DEV[id].panel;
      if (activeMode[p]) { activeMode[p] = null; renderModes(); }
    }
    if (phase === 'pending') pending.add(id);
    else { pending.delete(id); confirmedAt[id] = Date.now(); setTimeout(renderAll, 1900); }
    renderAll();
  });
  function renderAll() { renderPlan(); renderTiles(); }

  function quickToggle(id, src) {
    const d = DEV[id], s = ctl.state[id];
    if (d.type === 'fixed') { say('The fridge is on a never-switch circuit — nothing in the system can turn it off by mistake.'); return; }
    if (d.type === 'curtains') return ctl.set(id, { open: s.open > 0 ? 0 : 100 }, src);
    if (d.type === 'sensor') { say(`${d.name}: ${d.states[s.status].toLowerCase()}.`); return; }
    if (d.type === 'lock') return ctl.set(id, { locked: !s.locked }, src);
    return ctl.set(id, { on: !s.on }, src);
  }

  /* ---------------- scenes ---------------- */
  const set = (id, patch, src) => ctl.set(id, patch, src);
  const all = (pred, patch, src) => DEVICES.filter(pred).forEach(d => set(d.id, patch, src));
  const inPanel = p => d => d.panel === p;

  /* ---------------- room modes ----------------
   * Each room panel has its own set of modes (PANELS[p].modes); what a mode
   * does is tuned to the room: lights, AC temperature, fan, curtains,
   * TV, PC, fragrance. */
  const MODES = {
    leisure:  { label: 'Leisure',  sub: 'Warm and easy' },
    sleep:    { label: 'Sleep',    sub: 'Dark and quiet' },
    dressing: { label: 'Dressing', sub: 'Getting ready' },
    focus:    { label: 'Focus',    sub: 'White light, PC on' },
    work:     { label: 'Work',     sub: 'Overhead + ambient' },
    serve:    { label: 'Serve',    sub: 'Ambient only' },
    dinner:   { label: 'Dinner',   sub: 'Warm over the table' },
  };
  // the living room's Focus has no PC
  const modeSub = (p, m) => (p === 'living' && m === 'focus') ? 'White light, TV off' : MODES[m].sub;
  const activeMode = {};
  const modeNotes = {};
  const daylight = () => tod === 'day';

  // [summary shown on the panel, list of [device, patch]]
  function modePlan(p, m) {
    const off = { on: false };
    const plans = {
      bedroom: {
        sleep: ['Lights fade out, AC 26°, fan low, curtains drawn, lavender', [
          ['bed_main', off], ['dress_light', off], ['bath_light', off], ['bed_desk', off], ['bed_lamps', { on: true, level: 10, }],
          ['bed_tv', off], ['bed_pc', off], ['bed_ac', { on: true, temp: 26 }], ['bed_fan', { on: true, speed: 2 }],
          ['bed_curtains', { open: 0 }], ['bed_aroma', { on: true, scent: 'lavender', intensity: 1 }],
          ['bath_aroma', off], ['bath_geyser', off], ['bath_exhaust', off]]],
        leisure: ['Warm lights, TV on, AC 25°, PC off, sandalwood', [
          ['bed_main', { on: true, level: 40, ct: 'warm' }], ['bed_lamps', { on: true, level: 60 }], ['bed_desk', off],
          ['bed_pc', off], ['bed_tv', { on: true }], ['bed_ac', { on: true, temp: 25 }], ['bed_fan', off],
          ['bed_curtains', { open: daylight() ? 50 : 0 }], ['bed_aroma', { on: true, scent: 'sandalwood', intensity: 2 }]]],
        dressing: ['Dressing and bath lights full, geyser and exhaust on, jasmine', [
          ['dress_light', { on: true, level: 100 }], ['bed_main', { on: true, level: 80, ct: 'neutral' }],
          ['bath_light', { on: true, level: 100 }], ['bath_geyser', { on: true }], ['bath_exhaust', { on: true }],
          ['bed_tv', off], ['bed_curtains', { open: 100 }],
          ['bed_aroma', { on: true, scent: 'jasmine', intensity: 2 }], ['bath_aroma', { on: true, scent: 'jasmine', intensity: 1 }]]],
        focus: ['White light everywhere, PC on, AC 25°, TV off, citrus', [
          ['bed_main', { on: true, level: 100, ct: 'cool' }], ['bed_desk', { on: true, level: 100, ct: 'cool' }],
          ['bed_lamps', off], ['bed_pc', { on: true }], ['bed_tv', off], ['bed_ac', { on: true, temp: 25 }],
          ['bed_fan', off], ['bed_curtains', { open: 100 }], ['bed_aroma', { on: true, scent: 'citrus', intensity: 2 }]]],
      },
      living: {
        leisure: ['Warm lights, TV on, AC cooling to 24°, curtains 80% closed, sandalwood', [
          ['liv_main', { on: true, level: 50, ct: 'warm' }], ['liv_lamp', { on: true, level: 70 }],
          ['liv_tv', { on: true }], ['liv_ac', { on: true, temp: 24 }], ['liv_fan', off], ['liv_curtains', { open: 20 }],
          ['liv_aroma', { on: true, scent: 'sandalwood', intensity: 2 }]]],
        focus: ['TV and music off, white lights, curtains open, citrus', [
          ['liv_tv', off], ['liv_audio', off], ['liv_main', { on: true, level: 100, ct: 'cool' }], ['liv_lamp', { on: true, level: 100 }],
          ['liv_curtains', { open: 100 }], ['liv_ac', { on: true, temp: 25 }],
          ['liv_aroma', { on: true, scent: 'citrus', intensity: 2 }]]],
      },
      dining: {
        dinner: ['Warm pendant over the table, soft entry light, jasmine', [
          ['din_pendant', { on: true, level: 70, ct: 'warm' }], ['din_main', { on: true, level: 30 }], ['foyer_light', { on: true, level: 30 }],
          ['din_aroma', { on: true, scent: 'jasmine', intensity: 1 }]]],
        leisure: ['Soft warm lights, blinds by daylight, sandalwood', [
          ['din_pendant', { on: true, level: 45, ct: 'warm' }], ['din_main', { on: true, level: 40 }],
          ['din_curtains', { open: daylight() ? 100 : 0 }], ['din_aroma', { on: true, scent: 'sandalwood', intensity: 2 }]]],
      },
      kitchen: {
        work: ['White overhead lights and ambient lights, chimney on', [
          ['kit_main', { on: true, level: 100, ct: 'cool' }], ['kit_under', { on: true, level: 100 }], ['kit_chimney', { on: true }]]],
        serve: ['Ambient lights only, chimney off', [
          ['kit_main', off], ['kit_under', { on: true, level: 70 }], ['kit_chimney', off]]],
      },
    };
    return plans[p][m];
  }

  function applySteps(steps, src) {
    for (const [id, patch] of steps) {
      const d = DEV[id];
      const s = ctl.state[id];
      // skip devices already where the mode wants them
      if (Object.entries(patch).every(([k, v]) => s[k] === v || (k !== 'on' && patch.on === false))) continue;
      set(id, d.ct || !('ct' in patch) ? patch : (({ ct, ...rest }) => rest)(patch), src);
    }
  }

  function runRoomMode(p, m, src = 'panel') {
    if (!PANELS[p].modes.includes(m)) return false;
    const [note, steps] = modePlan(p, m);
    log('out', `home/${p}/mode/set`, { src, mode: m });
    applySteps(steps, 'mode');
    activeMode[p] = m;
    modeNotes[p] = note;
    if (m === 'sleep' && p === 'bedroom') setTimeout(() => {
      if (activeMode.bedroom === 'sleep') set('bed_lamps', { on: false }, 'timer');
    }, 8000);
    renderModes();
    return true;
  }

  function renderModes() {
    const m = activeMode[activePanel];
    document.querySelectorAll('#scrModes .mode').forEach(b => {
      const on = b.dataset.mode === m;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const n = document.getElementById('modeNote');
    n.textContent = m ? `${MODES[m].label} mode · ${modeNotes[activePanel]}` : 'Pick a mode, or set things one by one below.';
    n.classList.toggle('active', !!m);
  }

  const modeList = p => PANELS[p].modes.map(m => MODES[m].label).join(', ').replace(/, ([^,]*)$/, ' and $1');

  function runRoomScene(p, s, src = 'panel') {
    if (MODES[s]) return runRoomMode(p, s, src);
    log('out', `home/${p}/scene/set`, { src, scene: s });
    const L = (id, on, level, ct) => set(id, on ? { on, level, ...(ct && DEV[id].ct ? { ct } : {}) } : { on: false }, src);
    switch (s) {
      case 'movie':
        L('liv_main', true, 10, 'warm'); L('liv_lamp', true, 25); L('bal_light', false);
        set('liv_curtains', { open: 0 }, src); set('liv_tv', { on: true, channel: 'Movies' }, src); set('liv_ac', { on: true, temp: 24 }, src); break;
    }
  }

  // Lights dim down in steps, then switch off.
  function fadeOutLights(ids, src) {
    const lit = ids.filter(id => ctl.state[id].on);
    lit.forEach(id => set(id, { level: Math.max(5, Math.round(ctl.state[id].level * .5)) }, src));
    setTimeout(() => lit.forEach(id => ctl.state[id].on && set(id, { level: 10 }, 'timer')), 1800);
    setTimeout(() => lit.forEach(id => set(id, { on: false }, 'timer')), 3600);
  }

  const switchable = d => !['fixed', 'curtains', 'lock', 'sensor'].includes(d.type);

  function runHomeScene(s, src = 'panel') {
    log('out', 'home/all/scene/set', { src, scene: s });
    switch (s) {
      case 'morning': {
        if (tod !== 'day') setTod('day');
        all(d => d.type === 'curtains', { open: 100 }, src);
        // bedroom AC warms up by 4° (if it ran overnight)
        const ac = ctl.state.bed_ac;
        if (ac.on) set('bed_ac', { temp: Math.min(30, ac.temp + 4) }, src);
        set('liv_tv', { on: true, channel: 'News' }, src);
        set('bed_aroma', { on: true, scent: 'citrus', intensity: 2 }, src);
        set('liv_aroma', { on: true, scent: 'citrus', intensity: 2 }, src);
        set('kit_coffee', { on: true }, src);
        set('bath_geyser', { on: true }, src);
        set('bed_lamps', { on: false }, src);
        say(`Good morning. Curtains are open, ${ac.on ? `the bedroom AC is up to ${Math.min(30, ac.temp + 4)}°, ` : ''}the news is on in the living room, coffee is brewing and the geyser is heating.`);
        break;
      }
      case 'welcome':
        set('door_lock', { locked: false }, src);
        set('foyer_light', { on: true, level: 90 }, src);
        set('foyer_aroma', { on: true, scent: 'jasmine', intensity: 2 }, src);
        set('liv_ac', { on: true, temp: 22 }, src); set('bed_ac', { on: true, temp: 22 }, src);
        set('liv_main', { on: true, level: 80, ct: 'warm' }, src); set('liv_lamp', { on: true, level: 70 }, src);
        set('dress_light', { on: true, level: 80 }, src);
        // curtains open only while there's still daylight; otherwise they stay as they are
        if (daylight()) all(d => d.type === 'curtains', { open: 100 }, src);
        setTimeout(() => set('door_lock', { locked: true }, 'auto-relock'), 4000);
        say(`Welcome home. The living room and bedroom are cooling to 22°${daylight() ? ' and the curtains are opening' : ''}.`);
        break;
      case 'away':
        all(switchable, { on: false }, src);
        all(d => d.type === 'curtains', { open: 0 }, src);
        set('door_lock', { locked: true }, src);
        say('Away mode: everything is off except the fridge and the sensors, curtains are closed, the door is locked and security is armed.'); break;
      case 'night': {
        all(d => d.type === 'curtains', { open: 0 }, src);
        fadeOutLights(DEVICES.filter(d => d.type === 'light').map(d => d.id), src);
        const keep = new Set(['bed_ac', 'bed_fan', 'bed_aroma', 'kit_washer']);
        all(d => switchable(d) && d.type !== 'light' && !keep.has(d.id) && ctl.state[d.id].on, { on: false }, src);
        set('bed_ac', { on: true, temp: 26 }, src); set('bed_fan', { on: true, speed: 2 }, src);
        set('bed_aroma', { on: true, scent: 'lavender', intensity: 1 }, src);
        set('door_lock', { locked: true }, src);
        activeMode.bedroom = 'sleep'; modeNotes.bedroom = modePlan('bedroom', 'sleep')[0];
        for (const p of Object.keys(PANELS)) if (p !== 'bedroom') activeMode[p] = null;
        renderModes();
        say('Good night. Curtains are closing, the lights are dimming down, everything else is off and the door is locked. Bedroom AC at 26° with a little lavender.'); break;
      }
      case 'alloff':
        all(switchable, { on: false }, src); break;
    }
  }

  document.querySelectorAll('.home-scenes [data-scene]').forEach(b =>
    b.addEventListener('click', () => { flash(b); runHomeScene(b.dataset.scene); }));

  function flash(b) { b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 700); }

  /* ---------------- time of day ---------------- */
  function setTod(t) {
    tod = t;
    document.querySelectorAll('#timeOfDay button').forEach(b => b.classList.toggle('on', b.dataset.tod === t));
    renderPlan();
  }
  document.querySelectorAll('#timeOfDay button').forEach(b => b.addEventListener('click', () => setTod(b.dataset.tod)));

  /* ---------------- SOS ---------------- */
  const sosModal = document.getElementById('sosModal');
  document.getElementById('sosBtn').addEventListener('click', () => triggerSOS('panel'));
  document.getElementById('sosCancel').addEventListener('click', () => {
    sosModal.hidden = true; sosFlash.classList.remove('on');
    ctl.alert({ type: 'sos', state: 'cancelled', room: activePanel });
  });
  function triggerSOS(src) {
    ctl.alert({ type: 'sos', state: 'raised', room: activePanel, src, notify: ['family', 'security-desk'] });
    sosFlash.classList.add('on');
    all(d => d.type === 'light', { on: true, level: 100 }, 'sos');
    set('door_lock', { locked: false }, 'sos');
    sosModal.hidden = false;
  }

  /* ---------------- assistant ---------------- */
  const bubble = document.getElementById('bubble');
  let lastHeard = '';
  function say(text, heard) {
    bubble.hidden = false;
    bubble.innerHTML = (heard ? `<span class="you">“${escapeHtml(heard)}”</span>` : '') + escapeHtml(text);
    if (!speakReplies) return;
    if (rt.tts) { rt.tts.speak(text).catch(() => {}); return; }
    if ('speechSynthesis' in window) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-IN'; u.rate = 1.02;
      speechSynthesis.speak(u);
    }
  }
  let speakReplies = false;

  /* Runtime hooks. On a Claude-hosted copy of this page, claude.use() offers
   * Claude itself (sample), dictation and a speaking voice; on the website the
   * assistant goes through the Supabase edge function instead (window.sb). */
  const rt = { sample: null, dictation: null, tts: null };
  if (window.claude && typeof window.claude.use === 'function') {
    for (const k of ['sample', 'dictation', 'tts']) {
      window.claude.use(k).then(v => { rt[k] = v; }).catch(() => {});
    }
  }
  const hasRemote = () => !!(rt.sample || window.sb);
  const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const ROOM_WORDS = [
    [/bed ?room|master/, 'bedroom'], [/living|hall|lounge/, 'living'], [/dining|entr(y|ance)|foyer/, 'dining'], [/kitchen/, 'kitchen'],
    [/balcony/, 'living'], [/bath|toilet|wash ?room/, 'bedroom'],
  ];

  async function handle(text) {
    const q = text.toLowerCase().trim();
    if (!q || thinking) return;
    lastHeard = text;
    log('out', `home/${activePanel}/panel/event`, { type: 'voice', text });
    // Short, direct commands run instantly on the panel. Anything longer or
    // multi-part — or anything the quick parser doesn't know — goes to Claude.
    const emergency = /\b(sos|emergency|help me|i fell|fallen)\b/.test(q);
    const complex = q.split(/\s+/).length > 7 || /\b(and|but|then|also|while|because)\b/.test(q);
    if (!emergency && complex && hasRemote()) return askClaude(text);
    if (handleLocal(text, q)) return;
    if (hasRemote()) return askClaude(text);
    say("I didn't catch that one — try “I'm feeling cold” or “movie time”.", text);
  }

  function handleLocal(text, q) {
    let room = activePanel;
    for (const [re, r] of ROOM_WORDS) if (re.test(q)) { room = r; break; }
    const ac = DEVICES.find(d => d.panel === room && d.type === 'ac');
    const fan = DEVICES.find(d => d.panel === room && d.type === 'fan');
    const lights = DEVICES.filter(d => d.panel === room && d.type === 'light');
    const name = PANELS[room].name.toLowerCase();
    const reply = t => { say(t, text); return true; };

    if (/\b(sos|emergency|help me|i fell|fallen)\b/.test(q)) { triggerSOS('voice'); return reply('Raising an SOS now — family and the security desk are being alerted.'); }
    if (/movie|film|netflix|watch something/.test(q)) { selectPanel('living', false); runRoomScene('living', 'movie', 'voice'); return reply('Movie mode in the living room — lights down, curtains closed, TV on and AC at 24°.'); }
    // Room modes. A mode that only one room has goes to that room unless another is named.
    const named = ROOM_WORDS.some(([re]) => re.test(q));
    const modeWord = /\b(leisure|relax(ing)?|chill|unwind)\b/.test(q) ? 'leisure'
      : /\bserv(e|ing)\b/.test(q) ? 'serve'
      : /\b(dressing|getting ready|get ready)\b/.test(q) ? 'dressing'
      : /\bsleep mode\b/.test(q) ? 'sleep'
      : /\bdinner\b/.test(q) ? 'dinner'
      : /\b(work mode|cooking|start cooking)\b/.test(q) || (/\bwork\b/.test(q) && room === 'kitchen') ? 'work'
      : /\b(focus|concentrat\w*|study|studying|working|work)\b/.test(q) ? 'focus' : null;
    if (modeWord) {
      let r = room;
      if (!PANELS[r].modes.includes(modeWord) && !named) {
        const only = Object.keys(PANELS).filter(k => PANELS[k].modes.includes(modeWord));
        if (only.length === 1) r = only[0];
      }
      if (!runRoomMode(r, modeWord, 'voice')) {
        return reply(`The ${PANELS[r].name.toLowerCase()} has ${modeList(r)} modes.`);
      }
      if (r !== activePanel) selectPanel(r, false);
      const note = modeNotes[r];
      return reply(`${MODES[modeWord].label} mode in the ${PANELS[r].name.toLowerCase()}: ${note[0].toLowerCase() + note.slice(1)}.`);
    }
    if (/fragrance|aroma|scent|smell|diffuser|perfume|jasmine|lavender|sandalwood|citrus/.test(q)) {
      const want = room === 'bedroom' && /bath|toilet|wash ?room/.test(q) ? 'bath_aroma'
        : room === 'dining' && /entr(y|ance)|foyer|door/.test(q) ? 'foyer_aroma'
        : DEVICES.find(d => d.panel === room && d.type === 'aroma').id;
      const dev = DEV[want];
      if (/\b(off|stop)\b/.test(q)) { set(want, { on: false }, 'voice'); return reply(`${dev.name} off.`); }
      const scent = Object.keys(SCENTS).find(k => q.includes(k)) || ctl.state[want].scent;
      const intensity = /strong|more|high/.test(q) ? 3 : /light|less|low|subtle/.test(q) ? 1 : ctl.state[want].intensity;
      set(want, { on: true, scent, intensity }, 'voice');
      return reply(`${SCENTS[scent].label} in the ${dev.zone === 'bath' ? 'bathroom' : dev.zone === 'foyer' ? 'entry' : name}, ${['', 'light', 'medium', 'strong'][intensity]}.`);
    }
    if (/good ?night|going to (sleep|bed)|\bsleep\b/.test(q)) { runHomeScene('night', 'voice'); return true; }
    if (/good morning|wake up|i'?m up/.test(q)) { runHomeScene('morning', 'voice'); return true; }
    if (/leaving|going out|heading out|\baway\b|bye/.test(q)) { runHomeScene('away', 'voice'); return true; }
    if (/i'?m home|i'?m back|welcome/.test(q)) { runHomeScene('welcome', 'voice'); return true; }

    // New devices
    if (/coffee/.test(q)) {
      const off = /\b(off|stop)\b/.test(q); set('kit_coffee', { on: !off }, 'voice');
      return reply(off ? 'Coffee machine off.' : 'Coffee machine on. It will be ready in about three minutes.');
    }
    if (/\b(pc|computer|desktop|system)\b/.test(q)) {
      const off = /\b(off|shut|stop)\b/.test(q); set('bed_pc', { on: !off }, 'voice');
      return reply(off ? 'PC system off.' : 'PC system on at the study desk.');
    }
    if (/\bnews\b|\bsports?\b|music channel/.test(q)) {
      const channel = /news/.test(q) ? 'News' : /sport/.test(q) ? 'Sports' : 'Music';
      const tv = DEVICES.find(d => d.panel === room && d.type === 'tv') || DEV.liv_tv;
      set(tv.id, { on: true, channel }, 'voice');
      return reply(`${channel} on the ${PANELS[tv.panel].name.toLowerCase()} TV.`);
    }
    if (/\b(music|song|songs|playlist|speaker|sound system)\b/.test(q)) {
      const off = /\b(off|stop|pause)\b/.test(q); set('liv_audio', { on: !off }, 'voice');
      return reply(off ? 'Music off.' : 'Playing the lounge playlist in the living room.');
    }
    if (/water (the )?plants|plants|watering|irrigat/.test(q)) {
      set('bal_water', { on: true }, 'voice'); return reply('Watering the balcony plants. It stops by itself.');
    }
    if (/exhaust|steam/.test(q)) {
      const off = /\b(off|stop)\b/.test(q); set('bath_exhaust', { on: !off }, 'voice');
      return reply(off ? 'Exhaust fan off.' : 'Bathroom exhaust on. It switches off by itself.');
    }
    if (/gas|leak/.test(q)) {
      const s = ctl.state.kit_gas.status;
      return reply(s === 'clear' ? 'The kitchen gas sensor reads all clear.' : 'Gas has been detected in the kitchen. The chimney is on and your family has been alerted.');
    }
    if (/who'?s at the door|anyone at the door|doorbell|camera/.test(q)) {
      return reply(ctl.state.door_cam.status === 'clear' ? 'No one is at the door right now.' : 'Someone is at the door. Their picture is on the panel.');
    }

    if (/cold|chilly|freezing|shiver/.test(q)) {
      if (ac && ctl.state[ac.id].on) {
        const t = Math.min(28, ctl.state[ac.id].temp + 2);
        set(ac.id, { temp: t }, 'voice');
        return reply(`Raising the ${name} AC to ${t}°.`);
      }
      if (fan && ctl.state[fan.id].on) { set(fan.id, { speed: Math.max(1, ctl.state[fan.id].speed - 2) }, 'voice'); return reply(`The AC is off — I've slowed the fan instead.`); }
      return reply(`The AC and fan in the ${name} are already off — nothing here is cooling you down.`);
    }
    if (/hot|warm|sweat|humid|stuffy/.test(q)) {
      if (ac) { const t = ctl.state[ac.id].on ? Math.max(18, ctl.state[ac.id].temp - 2) : 24; set(ac.id, { on: true, temp: t }, 'voice'); return reply(`Cooling the ${name} to ${t}°.`); }
      if (fan) { set(fan.id, { on: true, speed: 5 }, 'voice'); return reply(`Fan on full in the ${name}.`); }
      return reply(`There's no AC in the ${name} — I can switch on the chimney to pull hot air out.`);
    }
    if (/geyser|hot water|water heater|bath(e)?\b|shower/.test(q)) {
      const off = /off|stop/.test(q); set('bath_geyser', { on: !off }, 'voice');
      return reply(off ? 'Geyser off.' : 'Geyser on — it will switch itself off in 30 minutes.');
    }
    if (/curtain|blind|drape/.test(q)) {
      const c = DEVICES.find(d => d.panel === room && d.type === 'curtains');
      const pct = q.match(/(\d{1,3})\s*%/);
      const closing = /close|shut|draw/.test(q);
      const open = pct ? (closing ? 100 - Math.min(100, +pct[1]) : Math.min(100, +pct[1])) : /half/.test(q) ? 50 : closing ? 0 : 100;
      if (c) { set(c.id, { open }, 'voice'); return reply(open === 100 ? `Opening the ${c.name.toLowerCase()}.` : open === 0 ? `Closing the ${c.name.toLowerCase()}.` : `${c.name} set to ${100 - open}% closed.`); }
    }
    if (/\b(tv|television)\b/.test(q)) {
      const tv = DEVICES.find(d => d.panel === room && d.type === 'tv') || DEV.liv_tv;
      const on = !/off|stop/.test(q); set(tv.id, { on }, 'voice');
      return reply(`TV ${on ? 'on' : 'off'}.`);
    }
    if (/\bfan\b/.test(q) && fan) {
      if (/off|stop/.test(q)) { set(fan.id, { on: false }, 'voice'); return reply('Fan off.'); }
      const s = ctl.state[fan.id];
      const sp = /fast|up|more|increase/.test(q) ? Math.min(5, s.speed + 1) : /slow|down|less|reduce/.test(q) ? Math.max(1, s.speed - 1) : s.speed;
      set(fan.id, { on: true, speed: sp }, 'voice'); return reply(`Fan at speed ${sp}.`);
    }
    if (/\b(ac|air ?con)/.test(q) && ac) {
      const m = q.match(/(\d{2})/);
      if (/off|stop/.test(q)) { set(ac.id, { on: false }, 'voice'); return reply('AC off.'); }
      const t = m ? Math.min(30, Math.max(16, +m[1])) : ctl.state[ac.id].temp;
      set(ac.id, { on: true, temp: t }, 'voice'); return reply(`AC on at ${t}°.`);
    }
    if (/\block\b|unlock|door/.test(q)) {
      const unlock = /unlock|open/.test(q); set('door_lock', { locked: !unlock }, 'voice');
      return reply(unlock ? 'Front door unlocked.' : 'Front door locked.');
    }
    if (/dim|darker|lower the light|too bright/.test(q)) { lights.forEach(d => set(d.id, { on: true, level: 30 }, 'voice')); return reply(`Dimming the ${name} lights.`); }
    if (/bright|more light|can'?t see|too dark/.test(q)) { lights.forEach(d => set(d.id, { on: true, level: 100 }, 'voice')); return reply(`${PANELS[room].name} lights up to full.`); }
    if (/light|lamp/.test(q)) {
      const on = !/off/.test(q);
      lights.forEach(d => set(d.id, { on }, 'voice'));
      return reply(`${PANELS[room].name} lights ${on ? 'on' : 'off'}.`);
    }
    if (/all off|everything off|switch (it all|everything) off/.test(q)) { runHomeScene('alloff', 'voice'); return reply('Everything is off except the fridge.'); }
    if (/power|energy|bill|consum|usage/.test(q)) {
      return reply(`The home is drawing ${document.getElementById('liveLoad').textContent} right now. The biggest load is ${biggestLoad()}.`);
    }
    return false;
  }

  /* Claude: sends the request and the live state of every device; gets back a
   * spoken reply plus device changes, which go through the same controller. */
  let thinking = false;
  async function askClaude(text) {
    thinking = true;
    bubble.hidden = false;
    bubble.innerHTML = `<span class="you">“${escapeHtml(text)}”</span><span class="thinking">Thinking…</span>`;
    const devices = DEVICES.map(d => ({ id: d.id, room: PANELS[d.panel].name, type: d.type, name: d.name, state: ctl.state[d.id] }));
    log('out', 'home/assistant/ask', { text, room: activePanel });
    try {
      let data;
      if (rt.sample) {
        data = await rt.sample.json(assistantPrompt(text, devices), { modelTier: 'quick' });
        if (!data || typeof data !== 'object') throw new Error('no answer');
        data.model = 'claude (in-page)';
      } else {
        const res = await window.sb.functions.invoke('sensory-assistant', {
          body: { text, room: PANELS[activePanel].name, tod, devices },
        });
        data = res.data;
        if (res.error || !data || data.error) throw new Error((data && data.error) || (res.error && res.error.message) || 'no answer');
      }
      log('in', 'home/assistant/plan', { model: data.model, scene: data.scene, sos: data.sos, actions: (data.actions || []).length });
      applyPlan(data);
      say(data.reply || 'Done.', text);
    } catch (e) {
      console.warn('assistant', e);
      if (e && e.code === 'not_granted') rt.sample = null; // viewer declined: stop asking
      say("The assistant isn't reachable right now — try a direct command like “lights off” or “movie time”.", text);
    } finally {
      thinking = false;
    }
  }

  // Same brief as the edge function's system prompt (supabase/functions/sensory-assistant).
  function assistantPrompt(text, devices) {
    const home = devices.map(d => `${d.id} | ${d.room} | ${d.type} | ${d.name} | ${JSON.stringify(d.state)}`).join('\n');
    return `You are the voice assistant built into a Sensory Spaces home in Chennai, India — a smart apartment where every room has a wall panel instead of switches. You hear the resident through the panel of the room they are standing in.

Decide what to change and answer with ONLY a JSON object of this shape:
{"reply": string, "scene": string|null, "room": "bedroom"|"living"|"dining"|"kitchen"|null, "sos": boolean, "actions": [{"device": id, "on": bool|null, "level": int|null, "ct": "warm"|"neutral"|"cool"|null, "speed": int|null, "temp": int|null, "open": int|null, "locked": bool|null, "scent": "jasmine"|"sandalwood"|"lavender"|"citrus"|null, "intensity": int|null, "channel": "News"|"Movies"|"Music"|"Sports"|null}]}
- actions: set only the fields you change, others null. light: on, level 5-100, ct (only lights whose state has ct); fan: on, speed 1-5; ac: on, temp 16-30; tv: on, channel; geyser/switch (PC, coffee machine, sound system, plant watering, exhaust, chimney, washer): on; curtains: open = percent open 0-100 (80% closed = 20); lock: locked; aroma (fragrance dispenser): on, scent, intensity 1-3. Never act on type "fixed" or "sensor".
- scene + room: room modes are bedroom: sleep, leisure (warm, TV on, PC off), dressing (getting ready: dressing and bath lights, geyser), focus (white light, PC on, AC 25); living: leisure (warm light, TV on, AC 24, curtains 80% closed), focus (TV off, white light, curtains open); dining: dinner, leisure; kitchen: work (white overhead + ambient lights), serve (ambient only). Set "room" for a mode. Other presets: movie, home:morning, home:welcome, home:away, home:night, home:alloff. Use a scene only when it matches what was asked (actions can adjust on top of it); otherwise null.
- sos: true only for a real emergency (a fall, feeling unwell, an intruder, fire, "help").
- reply: one or two short, warm spoken sentences saying what you did. No markdown, emoji or device ids. If nothing should change, say so and leave actions empty.
Prefer the current room unless another is named. Cooling means the AC (24-26 °C is comfortable) or the fan; sleep means dim and warm; reading means bright and neutral.

Resident is at the ${PANELS[activePanel].name} panel. Time of day: ${tod}.
Devices (id | room | type | name | state):
${home}

Resident said: "${text.slice(0, 300)}"`;
  }

  const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
  function applyPlan(plan) {
    if (plan.sos) { triggerSOS('assistant'); return; }
    if (plan.scene) {
      if (plan.scene.startsWith('home:')) runHomeScene(plan.scene.slice(5), 'claude');
      else if (MODES[plan.scene]) {
        const r = PANELS[plan.room] && PANELS[plan.room].modes.includes(plan.scene) ? plan.room
          : Object.keys(PANELS).find(k => k === activePanel && PANELS[k].modes.includes(plan.scene))
            || Object.keys(PANELS).find(k => PANELS[k].modes.includes(plan.scene));
        if (r) runRoomMode(r, plan.scene, 'claude');
      } else if (plan.scene === 'movie') runRoomScene('living', 'movie', 'claude');
    }
    for (const a of plan.actions || []) {
      const d = DEV[a.device];
      if (!d || d.type === 'fixed' || d.type === 'sensor') continue;
      const patch = {};
      if (typeof a.on === 'boolean') patch.on = a.on;
      if (Number.isFinite(a.level)) patch.level = clampN(a.level, 5, 100);
      if (a.ct && d.ct) patch.ct = a.ct;
      if (Number.isFinite(a.speed)) patch.speed = clampN(a.speed, 1, 5);
      if (Number.isFinite(a.temp)) patch.temp = clampN(a.temp, 16, 30);
      if (d.type === 'curtains' && typeof a.open === 'boolean') patch.open = a.open ? 100 : 0;
      if (d.type === 'curtains' && Number.isFinite(a.open)) patch.open = clampN(a.open, 0, 100);
      if (d.type === 'tv' && ['News', 'Movies', 'Music', 'Sports'].includes(a.channel)) patch.channel = a.channel;
      if (typeof a.locked === 'boolean' && d.type === 'lock') patch.locked = a.locked;
      if (d.type === 'aroma' && SCENTS[a.scent]) patch.scent = a.scent;
      if (d.type === 'aroma' && Number.isFinite(a.intensity)) patch.intensity = clampN(a.intensity, 1, 3);
      if (['level', 'ct', 'speed', 'temp', 'scent', 'intensity', 'channel'].some(k => k in patch) && !('on' in patch)) patch.on = true;
      if (Object.keys(patch).length) set(d.id, patch, 'claude');
    }
  }

  function biggestLoad() {
    let best = null, bw = 0;
    for (const d of DEVICES) { const w = watts(d, ctl.state[d.id]); if (w > bw) { bw = w; best = d; } }
    return best ? `the ${PANELS[best.panel].name.toLowerCase()} ${best.name.toLowerCase()} at ${Math.round(bw)} W` : 'nothing much';
  }

  const askForm = document.getElementById('askForm');
  const askInput = document.getElementById('askInput');
  askForm.addEventListener('submit', e => { e.preventDefault(); handle(askInput.value); askInput.value = ''; });
  document.querySelectorAll('#tryChips button').forEach(b => b.addEventListener('click', () => handle(b.textContent)));

  // microphone (Web Speech API — Chrome/Edge/Safari)
  const micBtn = document.getElementById('micBtn');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const idlePlaceholder = 'Say or type — “I’m feeling cold”';
  let dictWired = false, dictOn = false;
  function useDictation() {
    const d = rt.dictation;
    if (!dictWired) {
      dictWired = true;
      d.onPartial(({ text }) => { askInput.value = text; });
      d.onFinal(({ text }) => { if (text && text.trim()) { askInput.value = ''; handle(text); } });
      d.onState(({ state }) => {
        dictOn = state === 'starting' || state === 'listening';
        micBtn.classList.toggle('listening', dictOn);
        askInput.placeholder = dictOn ? 'Listening…' : idlePlaceholder;
      });
    }
    if (dictOn) { d.stop().catch(() => {}); return; }
    speakReplies = true;
    d.start().catch(e => {
      if (e && e.code === 'not_granted') { rt.dictation = null; say('Microphone access was turned off — you can type instead.'); }
    });
  }
  {
    let rec = null;
    micBtn.addEventListener('click', () => {
      if (rt.dictation) return useDictation();
      if (!SR) { askInput.focus(); say('Voice input needs Chrome, Edge or Safari. You can type here instead.'); return; }
      if (rec) { rec.stop(); return; }
      speakReplies = true;
      rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = true; rec.maxAlternatives = 1;
      micBtn.classList.add('listening');
      askInput.placeholder = 'Listening…';
      rec.onresult = e => {
        const r = e.results[e.results.length - 1];
        askInput.value = r[0].transcript;
        if (r.isFinal) { handle(r[0].transcript); askInput.value = ''; }
      };
      rec.onerror = e => { if (e.error === 'not-allowed') say('Microphone access was blocked — you can type instead.'); };
      rec.onend = () => { rec = null; micBtn.classList.remove('listening'); askInput.placeholder = idlePlaceholder; };
      rec.start();
    });
  }

  /* ---------------- under-the-hood log ---------------- */
  const logEl = document.getElementById('log');
  let seq = 0;
  function log(dir, topic, payload, alert = false) {
    if (!logEl) return;
    const li = document.createElement('li');
    if (alert) li.className = 'alert';
    const now = new Date();
    const ts = now.toTimeString().slice(0, 8);
    const body = JSON.stringify({ v: 1, id: ++seq, ...payload });
    li.innerHTML = `<span class="ts">${ts}</span><span class="dir ${dir}">${dir === 'out' ? '→' : '←'}</span><span class="topic"></span><span class="pl"></span>`;
    li.querySelector('.topic').textContent = topic;
    li.querySelector('.pl').textContent = body;
    logEl.prepend(li);
    while (logEl.children.length > 80) logEl.lastChild.remove();
  }

  /* ---------------- clock ---------------- */
  const clockEl = document.getElementById('scrClock');
  const tick = () => { clockEl.textContent = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }); };
  tick(); setInterval(tick, 15000);

  /* ---------------- boot ---------------- */
  selectPanel('living', false);
  setTod('night');
  // On the one-screen desktop layout the message log has its own column, so show it.
  if (window.matchMedia('(min-width: 1100px) and (min-height: 620px)').matches) document.getElementById('hoodDetails').open = true;
  log('in', 'home/system/health', { controller: 'online', modules: DEVICES.filter(d => d.type !== 'fixed').length, panels: Object.keys(PANELS).length });
})();
