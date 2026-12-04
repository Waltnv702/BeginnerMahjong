// ===== American Mahjong engine (pure logic, no DOM) =====
const MJ = (() => {
  const SUITS = ['b', 'c', 'd'];
  const DRAGON_FOR = { b: 'G', c: 'R', d: '0' };
  const WINDS = ['N', 'E', 'W', 'S'];
  const DRAGONS = ['R', 'G', '0'];
  const SEAT_WIND = ['East', 'South', 'West', 'North'];

  function buildWall() {
    const w = [];
    for (const s of SUITS) for (let v = 1; v <= 9; v++) for (let i = 0; i < 4; i++) w.push(s + v);
    for (const t of [...WINDS, ...DRAGONS]) for (let i = 0; i < 4; i++) w.push(t);
    for (let i = 0; i < 8; i++) w.push('F');
    for (let i = 0; i < 8; i++) w.push('J');
    return w;
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const ORDER = (() => {
    const o = {}; let i = 0;
    for (const s of SUITS) for (let v = 1; v <= 9; v++) o[s + v] = i++;
    for (const t of [...WINDS, 'R', 'G', '0', 'F', 'J']) o[t] = i++;
    return o;
  })();
  const sortTiles = a => a.slice().sort((x, y) => ORDER[x] - ORDER[y]);

  // ---------- The card (from the 2026 rules card supplied) ----------
  // Group notation: digits = numbers in a suit variable (trailing a–e),
  // 0 = White Dragon (Soap), D = dragon (matching the suit variable, or * = any),
  // F = Flower, N/E/W/S = winds, X with ? = any one wind.
  const H = (cat, text, note, val, groups, suits, o = {}) => ({ cat, text, note, val, groups, suits, ...o });
  const CARD = [
    H('2026', '222 000 2222 6666', 'Any 2 suits', 25, ['222a', '000', '2222b', '6666c'], [2]),
    H('2026', '2026 DDD 2222 DDD', 'Any 2 suits, matching dragons', 25, ['2026a', 'DDDa', '2222b', 'DDDb'], [2]),
    H('2026', 'FFF 2026 222 6666', 'Any 3 suits', 25, ['FFF', '2026a', '222b', '6666c'], [3]),
    H('2026', '22 00 222 666 NEWS', 'Any 2 suits', 30, ['22a', '00', '222b', '666c', 'NEWS'], [2]),
    H('2468', '222 444 6666 8888', '1 or 2 suits', 25, ['222a', '444b', '6666c', '8888d'], [1, 2]),
    H('2468', 'FF 2222 44 66 8888', 'Any 2 suits', 30, ['FF', '2222a', '44b', '66c', '8888d'], [2]),
    H('2468', 'EE 22 444 666 88 WW', 'East & West only', 30, ['EE', '22a', '444b', '666c', '88d', 'WW'], [1, 2, 3]),
    H('2468', 'FFF 22 44 666 8888', 'Any 1 suit', 25, ['FFF', '22a', '44a', '666a', '8888a'], [1]),
    H('13579', '11 333 555 777 999', '1 to 3 suits', 25, ['11a', '333b', '555c', '777d', '999e'], [1, 2, 3], { adj: 'Card prints 9999 (15 tiles)' }),
    H('13579', 'NN 111 333 5555 SS', 'North & South only', 25, ['NN', '111a', '333b', '5555c', 'SS'], [1, 2, 3]),
    H('13579', 'FFF 11 33 555 DDDD', 'Any 1 suit, matching dragon', 25, ['FFF', '11a', '33a', '555a', 'DDDDa'], [1]),
    H('369', 'FFF 333 6666 9999', '2 or 3 suits', 25, ['FFF', '333a', '6666b', '9999c'], [2, 3], { adj: 'Card prints 333 666 9999 (10 tiles)' }),
    H('369', 'FFF 33 666 99 DDDD', 'Any 3 suits, any dragon', 25, ['FFF', '33a', '666b', '99c', 'DDDD*'], [3]),
    H('Winds & Dragons', 'NNNN EEE WWW SSSS', 'or NNN EEEE WWWW SSS', 25, [['NNNN', 'EEE', 'WWW', 'SSSS'], ['NNN', 'EEEE', 'WWWW', 'SSS']], [0]),
    H('Winds & Dragons', 'FFF NNNN FFF DDDD', 'Any wind kong + any dragon kong', 25, ['FFF', 'XXXX?', 'FFF', 'DDDD*'], [0]),
    H('Quints & Runs', '11111 44444 DDDD', 'Any suits, any dragon', 40, ['11111a', '44444b', 'DDDD*'], [1, 2, 3], { adj: 'Card prints 11111 4444 DDDD (13 tiles)' }),
    H('Quints & Runs', '1111 22 3333 4444', 'Any 4 consecutive numbers', 40, ['1111a', '22b', '3333c', '4444d'], [1, 2, 3], { run: 5, adj: 'Card prints 1111 22 3333 (10 tiles)' }),
    H('Quints & Runs', 'FFF 1111 234 5555', 'Any 5 consecutive numbers', 45, ['FFF', '1111a', '234b', '5555c'], [1, 2, 3], { run: 4 }),
    H('Singles & Pairs', 'NN EE WW SS 1D 1D 1D', '1s in 3 suits, each with its matching dragon', 50, ['NN', 'EE', 'WW', 'SS', '1Da', '1Db', '1Dc'], [3], { conc: true }),
    H('Singles & Pairs', '22 4 66 88 22 4 66 88', 'Any 2 suits', 50, ['22a', '4a', '66a', '88a', '22b', '4b', '66b', '88b'], [2], { conc: true, dup: true, adj: 'Card prints 2 4 66 88 2 4 66 88 (12 tiles)' }),
    H('Singles & Pairs', 'FF 2026 2026 2026', 'Any 3 suits', 75, ['FF', '2026a', '2026b', '2026c'], [3], { conc: true, dup: true, adj: 'Card prints FF 2026 2026 (10 tiles)' }),
  ];
  CARD.forEach((h, i) => { h.id = i; });

  function* product(lists, i = 0, acc = []) {
    if (i === lists.length) { yield acc.slice(); return; }
    for (const x of lists[i]) { acc.push(x); yield* product(lists, i + 1, acc); acc.pop(); }
  }

  function expand(hand) {
    const variants = Array.isArray(hand.groups[0]) ? hand.groups : [hand.groups];
    const out = new Map();
    for (const groups of variants) {
      const parsed = groups.map(g => {
        const last = g[g.length - 1];
        const isVar = 'abcde*?'.includes(last) && g.length > 1;
        return { body: isVar ? g.slice(0, -1) : g, v: isVar ? last : null };
      });
      const vars = [...new Set(parsed.map(p => p.v).filter(v => v && 'abcde'.includes(v)))];
      const needD = parsed.some(p => p.v === '*'), needW = parsed.some(p => p.v === '?');
      const lists = [...vars.map(() => SUITS), needD ? DRAGONS : [null], needW ? WINDS : [null], [...Array((hand.run || 0) + 1).keys()]];
      for (const combo of product(lists)) {
        const sm = {}; vars.forEach((v, i) => { sm[v] = combo[i]; });
        const dch = combo[vars.length], wch = combo[vars.length + 1], shift = combo[vars.length + 2];
        const usedSuits = new Set(vars.map(v => sm[v]));
        if (!hand.suits.includes(0) && !hand.suits.includes(usedSuits.size)) continue;
        const gs = parsed.map(p => [...p.body].map(ch => {
          if (ch >= '1' && ch <= '9') return sm[p.v] + (+ch + shift);
          if (ch === '0') return '0';
          if (ch === 'D') return p.v === '*' ? dch : DRAGON_FOR[sm[p.v]];
          if (ch === 'X') return wch;
          return ch;
        }));
        if (gs.some(g => g.some(t => /^[bcd]\d+$/.test(t) && +t.slice(1) > 9))) continue;
        if (!hand.dup) {
          const seen = {}; let bad = false;
          gs.forEach((g, gi) => g.forEach(t => { if (/^[bcd]/.test(t)) { if (seen[t] !== undefined && seen[t] !== gi) bad = true; seen[t] = gi; } }));
          if (bad) continue;
        }
        const groupsOut = gs.map((g, gi) => ({ tiles: g, t: g[0], n: g.length, jk: g.length >= 3 && g.every(t => t === g[0]), spec: parsed[gi].body }));
        const need = {};
        for (const g of groupsOut) for (const t of g.tiles) {
          need[t] = need[t] || [0, 0]; need[t][0]++; if (!g.jk) need[t][1]++;
        }
        if (Object.entries(need).some(([t, [, p]]) => p > (t === 'F' ? 8 : 4))) continue;
        const key = groupsOut.map(g => g.tiles.join('')).sort().join('|');
        if (out.has(key)) continue;
        const expKeys = {};
        groupsOut.filter(g => g.jk).forEach(g => { const k = g.t + ':' + g.n; expKeys[k] = (expKeys[k] || 0) + 1; });
        out.set(key, { hand, groups: groupsOut, need: Object.entries(need).map(([t, [N, P]]) => [t, N, P]), expKeys });
      }
    }
    return [...out.values()];
  }
  const INSTANCES = CARD.flatMap(expand);

  const countOf = tiles => { const c = {}; for (const t of tiles) c[t] = (c[t] || 0) + 1; return c; };

  function expFits(inst, exps) {
    if (!exps.length) return true;
    if (inst.hand.conc) return false;
    const k = {};
    for (const e of exps) { const key = e.t + ':' + e.tiles.length; k[key] = (k[key] || 0) + 1; if (k[key] > (inst.expKeys[key] || 0)) return false; }
    return true;
  }

  // Full 14-tile check. concealed: tiles in hand; exps: [{t, tiles}]
  function matchWin(concealed, exps) {
    const all = concealed.concat(...exps.map(e => e.tiles));
    if (all.length !== 14) return null;
    const c = countOf(all); const J = c.J || 0; delete c.J;
    for (const inst of INSTANCES) {
      if (!expFits(inst, exps)) continue;
      let ok = true, def = 0; const seen = {};
      for (const [t, N, P] of inst.need) {
        const h = c[t] || 0; seen[t] = 1;
        if (h > N || h < P) { ok = false; break; }
        def += N - h;
      }
      if (!ok || def !== J) continue;
      if (Object.keys(c).some(t => !seen[t])) continue;
      return inst;
    }
    return null;
  }

  // How many tiles short of this instance (lower = closer). Infinity if impossible.
  function distance(inst, cc, J, exps, visible) {
    if (!expFits(inst, exps)) return Infinity;
    const used = {};
    for (const e of exps) used[e.t] = (used[e.t] || 0) + e.tiles.length;
    let missP = 0, openJ = 0;
    for (const [t, N, P] of inst.need) {
      const Nr = N - (used[t] || 0);
      const h = cc[t] || 0;
      const mp = Math.max(0, P - h);
      if (mp > 0) {
        const left = (t === 'F' ? 8 : 4) - (visible[t] || 0) - h;
        if (left < mp) return Infinity;
      }
      missP += mp;
      const fill = Math.min(Math.max(0, h - P), Nr - P);
      openJ += (Nr - P) - fill;
    }
    return missP + Math.max(0, openJ - J);
  }

  // Lay concealed tiles + exposures against an instance, group by group.
  // Each slot: {t, s} with s = 'have' | 'joker' | 'miss'. leftover = tiles this hand doesn't use.
  function plan(inst, concealed, exps = []) {
    const c = countOf(concealed); let J = c.J || 0; delete c.J;
    const groups = inst.groups.map(g => ({ spec: g.spec, jk: g.jk, exp: false, slots: g.tiles.map(t => ({ t, s: 'miss' })) }));
    for (const e of exps) {
      const g = groups.find((x, i) => !x.exp && x.jk && inst.groups[i].t === e.t && inst.groups[i].n === e.tiles.length);
      if (!g) continue;
      g.exp = true; g.slots = e.tiles.map(x => ({ t: e.t, s: x === 'J' ? 'joker' : 'have' }));
    }
    const fill = jk => groups.forEach(g => { if (g.exp || g.jk !== jk) return; for (const sl of g.slots) if (sl.s === 'miss' && c[sl.t] > 0) { c[sl.t]--; sl.s = 'have'; } });
    fill(false); fill(true);
    groups.forEach(g => { if (g.exp || !g.jk) return; for (const sl of g.slots) if (sl.s === 'miss' && J > 0) { J--; sl.s = 'joker'; } });
    const leftover = [];
    for (const [t, n] of Object.entries(c)) for (let i = 0; i < n; i++) leftover.push(t);
    for (let i = 0; i < J; i++) leftover.push('J');
    return { groups, leftover: sortTiles(leftover), missing: groups.reduce((a, g) => a + g.slots.filter(x => x.s === 'miss').length, 0) };
  }
  function ranked(concealed, exps, visible = {}, limit = 5) {
    const cc = countOf(concealed); const J = cc.J || 0; delete cc.J;
    const res = [];
    for (const inst of INSTANCES) {
      const d = distance(inst, cc, J, exps, visible);
      if (d < Infinity) res.push({ d, inst });
    }
    res.sort((a, b) => a.d - b.d);
    return res.slice(0, limit);
  }
  // best per card hand (for hints)
  function closestHands(concealed, exps, visible = {}, n = 3) {
    const cc = countOf(concealed); const J = cc.J || 0; delete cc.J;
    const best = new Map();
    for (const inst of INSTANCES) {
      const d = distance(inst, cc, J, exps, visible);
      if (d === Infinity) continue;
      const b = best.get(inst.hand.id);
      if (!b || d < b.d) best.set(inst.hand.id, { d, inst });
    }
    return [...best.values()].sort((a, b) => a.d - b.d || b.inst.hand.val - a.inst.hand.val).slice(0, n);
  }
  function score(concealed, exps, visible) {
    const r = ranked(concealed, exps, visible, 4);
    if (!r.length) return 1e6;
    return r[0].d * 100 + (r[1] ? r[1].d : 20) * 10 + (r[2] ? r[2].d : 20);
  }
  const removeOne = (arr, t) => { const i = arr.indexOf(t); if (i < 0) return arr.slice(); const a = arr.slice(); a.splice(i, 1); return a; };

  function aiChooseDiscard(hand, exps, visible) {
    let best = null;
    for (const t of new Set(hand)) {
      if (t === 'J') continue;
      const s = score(removeOne(hand, t), exps, visible);
      if (!best || s < best.s) best = { t, s };
    }
    return best ? best.t : hand.find(t => t !== 'J');
  }
  function aiChoosePass(hand, exps, visible) {
    let h = hand.slice(); const out = [];
    for (let k = 0; k < 3; k++) {
      const t = aiChooseDiscard(h, exps, visible);
      out.push(t); h = removeOne(h, t);
    }
    return out;
  }

  // ---------- Game state machine ----------
  const CLAIM_MS = 8000;
  const visibleCounts = G => {
    const v = {};
    for (const d of G.disc) v[d.t] = (v[d.t] || 0) + 1;
    for (const ex of G.exps) for (const e of ex) for (const t of e.tiles) if (t !== 'J') v[t] = (v[t] || 0) + 1;
    return v;
  };
  function log(G, msg) { G.log.push(msg); if (G.log.length > 6) G.log.shift(); }
  const nm = (G, s) => G.seats[s].name;

  function newMatch(seats) {
    return { seats, scores: [0, 0, 0, 0], dealer: 0, handNo: 0, phase: 'lobby', log: [] };
  }
  function startHand(G) {
    G.handNo++;
    G.wall = shuffle(buildWall());
    G.hands = [[], [], [], []];
    for (let s = 0; s < 4; s++) { const n = s === G.dealer ? 14 : 13; for (let i = 0; i < n; i++) G.hands[s].push(G.wall.pop()); G.hands[s] = sortTiles(G.hands[s]); }
    G.exps = [[], [], [], []]; G.disc = []; G.dead = [false, false, false, false];
    G.phase = 'charleston'; G.ch = { round: 0, sel: [null, null, null, null] };
    G.turn = G.dealer; G.stage = 'discard'; G.claim = null; G.drawn = [null, null, null, null];
    G.result = null; G.log = [];
    log(G, `Hand ${G.handNo}: ${nm(G, G.dealer)} is East. Charleston begins.`);
  }
  const CH_DIRS = [{ off: 1, name: 'right' }, { off: 3, name: 'left' }, { off: 2, name: 'across' }];

  function canWinWith(G, s, extra) {
    const h = extra ? G.hands[s].concat(extra) : G.hands[s];
    return matchWin(h, G.exps[s]);
  }
  function callSizes(G, s, t) {
    if (G.dead[s] || t === 'J') return [];
    const h = G.hands[s].filter(x => x === t).length, j = G.hands[s].filter(x => x === 'J').length;
    const out = [];
    for (let n = 3; n <= 6; n++) if (h + j >= n - 1) out.push(n);
    // only sizes that still fit some hand with current exposures
    return out.filter(n => INSTANCES.some(i => expFits(i, G.exps[s].concat([{ t, tiles: Array(n).fill(t) }]))));
  }

  // Apply a player's action. Returns an error string or null.
  function act(G, s, a, now = Date.now()) {
    if (G.phase === 'charleston') {
      if (a.type !== 'pass') return 'Pick three tiles to pass.';
      if (G.ch.sel[s]) return 'Already passed.';
      if (!Array.isArray(a.tiles) || a.tiles.length !== 3) return 'Pass exactly three tiles.';
      if (a.tiles.includes('J')) return 'Jokers cannot be passed.';
      let h = G.hands[s].slice();
      for (const t of a.tiles) { if (!h.includes(t)) return 'You do not hold that tile.'; h = removeOne(h, t); }
      G.ch.sel[s] = a.tiles.slice();
      if (G.ch.sel.every(Boolean)) doPass(G);
      return null;
    }
    if (G.phase !== 'play') return 'Not in play.';
    if (G.stage === 'discard') {
      if (s !== G.turn) return 'Not your turn.';
      if (a.type === 'discard') {
        if (a.tile === 'J') return 'Jokers cannot be discarded.';
        if (!G.hands[s].includes(a.tile)) return 'You do not hold that tile.';
        G.hands[s] = removeOne(G.hands[s], a.tile); G.drawn[s] = null;
        G.disc.push({ t: a.tile, s });
        log(G, `${nm(G, s)} discarded ${tileName(a.tile)}.`);
        openClaim(G, s, a.tile, now);
        return null;
      }
      if (a.type === 'mj') {
        if (G.dead[s]) return 'Your hand is dead.';
        const inst = canWinWith(G, s);
        if (!inst) return 'That is not a winning hand.';
        finishWin(G, s, null, inst);
        return null;
      }
      if (a.type === 'swap') {
        const ex = G.exps[a.owner] && G.exps[a.owner][a.idx];
        if (!ex || ex.t !== a.tile || !ex.tiles.includes('J')) return 'No joker to swap there.';
        if (!G.hands[s].includes(a.tile)) return 'You do not hold that tile.';
        ex.tiles[ex.tiles.indexOf('J')] = a.tile;
        G.hands[s] = sortTiles(removeOne(G.hands[s], a.tile).concat('J'));
        log(G, `${nm(G, s)} swapped ${tileName(a.tile)} for a joker.`);
        return null;
      }
      return 'Discard a tile.';
    }
    if (G.stage === 'claim') {
      const c = G.claim;
      if (s === c.from) return 'You discarded that tile.';
      if (c.resp[s] !== undefined) return 'Already answered.';
      if (a.type === 'nocall') c.resp[s] = { type: 'pass' };
      else if (a.type === 'mj') {
        if (G.dead[s]) return 'Your hand is dead.';
        const inst = canWinWith(G, s, c.tile);
        if (!inst) return 'That tile does not complete your hand.';
        c.resp[s] = { type: 'mj' };
      } else if (a.type === 'call') {
        if (!callSizes(G, s, c.tile).includes(a.n)) return 'You cannot call that set.';
        c.resp[s] = { type: 'call', n: a.n };
      } else return 'Call or pass.';
      maybeResolve(G, now);
      return null;
    }
    return 'Wait.';
  }

  function doPass(G) {
    const dir = CH_DIRS[G.ch.round];
    const sel = G.ch.sel;
    for (let s = 0; s < 4; s++) for (const t of sel[s]) G.hands[s] = removeOne(G.hands[s], t);
    for (let s = 0; s < 4; s++) G.hands[(s + dir.off) % 4] = G.hands[(s + dir.off) % 4].concat(sel[s]);
    for (let s = 0; s < 4; s++) { G.hands[s] = sortTiles(G.hands[s]); G.drawn[s] = null; }
    G.ch.got = [0, 1, 2, 3].map(s => sel[(s + 4 - dir.off) % 4]);
    log(G, `Passed 3 tiles ${dir.name}.`);
    G.ch.round++; G.ch.sel = [null, null, null, null];
    if (G.ch.round >= 3) {
      G.phase = 'play'; G.turn = G.dealer; G.stage = 'discard';
      log(G, `Charleston done. ${nm(G, G.dealer)} (East) discards first.`);
    }
  }

  function openClaim(G, from, tile, now) {
    const elig = [];
    for (let s = 0; s < 4; s++) {
      if (s === from || G.dead[s]) continue;
      if (canWinWith(G, s, tile) || callSizes(G, s, tile).length) elig.push(s);
    }
    if (!elig.length) return nextDraw(G, from);
    G.stage = 'claim';
    G.claim = { tile, from, elig, resp: {}, until: now + CLAIM_MS };
  }
  function maybeResolve(G, now, force) {
    const c = G.claim; if (!c) return;
    const all = c.elig.every(s => c.resp[s] !== undefined);
    if (!all && !force && now < c.until) return;
    const order = [1, 2, 3].map(k => (c.from + k) % 4);
    const pick = type => order.find(s => c.resp[s] && c.resp[s].type === type);
    const w = pick('mj');
    if (w !== undefined) {
      G.disc.pop();
      const inst = canWinWith(G, w, c.tile);
      G.hands[w] = sortTiles(G.hands[w].concat(c.tile));
      G.claim = null;
      finishWin(G, w, c.from, inst);
      return;
    }
    const k = pick('call');
    if (k !== undefined) {
      const n = c.resp[k].n;
      G.disc.pop();
      const tiles = [c.tile];
      let h = G.hands[k];
      while (tiles.length < n && h.includes(c.tile)) { tiles.push(c.tile); h = removeOne(h, c.tile); }
      while (tiles.length < n) { tiles.push('J'); h = removeOne(h, 'J'); }
      G.hands[k] = h;
      G.exps[k].push({ t: c.tile, tiles });
      G.claim = null; G.turn = k; G.stage = 'discard';
      log(G, `${nm(G, k)} called ${tileName(c.tile)} for a ${SET_NAME[n]}.`);
      if (!INSTANCES.some(i => expFits(i, G.exps[k]))) { G.dead[k] = true; log(G, `${nm(G, k)}'s hand is dead.`); }
      return;
    }
    G.claim = null;
    nextDraw(G, c.from);
  }
  const SET_NAME = { 3: 'pung', 4: 'kong', 5: 'quint', 6: 'sextet' };
  function nextDraw(G, from) {
    if (!G.wall.length) {
      G.phase = 'over'; G.stage = null;
      G.result = { wall: true };
      log(G, 'The wall is empty: wall game, no score.');
      return;
    }
    const s = (from + 1) % 4;
    const t = G.wall.pop();
    G.hands[s] = sortTiles(G.hands[s].concat(t)); G.drawn[s] = t;
    G.turn = s; G.stage = 'discard';
  }
  function finishWin(G, w, from, inst) {
    const v = inst.hand.val;
    const pay = [0, 0, 0, 0];
    for (let s = 0; s < 4; s++) if (s !== w) {
      const amt = from === null ? 2 * v : (s === from ? 2 * v : v);
      pay[s] = -amt; pay[w] += amt;
    }
    for (let s = 0; s < 4; s++) G.scores[s] += pay[s];
    G.phase = 'over'; G.stage = null;
    const p = plan(inst, G.hands[w], G.exps[w]);
    G.result = { w, from, hand: inst.hand.id, pay, tiles: G.hands[w].slice(), exps: G.exps[w].map(e => e.tiles.slice()),
      groups: p.groups.map(g => ({ l: g.spec, t: g.slots.map(x => x.s === 'joker' ? 'J' : x.t), e: g.exp })) };
    log(G, `${nm(G, w)} declares Mah Jongg${from === null ? ' (self-drawn)' : ` on ${nm(G, from)}'s discard`}!`);
  }
  function nextHand(G) {
    if (G.result && !(G.result.w === G.dealer)) G.dealer = (G.dealer + 1) % 4;
    else if (G.result && G.result.wall) G.dealer = (G.dealer + 1) % 4;
    startHand(G);
  }

  // Computer decision for seat s, or null if nothing to do.
  function aiAction(G, s) {
    const vis = visibleCounts(G);
    if (G.phase === 'charleston') return G.ch.sel[s] ? null : { type: 'pass', tiles: aiChoosePass(G.hands[s], G.exps[s], vis) };
    if (G.phase !== 'play') return null;
    if (G.stage === 'discard' && G.turn === s) {
      if (!G.dead[s] && canWinWith(G, s)) return { type: 'mj' };
      for (let o = 0; o < 4; o++) for (let idx = 0; idx < G.exps[o].length; idx++) {
        const e = G.exps[o][idx];
        if (e.tiles.includes('J') && G.hands[s].includes(e.t)) return { type: 'swap', tile: e.t, owner: o, idx };
      }
      return { type: 'discard', tile: aiChooseDiscard(G.hands[s], G.exps[s], vis) };
    }
    if (G.stage === 'claim' && G.claim.elig.includes(s) && G.claim.resp[s] === undefined) {
      const t = G.claim.tile;
      if (!G.dead[s] && canWinWith(G, s, t)) return { type: 'mj' };
      const sizes = callSizes(G, s, t);
      if (!sizes.length) return { type: 'nocall' };
      const cur = ranked(G.hands[s], G.exps[s], vis, 1);
      const curD = cur.length ? cur[0].d : 99;
      let best = null;
      for (const n of sizes) {
        let h = G.hands[s]; const tiles = [t];
        while (tiles.length < n && h.includes(t)) { tiles.push(t); h = removeOne(h, t); }
        while (tiles.length < n) { tiles.push('J'); h = removeOne(h, 'J'); }
        const ex = G.exps[s].concat([{ t, tiles }]);
        const disc = aiChooseDiscard(h, ex, vis);
        const r = ranked(removeOne(h, disc), ex, vis, 1);
        if (r.length && (!best || r[0].d < best.d)) best = { d: r[0].d, n };
      }
      if (best && best.d < curD && best.d <= 7) return { type: 'call', n: best.n };
      return { type: 'nocall' };
    }
    return null;
  }

  function tileName(t) {
    if (t === 'J') return 'Joker'; if (t === 'F') return 'Flower';
    if (t === '0') return 'White Dragon'; if (t === 'R') return 'Red Dragon'; if (t === 'G') return 'Green Dragon';
    if ('NEWS'.includes(t)) return { N: 'North', E: 'East', W: 'West', S: 'South' }[t];
    return t[1] + ' ' + { b: 'Bam', c: 'Crak', d: 'Dot' }[t[0]];
  }

  return {
    CARD, INSTANCES, SEAT_WIND, plan, expFits, CLAIM_MS, buildWall, sortTiles, matchWin, ranked, closestHands, callSizes, canWinWith,
    newMatch, startHand, nextHand, act, maybeResolve, aiAction, visibleCounts, tileName, removeOne, countOf, CH_DIRS,
  };
})();
if (typeof module !== 'undefined') module.exports = MJ;
