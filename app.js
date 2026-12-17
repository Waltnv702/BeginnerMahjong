{
const $ = s => document.getElementById(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const HOSTED = !!window.MJ_HOSTED;
const AI_DELAY = 900, CLAIM_AI_DELAY = 650, TAKEOVER_MS = 20000, SLOW_CLAIM_MS = 25000;
let confirmAsk = null; // {kind, n, at}

// ---------- tiles ----------
const TN = t => /^[fq][1-4]$/.test(t) ? HK.tileName(t) : MJ.tileName(t);
const HKV = () => (typeof HK !== 'undefined');
function face(t) {
  if (/^f[1-4]$/.test(t)) return `<span class="gl fl">✿<sub>${t[1]}</sub></span><span class="lb">Flower</span>`;
  if (/^q[1-4]$/.test(t)) return `<span class="gl sea">❋<sub>${t[1]}</sub></span><span class="lb">Season</span>`;
  if (t === 'J') return '<span class="jk">JOKER</span>';
  if (t === 'F') return '<span class="gl fl">✿</span><span class="lb">Flower</span>';
  if (t === 'R') return '<span class="gl red">中</span><span class="lb">Red</span>';
  if (t === 'G') return '<span class="gl grn">發</span><span class="lb">Green</span>';
  if (t === '0') return (typeof V !== 'undefined' && isHK(V)) ? '<span class="soap hkw"></span><span class="lb">White</span>' : '<span class="soap">0</span><span class="lb">Soap</span>';
  if ('NEWS'.includes(t)) return `<span class="gl wd">${t}</span><span class="lb">${TN(t)}</span>`;
  const s = t[0];
  return `<span class="num ${s}">${t[1]}</span><span class="lb ${s}">${{ b: 'Bam', c: 'Crak', d: 'Dot' }[s]}</span>`;
}
const tile = (t, cls = '') => /^([bcd][1-9]|[NEWSRGFJ0]|[fq][1-4])$/.test(t) ? `<span class="t ${cls} ${t === 'J' ? 'J' : ''}" title="${TN(t)}">${face(t)}</span>` : '';

// ---------- toast ----------
let toastT;
function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('hide'), 3200); }

// ---------- crypto: each player's tiles are encrypted for that player only ----------
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const Cx = { kp: null, pk: null, keys: new Map() };
const cryptoReady = (async () => {
  try {
    Cx.kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
    Cx.pk = b64(await crypto.subtle.exportKey('raw', Cx.kp.publicKey));
  } catch (e) { Cx.kp = null; Cx.pk = null; }
})();
function keyFor(pk) {
  if (!Cx.kp || !pk) return Promise.resolve(null);
  if (!Cx.keys.has(pk)) Cx.keys.set(pk, (async () => {
    const pub = await crypto.subtle.importKey('raw', unb64(pk), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, Cx.kp.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  })().catch(() => null));
  return Cx.keys.get(pk);
}
async function seal(pk, obj) {
  const k = await keyFor(pk), txt = JSON.stringify(obj);
  if (!k) return { p: txt };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { i: b64(iv), c: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(txt))) };
}
async function unseal(pk, box) {
  if (!box || typeof box !== 'object') return null;
  try {
    if (typeof box.p === 'string') return JSON.parse(box.p);
    const k = await keyFor(pk); if (!k) return null;
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.i) }, k, unb64(box.c))));
  } catch (e) { return null; }
}

// ---------- state ----------
let mode = null;      // 'solo' | 'host' | 'guest'
let G = null;         // authoritative game (solo/host)
let V = null;         // what this screen shows
let me = 0;           // my seat (-1 = watching)
let sel = [];         // selected hand indexes
let answered = null;  // claim I already answered (discard count)
let helper = !!LS.get('mj.helper');
let pinned = null;
let humans = 1;
let variant = LS.get('mj.variant') === 'hk' ? 'hk' : 'am';
const E = () => (G && G.variant === 'hk') ? HK : MJ;          // engine for the authoritative game
const isHK = v => !!v && v.vr === 'hk';                        // what this screen shows
const GAME_NAME = { am: 'American', hk: 'Chinese (Hong Kong)' };
const Net = { room: null, r: null, code: null, myPeer: null, hostPeer: null, hostPk: null, hostSt: null, actN: 0, seen: {}, queue: Promise.resolve(), avail: null };

// ---------- start screen ----------
$('fan').innerHTML = ['b2', '0', 'd2', 'c6', 'J', 'F', 'R'].map((t, i) => tile(t).replace('class="t', `style="--r:${(i - 3) * 5}deg;--y:${Math.abs(i - 3) * 3}px" class="t`)).join('');
$('nm').value = LS.get('mj.name') || '';
function setHumans(h) {
  humans = h;
  for (const b of $('seg').children) b.setAttribute('aria-pressed', String(+b.dataset.h === h));
  const c = 4 - h;
  $('mix').textContent = h === 1 ? 'You plus 3 computer players.' : `You, ${h - 1} friend${h > 2 ? 's' : ''} online${c ? ` and ${c} computer player${c > 1 ? 's' : ''}` : ''}.`;
  $('goBtn').textContent = h === 1 ? 'Deal me in' : 'Open a table';
}
$('seg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setHumans(+b.dataset.h); });
function setVariant(v) {
  variant = v === 'hk' ? 'hk' : 'am'; LS.set('mj.variant', variant);
  for (const b of $('vseg').children) b.setAttribute('aria-pressed', String(b.dataset.v === variant));
  $('vmix').textContent = variant === 'hk'
    ? 'Chinese (Hong Kong style): any 4 sets and a pair wins, with bonus points for special hands. No card, no jokers.'
    : 'American: match a hand on the practice card. Jokers and the Charleston are in play.';
}
$('vseg').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) setVariant(b.dataset.v); });
setVariant(variant);
const myName = () => ($('nm').value.trim() || 'You').slice(0, 16);
$('goBtn').addEventListener('click', () => {
  LS.set('mj.name', $('nm').value.trim());
  if (humans === 1) startSolo(); else openTable();
});
$('joinBtn').addEventListener('click', () => {
  LS.set('mj.name', $('nm').value.trim());
  const code = $('codeIn').value.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(code)) return toast('Enter the table code your host gave you.');
  joinTable(code);
});
$('codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('joinBtn').click(); });
const saved = LS.get('mj.save');
if (saved && saved.G && saved.G.phase !== 'lobby') {
  $('resumeBtn').classList.remove('hide');
  $('resumeBtn').textContent = saved.mode === 'host' ? `Resume table ${saved.code}` : 'Resume game';
  $('resumeBtn').addEventListener('click', () => resume(saved));
}
const lastJoin = LS.get('mj.join'); if (lastJoin) $('codeIn').value = lastJoin;
if (/^#mj-[a-z0-9]{4}$/.test(location.hash)) { $('codeIn').value = location.hash.slice(1); $('netNote').scrollIntoView && setTimeout(() => $('joinBtn').focus(), 300); }
$('lobCopy').addEventListener('click', async () => {
  const link = location.origin + location.pathname + '#' + Net.code;
  try { await navigator.clipboard.writeText(link); toast('Invite link copied: ' + link); } catch (e) { toast('Copy this link: ' + link); }
});

// online availability
(async () => {
  try { Net.room = window.claude && window.claude.use ? await window.claude.use('room') : null; } catch (e) { Net.room = null; }
  Net.avail = !!Net.room;
  const n = $('netNote');
  if (Net.avail) { n.textContent = HOSTED ? 'Online play is on. Open a table and send friends the invite link.' : 'Online play is on. Friends need this page shared with them and must be signed in to Claude.'; n.classList.remove('warn'); }
  else { n.textContent = HOSTED ? 'Online play isn’t set up yet (add your Supabase details to config.js), so only solo games work.' : 'Online play isn’t available in this view, so only solo games work here. Open the shared page while signed in to play with friends.'; n.classList.add('warn'); }
})();
setTimeout(() => { if (Net.avail === null) { Net.avail = false; $('netNote').textContent = 'Online play didn’t connect, so only solo games work here.'; $('netNote').classList.add('warn'); } }, 11000);

// ---------- seats ----------
const COMP = ['Computer 1', 'Computer 2', 'Computer 3'];
function makeSeats(h) {
  const seats = [{ name: myName(), kind: 'h', peer: 'local' }];
  let c = 0;
  for (let i = 1; i < 4; i++) seats.push(i < h ? { name: 'Open seat', kind: 'h', peer: null, open: true } : { name: COMP[c++], kind: 'ai' });
  return seats;
}
const aiCtl = s => {
  const x = G.seats[s];
  if (x.kind === 'ai' || x.auto) return true;
  return mode === 'host' && s !== 0 && !x.peer && Date.now() - (x.offAt || 0) > TAKEOVER_MS;
};

const newSid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));
function startSolo() {
  mode = 'solo'; me = 0;
  G = (variant === 'hk' ? HK : MJ).newMatch(makeSeats(1)); G.sid = newSid();
  E().startHand(G); changed();
  showGame();
}
async function openTable() {
  if (!Net.avail) return toast('Online play isn’t available in this view. Try a solo game.');
  mode = 'host'; me = 0;
  Net.code = 'mj-' + Array.from(crypto.getRandomValues(new Uint8Array(4)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  G = (variant === 'hk' ? HK : MJ).newMatch(makeSeats(humans)); G.sid = newSid();
  await hostConnect();
  showLobby(); changed();
}
async function hostConnect() {
  await cryptoReady;
  try { Net.r = await Net.room.join(Net.code); } catch (e) { toast('Could not open the table online.'); return; }
  Net.r.onPeers(onHostPeers, () => toast('Lost the connection to your friends.'));
  broadcast();
}
async function joinTable(code) {
  if (!Net.avail) return toast('Online play isn’t available in this view.');
  await cryptoReady;
  mode = 'guest'; me = -1; Net.code = code; LS.set('mj.join', code);
  try { Net.r = await Net.room.join(code); } catch (e) { mode = null; return toast('Could not reach that table.'); }
  Net.r.presence({ role: 'player', code, pk: Cx.pk, name: myName() });
  Net.r.onPeers(onGuestPeers, () => toast('Lost the connection to the table.'));
  showLobby();
  renderLobbyGuest();
}
async function resume(s) {
  G = s.G; mode = s.mode; me = 0; if (!G.sid) G.sid = newSid();
  for (let i = 1; i < 4; i++) if (G.seats[i].kind === 'h') { G.seats[i].peer = null; G.seats[i].offAt = Date.now(); }
  if (mode === 'host') {
    if (!Net.avail) { mode = 'solo'; toast('Online play is off here, so computers will play your friends’ seats.'); for (let i = 1; i < 4; i++) G.seats[i].auto = true; }
    else { Net.code = s.code; await hostConnect(); }
  }
  showGame(); changed();
}

// ---------- host networking ----------
function onHostPeers(ch) {
  const peers = ch.peers;
  const mine = peers.find(p => p.sameTab); if (mine) Net.myPeer = mine.peer;
  let dirty = false;
  for (const p of ch.left) for (const x of G.seats) if (x.peer === p.peer) { x.peer = null; x.offAt = Date.now(); dirty = true; if (G.phase !== 'lobby') toastLog(`${x.name} disconnected.`); }
  for (const p of peers) {
    if (p.sameTab) continue;
    const pr = p.presence || {};
    if (pr.role !== 'player' || pr.code !== Net.code) continue;
    let s = G.seats.findIndex(x => x.peer === p.peer);
    if (s < 0) {
      const name = String(pr.name || 'Player').slice(0, 16);
      const free = G.seats.map((x, i) => i).filter(i => i > 0 && G.seats[i].kind === 'h' && !G.seats[i].peer);
      s = free.find(i => G.seats[i].name === name);
      if (s === undefined) s = free[0];
      if (s === undefined) continue; // table full: they watch
      Object.assign(G.seats[s], { peer: p.peer, name, open: false, offAt: 0, auto: false });
      Net.seen[p.peer] = (pr.act && pr.act.n) || 0;
      dirty = true;
      if (G.phase !== 'lobby') toastLog(`${name} sat down.`);
    }
    G.seats[s].pk = typeof pr.pk === 'string' ? pr.pk : null;
    const a = pr.act;
    if (a && typeof a.n === 'number' && a.n > (Net.seen[p.peer] || 0)) {
      Net.seen[p.peer] = a.n;
      const seat = s, pk = G.seats[s].pk;
      Net.queue = Net.queue.then(async () => {
        const action = await unseal(pk, a);
        if (action && G.seats[seat].peer === p.peer) doAct(seat, action);
      });
    }
  }
  if (dirty) { changed(); if (G.phase === 'lobby') renderLobbyHost(); }
}
function toastLog(m) { G.log.push(m); if (G.log.length > 6) G.log.shift(); }
let bcPending = false;
function broadcast() {
  if (mode !== 'host' || !Net.r || bcPending) return;
  bcPending = true;
  queueMicrotask(async () => {
    bcPending = false;
    const st = pub(), sec = {};
    for (let s = 1; s < 4; s++) { const x = G.seats[s]; if (x.kind === 'h' && x.peer && x.pk && G.hands) sec[s] = await seal(x.pk, priv(s)); }
    try { await Net.r.presence({ role: 'host', code: Net.code, pk: Cx.pk, st, sec }); }
    catch (e) { st.lg = st.lg.slice(-2); try { await Net.r.presence({ role: 'host', code: Net.code, pk: Cx.pk, st, sec }); } catch (e2) {} }
  });
}

// ---------- guest networking ----------
let lastHostObj = null;
function onGuestPeers(ch) {
  const mine = ch.peers.find(p => p.sameTab); if (mine) Net.myPeer = mine.peer;
  const hosts = ch.peers.filter(p => !p.isMe && p.presence && p.presence.role === 'host' && p.presence.code === Net.code);
  const host = hosts.find(p => p.peer === Net.hostPeer) || hosts[0];
  if (!host) { Net.hostSt = null; renderLobbyGuest('Waiting for the host to open this table…'); if (V) { V.hostGone = true; renderGame(); } return; }
  Net.hostPeer = host.peer;
  if (host.presence === lastHostObj) return;
  lastHostObj = host.presence;
  const pr = host.presence, st = pr.st;
  if (!st || !Array.isArray(st.se)) return;
  Net.hostPk = pr.pk;
  me = st.se.findIndex(x => x.p && x.p === Net.myPeer);
  if (me >= 0 && Net.prefSent !== helper + ':' + me) { Net.prefSent = helper + ':' + me; guestSend({ type: 'pref', slow: helper }); }
  Net.queue = Net.queue.then(async () => {
    const pv = me >= 0 && pr.sec ? await unseal(pr.pk, pr.sec[me]) : null;
    if (pr !== lastHostObj) return;
    applyView(st, pv, Date.now());
  });
}
async function guestSend(a) {
  if (!Net.r) return;
  Net.actN = Math.max(Net.actN + 1, Date.now());
  const box = await seal(Net.hostPk, a);
  try { await Net.r.presence({ act: { n: Net.actN, ...box } }); } catch (e) { toast('Could not send that move.'); }
}

// ---------- views ----------
function pub() {
  const now = Date.now(), live = G.phase === 'charleston' || G.phase === 'play' || G.phase === 'over';
  return {
    ph: G.phase, hn: G.handNo, dl: G.dealer, tn: G.turn, sg: G.stage, wl: G.wall ? G.wall.length : 0, sc: G.scores,
    se: G.seats.map((x, i) => ({
      n: x.name, k: x.kind, p: x.peer || null, on: x.kind === 'ai' || !!x.peer, o: !!x.open,
      c: live ? G.hands[i].length : 0, x: live ? G.exps[i].map(e => e.tiles) : [], d: live ? G.dead[i] : false,
      ps: G.phase === 'charleston' ? !!G.ch.sel[i] : false, ai: G.phase !== 'lobby' && aiCtl(i),
    })),
    ds: live ? G.disc.map(d => d.t + d.s).join(',') : '',
    cl: G.stage === 'claim' && G.claim ? { t: G.claim.tile, f: G.claim.from, r: Math.max(0, G.claim.until - now) } : null,
    cr: G.ch ? G.ch.round : 0, lg: G.log.slice(), rs: G.result || null, code: Net.code || null, sid: G.sid || null,
    vr: G.variant === 'hk' ? 'hk' : 'am', bn: live && G.bonus ? G.bonus : null, rw: G.variant === 'hk' && live ? HK.roundWind(G) : null,
  };
}
function priv(s) {
  if (!G.hands) return {};
  const showGot = G.phase === 'charleston' || (G.phase === 'play' && G.disc.length < 1);
  return { h: G.hands[s], dr: G.drawn ? G.drawn[s] : null, gt: showGot && G.ch && G.ch.got ? G.ch.got[s] : null, er: G.err && G.err[s], un: G.undo && G.undo.seat === s ? G.undo.label : null };
}
function applyView(st, pv, at) {
  const prevKey = V ? V.key : null;
  V = { ...st, me, hand: pv && Array.isArray(pv.h) ? pv.h.filter(t => typeof t === 'string') : [], drawn: pv && pv.dr, got: pv && Array.isArray(pv.gt) ? pv.gt : null, undo: pv && typeof pv.un === 'string' ? pv.un : null };
  V.disc = st.ds ? st.ds.split(',').map(x => ({ t: x.slice(0, -1), s: +x.slice(-1) })) : [];
  V.clUntil = st.cl ? at + st.cl.r : 0;
  V.key = [st.ph, st.hn, st.tn, st.sg, V.disc.length, V.hand.join('')].join('|');
  if (V.key !== prevKey) sel = [];
  if (pv && pv.er && pv.er.n !== (applyView.lastErr || 0)) { applyView.lastErr = pv.er.n; toast(pv.er.m); }
  if (st.ph === 'lobby') { showLobby(); mode === 'host' ? renderLobbyHost() : renderLobbyGuest(); }
  else { showGame(); renderGame(); }
  if (window.MJ_onView) { try { window.MJ_onView(V); } catch (e) { console.error(e); } }
}

// ---------- applying moves ----------
function doAct(s, a) {
  if (!G || !a || typeof a.type !== 'string') return;
  if (a.type === 'pref') { G.seats[s].slow = !!a.slow; if (!a.slow && G.undo && G.undo.seat === s) G.undo = null; return; }
  if (a.type === 'next') { if (s === 0 && G.phase === 'over') { E().nextHand(G); changed(); } return; }
  if (a.type === 'undo') return undoMove(s);
  const x = G.seats[s], human = x.kind === 'h' && !aiCtl(s);
  if (human && G.undo && G.undo.seat !== s) G.undo = null; // another real player moved: no rewinding their turn
  let snap = null;
  if (human && x.slow && UNDOABLE[a.type]) { const { undo, ...rest } = G; snap = structuredClone(rest); }
  const err = E().act(G, s, a, Date.now());
  if (err) {
    if (s === me && mode !== 'guest') toast(err);
    else { G.err = G.err || {}; G.err[s] = { n: Date.now(), m: err }; }
  } else if (snap) G.undo = { seat: s, snap, discLen: snap.disc ? snap.disc.length : 0, label: undoLabel(a) };
  changed();
}
const UNDOABLE = { discard: 1, call: 1, nocall: 1, swap: 1, pass: 1 };
function undoLabel(a) {
  if (a.type === 'discard') return 'Undo discard (' + TN(a.tile) + ')';
  if (a.type === 'call') return 'Undo ' + ({ 3: 'pung', 4: 'kong', 5: 'quint', 6: 'sextet' }[a.n] || 'set') + ' call';
  if (a.type === 'nocall') return 'Undo pass';
  if (a.type === 'swap') return 'Undo joker swap';
  return 'Undo Charleston pass';
}
function undoMove(s) {
  const u = G.undo;
  if (!u || u.seat !== s || !G.seats[s].slow) {
    const m = 'There’s nothing to undo now: the next player has already discarded.';
    if (s === me && mode !== 'guest') toast(m); else { G.err = G.err || {}; G.err[s] = { n: Date.now(), m }; }
    return changed();
  }
  const seats = G.seats;
  G = u.snap; G.seats = seats; G.undo = null; G.sig = null; G.err = null;
  if (G.stage === 'claim' && G.claim) { G.claim.until = Date.now() + MJ.CLAIM_MS; G.claim.ext = false; }
  toastLog(`${seats[s].name} took back a move.`);
  changed();
}
function send(a) { if (mode === 'guest') guestSend(a); else doAct(me, a); }
function changed() {
  if (!G) return;
  const sig = [G.phase, G.stage, G.turn, G.disc ? G.disc.length : 0, G.handNo, G.ch ? G.ch.round : 0].join('|');
  if (sig !== G.sig) { G.sig = sig; G.stAt = Date.now(); }
  G.seats[0].slow = helper;
  if (G.phase === 'over') G.undo = null; // a finished hand is final (keeps stats honest)
  if (G.undo) { const u = G.undo; if (G.handNo !== u.snap.handNo || !G.seats[u.seat].slow || (G.disc || []).slice(u.discLen).some(d => d.s !== u.seat)) G.undo = null; }
  if (G.stage === 'claim' && G.claim && !G.claim.ext) {
    G.claim.ext = true;
    if (G.claim.elig.some(k => G.seats[k].kind === 'h' && G.seats[k].slow && !aiCtl(k))) G.claim.until = Math.max(G.claim.until, Date.now() + SLOW_CLAIM_MS);
  }
  applyView(pub(), priv(0), Date.now());
  broadcast();
  if (G.phase !== 'lobby') LS.set('mj.save', { mode, code: Net.code, G });
}
setInterval(() => {
  if (!G || mode === 'guest' || G.phase === 'lobby' || G.phase === 'over') return;
  const now = Date.now(), before = G.sig;
  let did = false;
  if (G.phase === 'charleston') {
    if (now - G.stAt > 600) for (let s = 0; s < 4; s++) if (aiCtl(s) && !G.ch.sel[s]) { E().act(G, s, E().aiAction(G, s), now); did = true; }
  } else if (G.stage === 'discard') {
    if (aiCtl(G.turn) && now - G.stAt > AI_DELAY) { const a = E().aiAction(G, G.turn); if (a) { E().act(G, G.turn, a, now); did = true; } }
  } else if (G.stage === 'claim') {
    if (now - G.stAt > CLAIM_AI_DELAY) {
      for (const s of G.claim.elig) if (aiCtl(s) && G.claim.resp[s] === undefined) { const a = E().aiAction(G, s); if (a) { E().act(G, s, a, now); did = true; } if (!G.claim) break; }
      if (G.claim) E().maybeResolve(G, now);
    }
  }
  if (did || G.sig !== before || [G.phase, G.stage, G.turn, G.disc.length, G.handNo, G.ch ? G.ch.round : 0].join('|') !== before) changed();
}, 200);

// ---------- screens ----------
function showLobby() { $('startScr').classList.remove('hide'); $('gameScr').classList.add('hide'); $('startCard').classList.add('hide'); $('lobbyCard').classList.remove('hide'); }
function showGame() { $('startScr').classList.add('hide'); $('gameScr').classList.remove('hide'); }
function showStart() { $('startScr').classList.remove('hide'); $('gameScr').classList.add('hide'); $('startCard').classList.remove('hide'); $('lobbyCard').classList.add('hide'); }

function renderLobbyHost() {
  $('lobT').textContent = `Your ${GAME_NAME[G.variant === 'hk' ? 'hk' : 'am']} table is open`;
  $('lobS').textContent = HOSTED ? 'Send friends the invite link, or have them open this site, enter the code and press Join.' : 'Share this page with your friends (they need to be signed in). They enter this code and press Join.';
  $('lobCopy').classList.toggle('hide', !HOSTED);
  $('lobCode').textContent = Net.code;
  $('lobSeats').innerHTML = G.seats.map((x, i) => `<div class="seat"><b>${esc(x.kind === 'ai' ? x.name : x.open && !x.peer ? 'Waiting for a friend…' : x.name)}</b><span>${i === 0 ? 'You · host' : x.kind === 'ai' ? 'Computer' : x.peer ? 'Joined' : 'Open'}</span></div>`).join('');
  const waiting = G.seats.some(x => x.kind === 'h' && !x.peer);
  $('lobStart').disabled = waiting;
  $('lobStart').textContent = waiting ? 'Waiting for players' : 'Start game';
  $('lobBtns').classList.remove('hide');
  $('lobFill').classList.toggle('hide', !waiting);
  $('lobNote').textContent = 'Keep this page open while you play: the game runs from your browser.';
}
function renderLobbyGuest(msg) {
  if (mode !== 'guest') return;
  $('lobT').textContent = 'Joining ' + Net.code;
  $('lobCode').textContent = Net.code;
  $('lobBtns').classList.add('hide');
  if (V && V.ph === 'lobby') {
    $('lobS').textContent = (me >= 0 ? 'You have a seat. Waiting for the host to start.' : 'The table is full, so you are watching.') + ` This table plays ${GAME_NAME[isHK(V) ? 'hk' : 'am']} rules.`;
    $('lobSeats').innerHTML = V.se.map((x, i) => `<div class="seat"><b>${esc(x.k === 'ai' ? x.n : x.o && !x.p ? 'Waiting for a friend…' : x.n)}</b><span>${i === me ? 'You' : i === 0 ? 'Host' : x.k === 'ai' ? 'Computer' : x.p ? 'Joined' : 'Open'}</span></div>`).join('');
  } else { $('lobS').textContent = msg || 'Looking for the host…'; $('lobSeats').innerHTML = ''; }
  $('lobNote').textContent = '';
}
$('lobStart').addEventListener('click', () => { if (G.seats.some(x => x.kind === 'h' && !x.peer)) return; E().startHand(G); changed(); showGame(); });
$('lobFill').addEventListener('click', () => {
  let c = G.seats.filter(x => x.kind === 'ai').length;
  for (const x of G.seats) if (x.kind === 'h' && !x.peer) Object.assign(x, { kind: 'ai', name: COMP[c++] || 'Computer', open: false });
  E().startHand(G); changed(); showGame();
});
function leave() {
  if (Net.r) { try { Net.r.leave(); } catch (e) {} Net.r = null; }
  mode = null; G = null; V = null; lastHostObj = null; Net.hostPeer = null;
  showStart();
}
$('lobLeave').addEventListener('click', leave);
let leaveArm = 0;
$('leaveBtn').addEventListener('click', () => {
  if (Date.now() - leaveArm < 3000) { if (mode !== 'guest' && G && G.phase === 'over') LS.del('mj.save'); leave(); return; }
  leaveArm = Date.now(); toast(mode === 'host' ? 'Press Leave again to close the table for everyone.' : 'Press Leave again to leave the table.');
});
$('cardBtn').addEventListener('click', () => $('cardWrap').scrollIntoView({ behavior: 'smooth' }));

// ---------- game render ----------
const wind = (v, s) => MJ.SEAT_WIND[(s - v.dl + 4) % 4];
function pseudoG(v) {
  const hands = []; hands[v.me] = v.hand;
  return { dead: v.se.map(x => x.d), hands, exps: v.se.map(x => (x.x || []).map(tl => ({ t: tl.find(y => y !== 'J') || 'J', tiles: tl }))) };
}
function renderGame() {
  const v = V; if (!v || v.ph === 'lobby') return;
  const seatMe = v.me >= 0 ? v.me : 0;
  $('cCode').textContent = v.code ? 'Table ' + v.code : 'Solo game';
  $('cCode').classList.toggle('hide', false);
  $('cHand').textContent = `${isHK(v) ? 'Chinese' : 'American'} · Hand ${v.hn}${isHK(v) && v.rw ? ' · ' + ({ E: 'East', S: 'South', W: 'West', N: 'North' })[v.rw] + ' round' : ''}`;
  $('cardBtn').textContent = isHK(v) ? 'Scoring' : 'Card';
  $('cWall').textContent = `${v.wl} tiles in wall`;
  // opponents: left, across, right
  $('opps').innerHTML = [3, 2, 1].map(k => {
    const s = (seatMe + k) % 4, x = v.se[s];
    const tags = [];
    if (v.ph === 'play' && v.tn === s && v.sg === 'discard') tags.push('<span class="tag gold">Their turn</span>');
    if (v.ph === 'charleston') tags.push(x.ps ? '<span class="tag">Passed</span>' : '<span class="tag">Choosing</span>');
    if (x.d) tags.push('<span class="tag red">Dead hand</span>');
    if (x.k === 'h' && !x.on) tags.push(`<span class="tag red">${x.ai ? 'Offline · computer playing' : 'Offline'}</span>`);
    const reveal = v.ph === 'over' && v.rs && v.rs.w === s;
    return `<div class="op ${v.tn === s && v.ph === 'play' ? 'turn' : ''}">
      <div class="oph"><b>${esc(x.n)}</b><span class="w">${wind(v, s)}${x.k === 'ai' ? ' · computer' : ''}</span><span class="s">${v.sc[s]} pts</span></div>
      ${tags.length ? `<div class="row" style="gap:4px">${tags.join('')}</div>` : ''}
      ${reveal ? `<div class="exr"><span class="ex">${v.rs.tiles.map(t => tile(t, 'sm')).join('')}</span></div>` : `<div class="backs" aria-label="${x.c} tiles">${'<i class="bk"></i>'.repeat(x.c)}</div>`}
      ${x.x.length ? `<div class="exr">${x.x.map(e => `<span class="ex">${e.map(t => tile(t, 'sm')).join('')}</span>`).join('')}</div>` : ''}
      ${v.bn && v.bn[s] && v.bn[s].length ? `<div class="exr"><span class="ex bonus" title="Flowers and seasons">${v.bn[s].map(t => tile(t, 'sm')).join('')}</span></div>` : ''}
    </div>`;
  }).join('');
  // discards
  $('pool').innerHTML = v.disc.length ? v.disc.map((d, i) => tile(d.t, 'sm' + (i === v.disc.length - 1 ? ' last' : ''))).join('') : '<span style="color:#b9d3cb;font-size:14px">Discards land here.</span>';
  renderPrompt(v);
  renderMe(v);
  $('sco').innerHTML = v.se.map((x, i) => `<div><span>${esc(x.n)}${i === v.me ? ' (you)' : ''} · ${wind(v, i)}</span><span>${v.sc[i]}</span></div>`).join('');
  $('lg').innerHTML = v.lg.map(l => `<li>${esc(l)}</li>`).join('');
  renderCard();
}
const SETN = { 3: 'Call pung', 4: 'Call kong', 5: 'Call quint', 6: 'Call sextet' };
const callBtn = (n, tn) => `<button class="pri" data-a="call" data-n="${n}" data-tip="Take the ${tn} and lay it face up with ${n - 1} matching tiles or jokers from your rack (${n} in all). Then you discard.">${SETN[n]}</button>`;
const hkCallBtn = (o, tn) => `<button class="pri" data-a="call" data-kind="${o.kind}" data-tiles="${o.tiles.join(',')}" data-tip="${o.kind === 'chow' ? `Take the ${tn} to make the run ${o.label.replace('Chow ', '')}. Then you discard.` : o.kind === 'pung' ? `Take the ${tn} to make 3 of a kind. Then you discard.` : `Take the ${tn} to make 4 of a kind; you draw an extra tile, then discard.`}">Call ${esc(o.label.toLowerCase())}</button>`;
const passBtn = tn => `<button data-a="nocall" data-tip="Let the ${tn} go. Play moves on to the next player.">Pass</button>`;
setInterval(() => { const el = document.querySelector('#prompt .secs'); if (el) { const l = Math.max(0, Math.ceil((+el.dataset.until - Date.now()) / 1000)); el.textContent = l + 's left'; } }, 250);
function renderPrompt(v) {
  const P = $('prompt'), pg = pseudoG(v), x = v.se;
  let html = '';
  if (v.hostGone && mode === 'guest') html = '<p>The host has left. Waiting for them to come back…</p>';
  else if (v.ph === 'charleston') {
    const dir = MJ.CH_DIRS[v.cr] || MJ.CH_DIRS[0];
    const done = v.me >= 0 && x[v.me].ps;
    html = `<p>Charleston ${v.cr + 1} of 3: ${done ? 'waiting for the others…' : `choose 3 tiles to pass ${dir.name}`}</p>`;
  } else if (v.ph === 'play') {
    const last = v.disc[v.disc.length - 1];
    if (v.sg === 'claim' && v.cl) {
      const mineDiscard = v.cl.f === v.me;
      const hk = isHK(v);
      const canMJ = v.me >= 0 && !mineDiscard && !x[v.me].d && (hk ? HK.canWinWith(pg, v.me, v.cl.t) : MJ.canWinWith(pg, v.me, v.cl.t));
      const hkOpts = hk && v.me >= 0 && !mineDiscard ? HK.callOptions(pg, v.me, v.cl.t, v.cl.f) : [];
      const sizes = hk ? hkOpts : v.me >= 0 && !mineDiscard ? MJ.callSizes(pg, v.me, v.cl.t) : [];
      const callBtns = () => hk ? hkOpts.map(o => hkCallBtn(o, TN(v.cl.t))).join('') : sizes.map(n => callBtn(n, TN(v.cl.t))).join('');
      const left = Math.max(0, v.clUntil - Date.now());
      const iAnswered = answered === v.disc.length;
      const tn = TN(v.cl.t);
      const ask = confirmAsk && confirmAsk.at === v.disc.length ? confirmAsk : null;
      if (iAnswered || (!canMJ && !sizes.length)) html = `<p>${esc(x[v.cl.f].n)} discarded ${tn}. Waiting for calls…</p>`;
      else if (canMJ) {
        html = `<p class="win">${tn} completes your hand. You can win right now!</p>`;
        if (ask) html += `<p class="sure">Are you sure? ${ask.kind === 'pass' ? 'Passing' : 'Calling a set'} gives up this win.</p>
          <button class="gold big" data-a="cmj" data-tip="Take this tile and win the hand.">Mah Jongg!</button>
          <button data-a="${ask.kind === 'pass' ? 'nocall' : 'call'}" data-n="${ask.n || ''}" data-kind="${esc(ask.ck || '')}" data-tiles="${esc(ask.ct || '')}" data-ok="1" data-tip="Give up the win and carry on.">${ask.kind === 'pass' ? 'Pass anyway' : 'Call it anyway'}</button>`;
        else html += `<button class="gold big" data-a="cmj" data-tip="${hk ? 'Take this tile and win: with it you have 4 sets and a pair.' : 'Take this tile and win: with it your 14 tiles match a hand on the card.'}">Mah Jongg!</button>`
          + callBtns() + passBtn(tn);
      } else {
        html = `<p>${esc(x[v.cl.f].n)} discarded ${tn}. Want it?</p>` + callBtns() + passBtn(tn);
      }
      if (!iAnswered && helper && (canMJ || sizes.length)) html += hk
        ? `<div class="why">${canMJ ? '<b>Mah Jongg</b> wins the hand with this tile. ' : ''}${hkOpts.some(o => o.kind === 'chow') ? `<b>Chow</b> takes the ${tn} to make a run of 3 in one suit (only from the player on your left). ` : ''}${hkOpts.some(o => o.kind === 'pung') ? `<b>Pung</b> takes it to make 3 of a kind. ` : ''}${hkOpts.some(o => o.kind === 'kong') ? `<b>Kong</b> makes 4 of a kind and gives you an extra tile. ` : ''}Called sets go face up, then you discard. <b>Pass</b> lets the tile go.</div>`
        : `<div class="why">${canMJ ? '<b>Mah Jongg</b> wins the hand with this tile. ' : ''}${sizes.map(n => `<b>${SETN[n]}</b> takes the ${tn} and lays it face up with ${n - 1} of your matching tiles or jokers; then you discard. `).join('')}<b>Pass</b> lets the tile go.</div>`;
      html += `<div class="timer"><i style="animation-duration:${left}ms"></i></div><span class="secs" data-until="${v.clUntil}"></span>`;
    } else if (v.tn === v.me) html = `<p>Your turn: ${v.drawn ? `you drew ${TN(v.drawn)}. ` : ''}Pick a tile to discard.</p>`;
    else html = `<p>${esc(x[v.tn].n)} is thinking${last ? ` · last discard ${TN(last.t)}` : ''}…</p>`;
  } else if (v.ph === 'over' && v.rs) {
    const r = v.rs;
    if (r.wall) html = `<div class="res" style="flex:1"><h3>Wall game</h3><p style="margin:0">The tiles ran out before anyone won. No points change hands.</p>${nextBtn()}</div>`;
    else if (r.hk) {
      const k = r.hk;
      html = `<div class="res" style="flex:1"><h3>${r.w === v.me ? 'Mah Jongg! You win.' : esc(x[r.w].n) + ' wins'}</h3>
        <p style="margin:0"><b>${esc(k.title)}</b> · ${k.faan} faan · worth ${k.points}${r.from === null ? ', self-drawn so everyone pays double' : `, on ${esc(x[r.from].n)}'s discard (they pay double)`}.</p>
        <div class="lay" aria-label="Winning hand: 4 sets and a pair">${(r.groups || []).map(g => `<div class="grp"><span class="lab">${esc(g.l)}${g.e ? '<em>called</em>' : ''}</span><span class="ex">${g.t.map(t => tile(t, 'sm')).join('')}</span></div>`).join('')}</div>
        <div class="faanl"><b>How it scored</b>${k.items.length ? `<ul>${k.items.map(([n, f]) => `<li><span>${esc(n)}</span><span>${f} faan</span></li>`).join('')}</ul>` : '<p style="margin:4px 0 0">A plain winning hand ("chicken hand"): 0 faan.</p>'}</div>
        <div class="pays">${r.pay.map((p, i) => `<div>${esc(x[i].n)}<b>${p > 0 ? '+' : ''}${p}</b></div>`).join('')}</div>${nextBtn()}</div>`;
    } else {
      const h = MJ.CARD[r.hand];
      html = `<div class="res" style="flex:1"><h3>${r.w === v.me ? 'Mah Jongg! You win.' : esc(x[r.w].n) + ' wins'}</h3>
        <p style="margin:0">${esc(h.text)} · ${esc(h.note)} · worth ${h.val}${r.from === null ? ', self-drawn so everyone pays double' : `, on ${esc(x[r.from].n)}'s discard (they pay double)`}.</p>
        <div class="lay" aria-label="Winning tiles lined up with the card">${(r.groups || []).map(g => `<div class="grp"><span class="lab">${esc(g.l)}${g.e ? '<em>called</em>' : ''}</span><span class="ex">${g.t.map(t => tile(t, 'sm')).join('')}</span></div>`).join('')}</div>
        <p style="margin:0;font-size:14px;color:var(--mut)">Each group sits under its part of the card's pattern. Gold tiles are jokers standing in for the tile in that group.</p>
        <div class="pays">${r.pay.map((p, i) => `<div>${esc(x[i].n)}<b>${p > 0 ? '+' : ''}${p}</b></div>`).join('')}</div>${nextBtn()}</div>`;
    }
  }
  P.innerHTML = html;
}
const leaveTip = () => mode === 'host' ? 'Close this table for everyone and go back to the start screen.' : 'Leave this table and go back to the start screen.';
const nextBtn = () => mode === 'guest'
  ? `<p style="margin:0;color:var(--mut);font-size:14px">The host deals the next hand.</p><div class="row"><button data-a="leave" data-tip="${leaveTip()}">Leave table</button></div>`
  : `<div class="row"><button class="pri" data-a="next" data-tip="Shuffle and deal a new hand. East moves on unless East won.">Deal next hand</button><button data-a="leave" data-tip="${leaveTip()}">${mode === 'host' ? 'Close table' : 'Leave table'}</button></div>`;

function renderMe(v) {
  const M = $('me');
  if (v.me < 0) { M.innerHTML = '<div class="meh"><b>You are watching</b><span class="w">The table is full.</span></div>'; return; }
  const x = v.se[v.me], pg = pseudoG(v);
  const myTurn = v.ph === 'play' && v.sg === 'discard' && v.tn === v.me;
  const ch = v.ph === 'charleston' && !x.ps;
  const got = v.got ? v.got.slice() : [];
  let drawnMarked = false;
  const tiles = v.hand.map((t, i) => {
    let cls = sel.includes(i) ? 'sel' : '';
    const gi = got.indexOf(t); if (gi >= 0) { got.splice(gi, 1); cls += ' new'; }
    else if (myTurn && !drawnMarked && v.drawn === t && v.hand.lastIndexOf(t) === i) { cls += ' new'; drawnMarked = true; }
    const clickable = myTurn || ch;
    return clickable ? `<button class="t ${cls} ${t === 'J' ? 'J' : ''}" data-i="${i}" aria-pressed="${sel.includes(i)}" title="${TN(t)}">${face(t)}</button>` : tile(t, cls);
  }).join('');
  let acts = '';
  if (ch) acts = `<button class="pri" data-a="pass" ${sel.length === 3 ? '' : 'disabled'} data-tip="Send the 3 selected tiles to the player ${(MJ.CH_DIRS[v.cr] || MJ.CH_DIRS[0]).name === 'across' ? 'across from you' : 'on your ' + (MJ.CH_DIRS[v.cr] || MJ.CH_DIRS[0]).name}. You get 3 back.">Pass ${sel.length}/3 ${(MJ.CH_DIRS[v.cr] || MJ.CH_DIRS[0]).name} →</button>${sel.length ? '<button data-a="clear">Clear</button>' : ''}`;
  if (myTurn) {
    const st = sel.length === 1 ? v.hand[sel[0]] : null;
    const hk = isHK(v);
    const win = !x.d && (hk ? HK.canWinWith(pg, v.me) : MJ.canWinWith(pg, v.me));
    if (win) acts += `<button class="gold big" data-a="mj" data-tip="${hk ? 'Declare a win: you have 4 sets and a pair.' : 'Declare a win: your 14 tiles match a hand on the card.'}">Mah Jongg!</button>`;
    if (hk) for (const k of HK.kongOptions(pg, v.me)) acts += `<button data-a="kong" data-t="${k.tile}" data-tip="Lay down 4 of a kind and draw a replacement tile.">${esc(k.label)}</button>`;
    const ask = confirmAsk && confirmAsk.kind === 'discard' && confirmAsk.at === v.disc.length;
    if (win && ask) acts += `<span class="sure">You already have Mah Jongg. Discarding gives it up.</span><button data-a="discard" data-ok="1" data-tip="Give up the win and discard anyway.">Discard anyway</button>`;
    else acts += `<button class="pri" data-a="discard" ${st && st !== 'J' ? '' : 'disabled'} data-tip="Put this tile in the middle. Another player may call it.">${st === 'J' ? 'Jokers can’t be discarded' : st ? 'Discard ' + TN(st) : 'Select a tile to discard'}</button>`;
    if (st && st !== 'J') {
      for (let o = 0; o < 4; o++) (v.se[o].x || []).forEach((e, idx) => {
        if (!acts.includes('data-a="swap"') && e.includes('J') && e.find(y => y !== 'J') === st) acts += `<button data-a="swap" data-o="${o}" data-x="${idx}" data-tip="Trade your ${TN(st)} for the joker in that face-up set. The joker comes to your rack.">Swap for ${o === v.me ? 'your' : esc(v.se[o].n) + '’s'} joker</button>`;
      });
    }
  }
  const myBonus = v.bn && v.bn[v.me] && v.bn[v.me].length ? `<div class="exr" aria-label="Your flowers and seasons"><span class="ex bonus">${v.bn[v.me].map(t => tile(t, 'sm')).join('')}</span><span class="fh" style="align-self:center;color:#b9d3cb">Flowers and seasons are set aside automatically; your own number scores a point.</span></div>` : '';
  M.innerHTML = `<div class="meh"><b>${esc(x.n)} (you)</b><span class="tag">${wind(v, v.me)}</span><span class="tag">${v.sc[v.me]} pts</span>${x.d ? '<span class="tag red">Dead hand: you can’t call or win this hand</span>' : ''}${helper && v.undo ? `<button class="hbtn ubtn" data-a="undo" data-tip="Take back your last move. Available until the next player discards.">↶ ${esc(v.undo)}</button>` : ''}${v.ph === 'charleston' || v.ph === 'play' ? `<button class="hbtn${helper && v.undo ? ' nml' : ''}" data-a="helper" aria-pressed="${helper}" data-tip="${helper ? 'Turn off hints and go back to the 8-second call timer.' : 'Show which hands your tiles are closest to, explain the buttons, and give you 25 seconds to call discards.'}">Helper ${helper ? 'on' : 'off'}</button>` : ''}</div>
    ${x.x.length ? `<div class="exr" aria-label="Your exposed sets">${x.x.map(e => `<span class="ex">${e.map(t => tile(t, 'sm')).join('')}</span>`).join('')}</div>` : ''}
    ${myBonus}
    <div class="hand" role="group" aria-label="Your tiles">${tiles}</div>
    ${acts ? `<div class="acts">${acts}</div>` : ''}
    ${helper && myTurn && isHK(v) ? `<div class="why">${HK.canWinWith(pg, v.me) ? '<b>Mah Jongg</b> declares your win. ' : ''}<b>Discard</b>: pick one tile you don't need and put it in the middle. Aim for 4 sets (3 of a kind, or 3 in a row in one suit) plus a pair. If you hold 4 of a kind, you can declare a <b>kong</b> for an extra tile.</div>` : ''}
    ${helper && myTurn && !isHK(v) ? `<div class="why">${MJ.canWinWith(pg, v.me) && !x.d ? '<b>Mah Jongg</b> declares your win. ' : ''}<b>Discard</b>: pick one tile you don't need and put it in the middle. Jokers can't be discarded. If you hold a tile that matches a joker in a face-up set, select it to get a <b>Swap</b> button.</div>` : ''}
    ${helper && ch ? '<div class="why"><b>Charleston</b>: tap 3 tiles you don’t want, then press Pass. Jokers can’t be passed. The helper below suggests good ones.</div>' : ''}
    ${helper ? (isHK(v) ? hkHelperHTML(v) : helperHTML(v)) : ''}`;
}
// ---------- Chinese (Hong Kong) helper ----------
function hkSeen(v) {
  const c = new Array(34).fill(0);
  for (const d of v.disc) { const i = HK.idx(d.t); if (i >= 0) c[i]++; }
  v.se.forEach((x, i) => { if (i !== v.me) (x.x || []).forEach(e => e.forEach(t => { const k = HK.idx(t); if (k >= 0) c[k]++; })); });
  return c;
}
let hkCache = { key: null, html: '' };
function hkHelperHTML(v) {
  if (v.ph !== 'play') return '';
  const key = v.key + '|' + v.disc.length + '|' + v.se.map(x => (x.x || []).length).join();
  if (hkCache.key === key) return hkCache.html;
  const exps = (v.se[v.me].x || []).map(tl => ({ tiles: tl }));
  const a = HK.advise(v.hand, exps, hkSeen(v));
  const away = a.shanten + 1;
  let main;
  if (a.shanten < 0) main = '<b>You have a winning hand.</b> Press Mah Jongg!';
  else if (a.discards.length) {
    main = `<b>${away === 1 ? '1 tile' : away + ' tiles'} from a winning hand</b> after a good discard.`;
  } else if (a.shanten === 0) main = '<b>You’re ready!</b> One more tile wins.';
  else main = `<b>${away} tiles from a winning hand.</b>`;
  const disc = a.discards.length ? `<div class="tip"><b>Good to discard:</b>${a.discards.map(d => tile(d.t, 'sm')).join('')}<span style="color:#b9d3cb">${a.discards[0].sh === 0 ? 'any of these leaves you one tile from winning.' : 'these keep the most useful tiles coming.'}</span></div>` : '';
  const waits = !a.discards.length && a.waits.length ? `<div class="tip"><b>${a.shanten === 0 ? 'Winning tiles:' : 'Tiles that help:'}</b>${a.waits.slice(0, 10).map(w => tile(w.t, 'sm')).join('')}<span style="color:#b9d3cb">${a.waits.reduce((n, w) => n + w.left, 0)} still unseen.</span></div>` : '';
  // scoring ideas from what's in the rack
  const all = v.hand.concat(...exps.map(e => e.tiles));
  const ideas = [];
  const suitCount = { b: 0, c: 0, d: 0 }; let honors = 0;
  for (const t of all) { if (/^[bcd]/.test(t)) suitCount[t[0]]++; else if (HK.idx(t) >= 0) honors++; }
  const [topSuit, topN] = Object.entries(suitCount).sort((p, q) => q[1] - p[1])[0];
  const otherSuits = Object.values(suitCount).reduce((p, q) => p + q, 0) - topN;
  if (otherSuits <= 3 && topN >= 7) ideas.push(otherSuits === 0 && honors === 0 ? `Pure one suit (${({ b: 'Bams', c: 'Craks', d: 'Dots' })[topSuit]}): 7 faan` : `Mixed one suit (${({ b: 'Bams', c: 'Craks', d: 'Dots' })[topSuit]} plus honors): 3 faan, if you drop the other suits`);
  const cnt = {}; for (const t of v.hand) cnt[t] = (cnt[t] || 0) + 1;
  const pairsUp = Object.values(cnt).filter(n => n >= 2).length + exps.filter(e => e.tiles[0] === e.tiles[1]).length;
  if (pairsUp >= 4) ideas.push('All pungs (3 of a kind only): 3 faan');
  const seatW = HK.seatWindOf({ dealer: v.dl }, v.me), roundW = v.rw;
  for (const [t, why] of [['R', 'Red Dragon'], ['G', 'Green Dragon'], ['0', 'White Dragon'], [seatW, 'your seat wind'], [roundW, 'the round wind']]) if (t && (cnt[t] || 0) >= 2) ideas.push(`A pung of ${why} (${TN(t)}): 1 faan`);
  const ideaHTML = ideas.length ? `<div class="tip"><b>Scoring chances:</b><span style="color:#b9d3cb">${esc([...new Set(ideas)].slice(0, 3).join(' · '))}</span></div>` : '';
  const html = `<div class="help" aria-label="Helper"><div class="hh"><b>Helper</b><span>${main}</span></div>${disc}${waits}${ideaHTML}</div>`;
  hkCache = { key, html };
  return html;
}
// ---------- beginner helper (this player only, computed on this device) ----------
function myExps(v) { return (v.se[v.me].x || []).map(tl => ({ t: tl.find(y => y !== 'J') || 'J', tiles: tl })); }
function visible(v) { const o = {}; for (const d of v.disc) o[d.t] = (o[d.t] || 0) + 1; v.se.forEach((x, i) => { if (i !== v.me) (x.x || []).forEach(e => e.forEach(t => { if (t !== 'J') o[t] = (o[t] || 0) + 1; })); }); return o; }
let helpCache = { key: null, res: null };
function suggestions(v) {
  const selTiles = sel.map(i => v.hand[i]).filter(t => t && t !== 'J');
  const key = v.key + '|' + pinned + '|' + selTiles.join(',') + '|' + v.se.map(x => (x.x || []).map(e => e.join('')).join('/')).join(';');
  if (helpCache.key === key) return helpCache.res;
  const exps = myExps(v), vis = visible(v);
  const all = MJ.closestHands(v.hand, exps, vis, 21);
  const withPlan = r => ({ r, p: MJ.plan(r.inst, v.hand, exps) });
  let plans;
  if (pinned !== null) {
    const p = all.find(r => r.inst.hand.id === pinned);
    const pin = p ? withPlan(p) : pinnedFallback(v, exps);
    plans = [pin, ...all.filter(r => r.inst.hand.id !== pinned).slice(0, 2).map(withPlan)].filter(Boolean);
  } else plans = all.slice(0, 3).map(withPlan);
  // tiles the leading (still possible) hand doesn't use, preferring ones no suggested hand uses
  const leadPlan = plans.find(x => !x.blocked);
  const lead = leadPlan ? leadPlan.p.leftover.filter(t => t !== 'J') : [];
  const unusedBy = t => plans.filter(x => x.p.leftover.includes(t)).length;
  const spare = [...new Set(lead)].sort((a, b) => unusedBy(b) - unusedBy(a));
  // selected tiles that none of the shown hands use: suggest a hand that does use them
  let alt = null;
  const count = (arr, t) => arr.reduce((n, x) => n + (x === t), 0);
  const uses = (p, t) => count(p.leftover, t) < count(v.hand, t);
  const unused = [...new Set(selTiles)].filter(t => plans.every(x => !uses(x.p, t)));
  if (unused.length) {
    const shown = new Set(plans.map(x => x.r.inst.hand.id));
    for (const r of MJ.ranked(v.hand, exps, vis, 800)) {
      if (shown.has(r.inst.hand.id)) continue;
      const p = MJ.plan(r.inst, v.hand, exps);
      if (unused.every(t => uses(p, t))) { alt = { r, p, keep: unused }; break; }
    }
    if (!alt) alt = { none: true, keep: unused };
  }
  const res = { plans, spare, alt };
  helpCache = { key, res };
  return res;
}
// The pinned hand stays on screen even when it can no longer be completed, with the reason.
function pinnedFallback(v, exps) {
  const insts = MJ.INSTANCES.filter(i => i.hand.id === pinned);
  if (!insts.length) return null;
  let best = null;
  for (const inst of insts) { const p = MJ.plan(inst, v.hand, exps); if (!best || p.missing < best.p.missing) best = { r: { inst, d: Infinity }, p }; }
  const h = insts[0].hand;
  best.blocked = h.conc && exps.length ? 'It’s a concealed hand and you’ve called a set, so it can’t be completed now.'
    : !insts.some(i => MJ.expFits(i, exps)) ? 'Your face-up sets don’t fit this hand, so it can’t be completed now.'
    : 'The tiles it still needs have all been thrown or called, so it can’t be completed now.';
  return best;
}
function sugCard({ r, p, blocked }, extraNote = '', cls = '') {
  const h = r.inst.hand, d = p.missing;
  return `<button class="sug ${pinned === h.id ? 'pin' : ''} ${blocked ? 'blk' : ''} ${cls}" data-pin="${h.id}" aria-pressed="${pinned === h.id}">
      ${extraNote}
      <span class="top"><b>${esc(h.text)}</b><span class="nt">${h.conc ? 'C' : 'X'}${h.val}</span><span class="aw">${blocked ? 'Can’t be made now' : d === 0 ? 'Ready!' : `Need ${d} more`}</span></span>
      <span class="nt">${esc(h.note)}${h.conc ? ' · keep it concealed: don’t call discards' : ''}${pinned === h.id ? ' · pinned (tap to unpin)' : ''}</span>
      ${blocked ? `<span class="bw">${esc(blocked)}</span>` : ''}
      <span class="lay">${p.groups.map(g => `<span class="grp"><span class="lab">${esc(g.spec)}</span><span class="ex">${g.slots.map(sl => sl.s === 'joker' ? tile('J', 'sm') : tile(sl.t, 'sm' + (sl.s === 'miss' ? ' miss' : ''))).join('')}</span></span>`).join('')}</span>
    </button>`;
}
function helperHTML(v) {
  if (v.ph !== 'charleston' && v.ph !== 'play') return '';
  if (v.se[v.me].d) return '<div class="help"><div class="hh"><b>Helper</b><span>Your hand is dead this round, so no hand can be completed. Discard freely and watch the others.</span></div></div>';
  const { plans, spare, alt } = suggestions(v);
  if (!plans.length) return '<div class="help"><div class="hh"><b>Helper</b><span>None of the card’s hands can still be made with these tiles and exposures.</span></div></div>';
  const ch = v.ph === 'charleston';
  const names = ts => ts.map(t => TN(t)).join(' and ');
  let cards = plans.map(x => sugCard(x)).join('');
  if (alt && !alt.none) cards += sugCard(alt, `<span class="kp">If you keep ${esc(names(alt.keep))}:</span>`, 'alt');
  const altNone = alt && alt.none ? `<div class="tip"><span style="color:#b9d3cb">No hand on the card can use ${esc(names(alt.keep))} with the rest of your tiles, so ${alt.keep.length > 1 ? 'they’re' : 'it’s'} safe to ${ch ? 'pass' : 'discard'}.</span></div>` : '';
  const show = spare.slice(0, ch ? 3 : 4);
  const tipLabel = ch ? 'Good tiles to pass:' : 'Good to discard:';
  const anyPossible = plans.some(x => !x.blocked);
  const tip = !anyPossible ? `<div class="tip"><span style="color:#b9d3cb">No hand on the card fits your face-up sets any more, so any tile is fine to ${ch ? 'pass' : 'discard'}.</span></div>`
    : show.length ? `<div class="tip"><b>${tipLabel}</b>${show.map(t => tile(t, 'sm')).join('')}<span style="color:#b9d3cb">${ch ? 'they don’t fit the hands above.' : 'your top hand doesn’t use them.'}</span></div>`
    : `<div class="tip"><b>${tipLabel}</b><span style="color:#b9d3cb">every tile fits your top hand. Discard the one you’re least likely to complete.</span></div>`;
  return `<div class="help" aria-label="Helper">
    <div class="hh"><b>Hands to aim for</b><span>Faded tiles are the ones you still need. Tap a hand to pin it as your target. Tap a tile in your rack to see a hand that uses it.</span></div>
    <div class="sugs">${cards}</div>${altNone}${tip}</div>`;
}

// clicks on table
$('gameScr').addEventListener('click', e => {
  const tb = e.target.closest('button.t[data-i]');
  if (tb && V) {
    const i = +tb.dataset.i, myTurn = V.ph === 'play' && V.sg === 'discard' && V.tn === V.me;
    if (V.ph === 'charleston') {
      if (V.hand[i] === 'J') return toast('Jokers can’t be passed in the Charleston.');
      sel = sel.includes(i) ? sel.filter(k => k !== i) : sel.length < 3 ? sel.concat(i) : sel;
    } else if (myTurn) {
      if (sel[0] === i && V.hand[i] !== 'J' && e.detail >= 2) { send({ type: 'discard', tile: V.hand[i] }); sel = []; return; }
      sel = sel[0] === i ? [] : [i];
    }
    renderMe(V); return;
  }
  const pb = e.target.closest('button[data-pin]');
  if (pb && V) { const id = +pb.dataset.pin; pinned = pinned === id ? null : id; renderMe(V); renderCard(); return; }
  const b = e.target.closest('button[data-a]'); if (!b || !V) return;
  const a = b.dataset.a;
  const wins = () => { const pg = pseudoG(V), W = isHK(V) ? HK : MJ; return V.me >= 0 && !V.se[V.me].d && (V.sg === 'claim' && V.cl ? W.canWinWith(pg, V.me, V.cl.t) : W.canWinWith(pg, V.me)); };
  if (!b.dataset.ok && (a === 'nocall' || a === 'call' || (a === 'discard' && V.tn === V.me)) && wins()) {
    confirmAsk = { kind: a === 'nocall' ? 'pass' : a, n: +b.dataset.n || 0, ck: b.dataset.kind || '', ct: b.dataset.tiles || '', at: V.disc.length };
    renderPrompt(V); renderMe(V); return;
  }
  confirmAsk = null;
  if (a === 'undo') { answered = null; sel = []; send({ type: 'undo' }); return; }
  if (a === 'helper') { helper = !helper; LS.set('mj.helper', helper); if (mode === 'guest') guestSend({ type: 'pref', slow: helper }); else if (G) changed(); renderMe(V); renderCard(); }
  else if (a === 'clear') { sel = []; renderMe(V); }
  else if (a === 'pass') { send({ type: 'pass', tiles: sel.map(i => V.hand[i]) }); sel = []; }
  else if (a === 'discard') { send({ type: 'discard', tile: V.hand[sel[0]] }); sel = []; }
  else if (a === 'mj') send({ type: 'mj' });
  else if (a === 'swap') { send({ type: 'swap', tile: V.hand[sel[0]], owner: +b.dataset.o, idx: +b.dataset.x }); sel = []; }
  else if (a === 'cmj') { answered = V.disc.length; send({ type: 'mj' }); renderPrompt(V); }
  else if (a === 'call') { answered = V.disc.length; send(isHK(V) ? { type: 'call', kind: b.dataset.kind, tiles: (b.dataset.tiles || '').split(',').filter(Boolean) } : { type: 'call', n: +b.dataset.n }); renderPrompt(V); }
  else if (a === 'kong') { sel = []; send({ type: 'kong', tile: b.dataset.t }); }
  else if (a === 'nocall') { answered = V.disc.length; send({ type: 'nocall' }); renderPrompt(V); }
  else if (a === 'next') { if (mode !== 'guest') doAct(0, { type: 'next' }); }
  else if (a === 'leave') { if (mode !== 'guest' && G && G.phase === 'over') LS.del('mj.save'); if (mode === 'host') { if (Date.now() - leaveArm < 3000) { leave(); } else { leaveArm = Date.now(); toast('Press Close table again to end the table for everyone.'); } } else leave(); }
});

// ---------- card panel ----------
function renderCard() {
  if (V && isHK(V)) {
    $('cardWrap').querySelector('h3').textContent = 'Hong Kong scoring (faan)';
    $('cardHint').textContent = 'Win with 4 sets (3 of a kind or 3 in a row in one suit) plus a pair. No minimum: special hands just score more.';
    $('card').innerHTML = `<div class="cat">Patterns</div>${HK.SCORING.map(([n, f]) => `<div class="hd"><span class="p" style="white-space:normal;letter-spacing:0;font-family:Inter,sans-serif">${esc(n)}</span><span class="v">${f === HK.LIMIT ? 'Limit' : f}</span></div>`).join('')}
      <div class="cat">Points by faan</div><div class="hd"><span class="p" style="white-space:normal;letter-spacing:0;font-family:Inter,sans-serif">${HK.POINTS.map((p, i) => `${i}${i === HK.LIMIT ? '+' : ''} faan = ${p}`).join(' · ')}</span></div>
      <p class="hint" style="margin-top:12px">Chow (a run of 3) only from the player on your left; pung, kong or a winning tile from anyone. A win beats a pung or kong, which beats a chow. Flowers and seasons are set aside when drawn and replaced; your own number (East 1, South 2, West 3, North 4) scores 1 faan. The winner collects the points from each player; the discarder pays double, and everyone pays double on a self-drawn win. Limit hands score ${HK.LIMIT} faan.</p>`;
    return;
  }
  { const h3 = $('cardWrap').querySelector('h3'); if (h3) h3.textContent = 'Beginner Mahjong Practice Card'; }
  let near = new Map();
  const on = helper && V && V.me >= 0 && V.hand.length && (V.ph === 'play' || V.ph === 'charleston') && !V.se[V.me].d;
  if (on) for (const { r } of suggestions(V).plans) near.set(r.inst.hand.id, r.d);
  $('cardHint').textContent = on ? 'Highlighted: the hands you’re closest to.' : 'Turn on Helper beside your rack to highlight the hands you’re closest to.';
  let cat = '', html = '';
  for (const h of MJ.CARD) {
    if (h.cat !== cat) { cat = h.cat; html += `<div class="cat">${esc(cat)}</div>`; }
    const d = near.get(h.id);
    html += `<div class="hd ${d !== undefined ? 'near' : ''}"><span class="p">${esc(h.text)}</span><span class="v">${h.conc ? 'C' : 'X'}${h.val}</span>
      <span class="n">${esc(h.note)}${h.conc ? ' · concealed' : ''}${d !== undefined ? ` · <span class="aw">${d === 0 ? 'ready' : 'need ' + d + ' more'}</span>` : ''}${h.adj ? `<br><span class="a">Adjusted to 14 tiles: ${esc(h.adj)}</span>` : ''}</span></div>`;
  }
  html += '<p class="hint" style="margin-top:12px">0 = White Dragon (Soap), R = Red Dragon, G = Green Dragon. D = any dragon; "matching" means Green with Bams, Red with Craks, Soap with Dots. "In a row" hands can start on any number that fits. Jokers fill pungs and bigger sets, never pairs or singles. X hands pay the value from each player (discarder or self-draw pays double); C hands are concealed.</p>'
    + '<p class="hint disc">This practice card was written for Beginner Mahjong. It is not the National Mah Jongg League card or any other organization’s card, and Beginner Mahjong is not affiliated with or endorsed by them. For league or tournament play, use the card your group plays with.</p>';
  $('card').innerHTML = html;
}
renderCard();
}
