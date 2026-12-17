// Player stats: saves each finished hand for the signed-in player, shows a running
// summary of the current table, and draws the Stats page.
{
  const $ = id => document.getElementById(id);
  const sb = window.MJ_SB;
  const A = () => window.MJ_AUTH;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const signed = n => (n > 0 ? '+' : '') + n;

  // ---------- saving finished hands ----------
  const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const saved = new Set(LS.get('mj.saved') || []);
  const tallies = LS.get('mj.tallies') || {};   // sid -> { hands, wins, net, vsHumans, at }
  let lastSid = LS.get('mj.lastSid');
  const inFlight = new Set();

  function rowFor(v) {
    const r = v.rs, me = v.me;
    const vsHumans = v.se.some((x, i) => i !== me && x.k === 'h');
    const variant = v.vr === 'hk' ? 'hongkong' : 'american';
    if (r.wall) return { session_id: v.sid, hand_no: v.hn, vs_humans: vsHumans, outcome: 'wall', points: 0, variant, card_year: variant === 'american' ? MJ.CARD_VERSION : 0 };
    const win = r.w === me;
    const row = {
      session_id: v.sid, hand_no: v.hn, vs_humans: vsHumans, outcome: win ? 'win' : 'loss',
      points: Math.max(-1000, Math.min(1000, Number(r.pay && r.pay[me]) || 0)),
      self_drawn: win && r.from === null, fed_winner: r.from === me,
      used_helper: !!LS.get('mj.helper'),
      card_year: variant === 'american' ? MJ.CARD_VERSION : 0, variant,
    };
    if (win && r.hk) {
      const k = r.hk;
      Object.assign(row, { hand_id: Math.min(10, k.faan), hand_text: (k.title + ' (' + k.faan + ' faan)').slice(0, 40), hand_value: Math.min(500, k.points), jokerless: false });
    } else if (win) {
      const h = MJ.CARD[r.hand];
      const tiles = [].concat(r.tiles || [], ...(r.exps || []));
      Object.assign(row, { hand_id: r.hand, hand_text: h ? h.text : null, hand_value: h ? h.val : 0, jokerless: !tiles.includes('J') });
    }
    return row;
  }

  async function record(v) {
    const key = v.sid + ':' + v.hn;
    if (saved.has(key) || inFlight.has(key)) return;
    const u = A() && A().user(); if (!u) return;
    inFlight.add(key);
    const row = rowFor(v);
    const { error } = await sb.from('mj_hand_results').insert(row);
    inFlight.delete(key);
    if (error && error.code !== '23505') return; // try again on the next screen update
    saved.add(key); LS.set('mj.saved', [...saved].slice(-400));
    const t = tallies[v.sid] || { hands: 0, wins: 0, net: 0, vsHumans: row.vs_humans, at: Date.now() };
    if (!error) { t.hands++; if (row.outcome === 'win') t.wins++; t.net += row.points; }
    t.vsHumans = t.vsHumans || row.vs_humans; tallies[v.sid] = t;
    const keep = Object.entries(tallies).sort((a, b) => b[1].at - a[1].at).slice(0, 20); for (const k of Object.keys(tallies)) if (!keep.find(e => e[0] === k)) delete tallies[k];
    LS.set('mj.tallies', tallies); lastSid = v.sid; LS.set('mj.lastSid', lastSid);
    showSummary(v); showLastTable();
  }

  const summaryText = t => `${t.hands} hand${t.hands === 1 ? '' : 's'} · ${t.wins} won · ${signed(t.net)} points`;
  function showSummary(v) {
    const res = document.querySelector('#prompt .res'); if (!res) return;
    const t = tallies[v.sid]; if (!t) return;
    let p = res.querySelector('.tsum');
    if (!p) { p = document.createElement('p'); p.className = 'tsum'; const pays = res.querySelector('.pays'); res.insertBefore(p, pays ? pays.nextSibling : null); }
    p.textContent = 'This table so far: ' + summaryText(t) + '. Saved to your stats.';
  }
  function showLastTable() {
    const el = $('lastTable'); if (!el) return;
    const t = lastSid && tallies[lastSid];
    el.classList.toggle('hide', !t);
    if (t) el.textContent = 'Last table: ' + summaryText(t) + '.';
  }
  showLastTable();

  // "Your stats" button in the end-of-hand result box
  function addStatsButton() {
    const res = document.querySelector('#prompt .res'); if (!res || res.querySelector('.statsBtn')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'statsBtn'; b.textContent = 'Your stats';
    b.dataset.tip = 'See your hands, wins and points. Back to the game returns you to this table.';
    const leave = res.querySelector('button[data-a=leave]'), next = res.querySelector('button[data-a=next]');
    if (leave) leave.parentElement.insertBefore(b, leave);
    else if (next) { next.parentElement.classList.add('row'); next.parentElement.appendChild(b); }
    else { const row = document.createElement('div'); row.className = 'row'; row.appendChild(b); res.appendChild(row); }
  }
  document.addEventListener('click', e => { if (e.target.closest('.statsBtn')) openStats(); });

  window.MJ_onView = v => {
    if (v && v.vr) window.MJ_lastVariant = v.vr;
    if (!sb || !v || v.ph !== 'over' || !v.rs || v.me < 0) return;
    if (A() && A().user()) addStatsButton();
    if (!UUID.test(String(v.sid || '')) || !(v.hn >= 1)) return;
    if (v.rs.wall !== true && !(v.rs.w >= 0 && v.rs.w <= 3)) return;
    showSummary(v);
    record(v);
  };

  // ---------- Stats page ----------
  let data = null, group = 'all', game = (LS.get('mj.variant') === 'hk') ? 'hongkong' : 'american';
  async function openStats(pick) {
    if (pick === 'american' || pick === 'hongkong') game = pick;
    else { const vv = window.MJ_lastVariant; if (vv) game = vv === 'hk' ? 'hongkong' : 'american'; }
    for (const b of $('stGame').children) b.setAttribute('aria-pressed', String(b.dataset.g === game));
    A().show('avStats');
    $('stBody').innerHTML = '<p class="sub">Loading…</p>'; $('stMsg').textContent = '';
    const { data: d, error } = await sb.rpc('mj_my_stats', { p_variant: game });
    if (error) { $('stBody').innerHTML = ''; $('stMsg').textContent = 'Couldn’t load your stats. Check your connection and try again.'; return; }
    data = d; draw();
  }
  function draw() {
    for (const b of $('stSeg').children) b.setAttribute('aria-pressed', String(b.dataset.k === group));
    const g = (data && data.groups && data.groups[group]) || null;
    const label = { all: 'any games', people: 'games with other people', computers: 'games against computers' }[group];
    if (!g || !g.hands) {
      $('stBody').innerHTML = `<p class="sub" style="text-align:left">No finished ${game === 'american' ? 'American' : 'Chinese'} hands in ${label} yet. Play a hand and your stats start here.</p>` + (game === 'american' ? cardHTML({}) : '') + recentHTML();
      return;
    }
    const rate = Math.round((g.wins / g.hands) * 100);
    const avg = Math.round((g.net / g.hands) * 10) / 10;
    const tile = (val, lab, cls = '') => `<div class="tile ${cls}"><b>${esc(val)}</b><span>${esc(lab)}</span></div>`;
    $('stBody').innerHTML = `
      <p class="headline">You’ve won <b>${esc(g.wins)} of ${esc(g.hands)}</b> hand${g.hands === 1 ? '' : 's'} played${group === 'all' ? '' : ' ' + ({ people: 'with other people', computers: 'against computers' })[group]}, across ${esc(g.tables)} table${g.tables === 1 ? '' : 's'}.</p>
      <div class="tiles">
        ${tile(g.hands, 'Hands played')}
        ${tile(g.wins, 'Hands won')}
        ${tile(rate + '%', 'Win rate')}
        ${tile(signed(g.net), 'Net points', g.net > 0 ? 'pos' : g.net < 0 ? 'neg' : '')}
        ${tile(signed(avg), 'Average points per hand', avg > 0 ? 'pos' : avg < 0 ? 'neg' : '')}
        ${tile(g.self_drawn, 'Self-drawn wins')}
        ${tile(g.fed, 'Winning tiles you threw')}
        ${tile(g.walls, 'Wall games')}
        ${tile(g.jokerless, 'Jokerless wins')}
        ${tile(g.tables, 'Tables played')}
      </div>
      <h3 class="st-h">Best hand</h3>
      <p style="margin:0 0 18px">${g.best ? `<b style="font-family:Sora,sans-serif;letter-spacing:.03em">${esc(g.best.hand_text)}</b> · worth ${esc(g.best.hand_value)} · ${esc(new Date(g.best.played_at).toLocaleDateString())}` : '<span style="color:var(--mut)">No wins yet.</span>'}</p>
      ${game === 'american' ? cardHTML(g.won || {}) : faanHTML(g.won || {})}
      ${recentHTML()}`;
  }
  function cardHTML(won) {
    const got = MJ.CARD.filter(h => won[h.id]).length;
    const list = MJ.CARD.filter(h => won[h.id]);
    return `<h3 class="st-h">Card collection</h3>
      <p class="fh" style="margin:0 0 8px">A goal to work toward: win with each of the ${MJ.CARD.length} different hands on the practice card. You’ve won with <b>${got}</b> of them so far.</p>
      <div class="prog" aria-hidden="true"><i style="width:${(got / MJ.CARD.length) * 100}%"></i></div>
      ${list.length ? `<div class="cardp">${list.map(h => `<div class="got"><span>${esc(h.text)}</span><span>✓ won ${won[h.id]}×</span></div>`).join('')}</div>` : ''}
      <details class="cardall"><summary>Show all ${MJ.CARD.length} practice card hands</summary>
        <div class="cardp">${MJ.CARD.map(h => `<div class="${won[h.id] ? 'got' : ''}"><span>${esc(h.text)}</span><span>${won[h.id] ? '✓ won ' + won[h.id] + '×' : 'not yet'}</span></div>`).join('')}</div>
      </details>`;
  }
  function faanHTML(won) {
    const rows = Object.entries(won).map(([f, n]) => [+f, n]).sort((a, b) => b[0] - a[0]);
    if (!rows.length) return '';
    return `<h3 class="st-h">Your wins by faan</h3><div class="cardp">${rows.map(([f, n]) => `<div class="got"><span>${f === 10 ? 'Limit hand (10 faan)' : f + ' faan'}</span><span>${n}×</span></div>`).join('')}</div>`;
  }
  function recentHTML() {
    const rows = (data && data.recent) || [];
    if (!rows.length) return '';
    return `<h3 class="st-h">Recent tables</h3>
      <div style="overflow-x:auto"><table class="rec"><thead><tr><th>Date</th><th>Players</th><th class="n">Hands</th><th class="n">Won</th><th class="n">Points</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${esc(new Date(r.started).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</td><td>${r.vs_humans ? 'With people' : 'Vs computers'}</td><td class="n">${esc(r.hands)}</td><td class="n">${esc(r.wins)}</td><td class="n">${esc(signed(r.net))}</td></tr>`).join('')}
      </tbody></table></div>`;
  }
  if (sb) {
    $('whoStats').addEventListener('click', () => openStats());
    $('pfStats').addEventListener('click', () => openStats());
    $('stBack').addEventListener('click', () => A().back());
    $('stProfile').addEventListener('click', () => $('whoProfile').click());
    $('stSeg').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b) { group = b.dataset.k; draw(); } });
    $('stGame').addEventListener('click', e => { const b = e.target.closest('button[data-g]'); if (b) openStats(b.dataset.g); });
  }
}
