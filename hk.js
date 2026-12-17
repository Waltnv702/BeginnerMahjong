// ===== Hong Kong style mahjong engine (pure logic, no DOM) =====
// 136 tiles + 4 flowers + 4 seasons. No jokers, no Charleston. Win = 4 sets + a pair
// (or Thirteen Orphans). No minimum score: special hands earn "faan" points.
const HK = (() => {
  const SUITS = ['b', 'c', 'd'];
  const WINDS = ['E', 'S', 'W', 'N'];              // seat / round order
  const SEAT_WIND = ['East', 'South', 'West', 'North'];
  const DRAGONS = ['R', 'G', '0'];
  const CLAIM_MS = 8000;
  const LIMIT = 10;
  const POINTS = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128]; // by faan (0..10)

  // tile <-> index (0-26 suits, 27-30 E S W N, 31-33 R G 0)
  const idx = t => {
    if (/^[bcd][1-9]$/.test(t)) return SUITS.indexOf(t[0]) * 9 + (+t[1] - 1);
    const w = WINDS.indexOf(t); if (w >= 0) return 27 + w;
    const d = DRAGONS.indexOf(t); if (d >= 0) return 31 + d;
    return -1;
  };
  const tileOf = i => i < 27 ? SUITS[Math.floor(i / 9)] + (i % 9 + 1) : i < 31 ? WINDS[i - 27] : DRAGONS[i - 31];
  const isBonus = t => /^[fq][1-4]$/.test(t);
  const isHonor = i => i >= 27;
  const isTerm = i => i < 27 && (i % 9 === 0 || i % 9 === 8);
  const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

  function buildWall() {
    const w = [];
    for (const s of SUITS) for (let v = 1; v <= 9; v++) for (let i = 0; i < 4; i++) w.push(s + v);
    for (const t of [...WINDS, ...DRAGONS]) for (let i = 0; i < 4; i++) w.push(t);
    for (let n = 1; n <= 4; n++) { w.push('f' + n); w.push('q' + n); }
    return w;
  }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const ORDER = t => isBonus(t) ? 100 + (t[0] === 'f' ? 0 : 4) + +t[1] : idx(t);
  const sortTiles = a => a.slice().sort((x, y) => ORDER(x) - ORDER(y));
  const removeOne = (arr, t) => { const i = arr.indexOf(t); if (i < 0) return arr.slice(); const a = arr.slice(); a.splice(i, 1); return a; };
  const counts = tiles => { const c = new Array(34).fill(0); for (const t of tiles) { const i = idx(t); if (i >= 0) c[i]++; } return c; };
  const meldType = tiles => tiles.length === 4 ? 'kong' : tiles[0] === tiles[1] ? 'pung' : 'chow';

  // ---------- shanten: tiles away from ready (-1 = complete) ----------
  function shantenStd(c, melds) {
    const need = 4 - melds; let best = 8;
    const dfs = (i, m, t, p) => {
      while (i < 34 && c[i] === 0) i++;
      if (i >= 34) { const tt = Math.min(t, need - m); const s = 8 - 2 * (m + melds) - tt - p; if (s < best) best = s; return; }
      if (m < need && c[i] >= 3) { c[i] -= 3; dfs(i, m + 1, t, p); c[i] += 3; }
      if (m < need && i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; dfs(i, m + 1, t, p); c[i]++; c[i + 1]++; c[i + 2]++; }
      if (c[i] >= 2) { c[i] -= 2; if (!p) dfs(i, m, t, 1); if (m + t < need) dfs(i, m, t + 1, p); c[i] += 2; }
      if (m + t < need && i < 27 && i % 9 <= 7 && c[i + 1]) { c[i]--; c[i + 1]--; dfs(i, m, t + 1, p); c[i]++; c[i + 1]++; }
      if (m + t < need && i < 27 && i % 9 <= 6 && c[i + 2]) { c[i]--; c[i + 2]--; dfs(i, m, t + 1, p); c[i]++; c[i + 2]++; }
      c[i]--; dfs(i + 1, m, t, p); c[i]++;
    };
    dfs(0, 0, 0, 0);
    return best;
  }
  function shantenOrphans(c) { let u = 0, pair = 0; for (const i of ORPHANS) { if (c[i]) u++; if (c[i] >= 2) pair = 1; } return 13 - u - pair; }
  function shanten(tiles, melds) {
    const c = counts(tiles);
    let s = shantenStd(c, melds);
    if (melds === 0) s = Math.min(s, shantenOrphans(c));
    return s;
  }

  // ---------- complete-hand decompositions ----------
  function decomps(c, need) {
    const out = [], cur = [];
    const rec = (i, pair) => {
      while (i < 34 && c[i] === 0) i++;
      if (i >= 34) { if (pair !== null && cur.length === need) out.push({ melds: cur.slice(), pair }); return; }
      if (pair === null && c[i] >= 2) { c[i] -= 2; rec(i, i); c[i] += 2; }
      if (c[i] >= 3) { c[i] -= 3; cur.push({ type: 'pung', i }); rec(i, pair); cur.pop(); c[i] += 3; }
      if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; cur.push({ type: 'chow', i }); rec(i, pair); cur.pop(); c[i]++; c[i + 1]++; c[i + 2]++; }
    };
    rec(0, null);
    return out;
  }
  const isOrphans = c => ORPHANS.every(i => c[i] >= 1) && ORPHANS.some(i => c[i] === 2) && c.reduce((a, b) => a + b, 0) === 14;

  function complete(tiles, exps) {
    const c = counts(tiles);
    const need = 4 - exps.length;
    if (c.reduce((a, b) => a + b, 0) !== need * 3 + 2) return false;
    if (exps.length === 0 && isOrphans(c)) return true;
    return decomps(c, need).length > 0;
  }

  // ---------- scoring ----------
  const seatWindOf = (G, s) => WINDS[(s - G.dealer + 4) % 4];
  const roundWind = G => WINDS[Math.floor((G.rot || 0) / 4) % 4];

  function score(G, s, tiles, exps, ctx) {
    const c = counts(tiles);
    const bonus = (G.bonus && G.bonus[s]) || [];
    const seatN = (s - G.dealer + 4) % 4 + 1;
    const extras = [];
    for (const b of bonus) if (+b[1] === seatN) extras.push([b[0] === 'f' ? 'Your own flower' : 'Your own season', 1]);
    for (const k of ['f', 'q']) if ([1, 2, 3, 4].every(n => bonus.includes(k + n))) extras.push([k === 'f' ? 'All four flowers' : 'All four seasons', 2]);
    if (ctx.selfDrawn) extras.push(['Self-drawn', 1]);
    if (ctx.afterKong) extras.push(['Won on a kong replacement tile', 1]);
    if (ctx.lastTile) extras.push(['Won on the last tile', 1]);

    if (exps.length === 0 && isOrphans(c)) {
      return finish([['Thirteen Orphans', LIMIT]], [{ label: 'Thirteen Orphans', tiles: sortTiles(tiles) }]);
    }
    const concealedAll = exps.every(e => e.conc);
    const fixed = exps.map(e => ({ type: meldType(e.tiles) === 'chow' ? 'chow' : 'pung', i: idx(e.tiles[0]), tiles: e.tiles, exposed: !e.conc }));
    let best = null;
    for (const d of decomps(c, 4 - exps.length)) {
      const melds = fixed.concat(d.melds.map(m => ({ ...m, exposed: false })));
      const items = [];
      if (concealedAll && !ctx.selfDrawn) items.push(['Concealed hand', 1]);
      const pungs = melds.filter(m => m.type === 'pung');
      const chows = melds.filter(m => m.type === 'chow');
      const all = melds.map(m => m.i).concat([d.pair]);
      const suitsUsed = new Set(all.filter(i => i < 27).map(i => Math.floor(i / 9)));
      const honors = all.some(isHonor);
      if (chows.length === 4 && !isHonor(d.pair)) items.push(['All chows', 1]);
      if (pungs.length === 4) items.push(['All pungs', 3]);
      if (suitsUsed.size === 0) items.push(['All honors', LIMIT]);
      else if (suitsUsed.size === 1 && honors) items.push(['Mixed one suit', 3]);
      else if (suitsUsed.size === 1) items.push(['Pure one suit', 7]);
      const dragonP = pungs.filter(m => m.i >= 31).length;
      const windP = pungs.filter(m => m.i >= 27 && m.i <= 30).length;
      if (dragonP === 3) items.push(['Big three dragons', 8]);
      else {
        if (dragonP) items.push([dragonP === 1 ? 'Dragon pung' : 'Dragon pungs', dragonP]);
        if (dragonP === 2 && d.pair >= 31) items.push(['Little three dragons', 3]);
      }
      if (windP === 4) items.push(['Big four winds', LIMIT]);
      else if (windP === 3 && d.pair >= 27 && d.pair <= 30) items.push(['Little four winds', LIMIT]);
      if (pungs.some(m => m.i === idx(seatWindOf(G, s)))) items.push(['Your seat wind pung', 1]);
      if (pungs.some(m => m.i === idx(roundWind(G)))) items.push(['Round wind pung', 1]);
      const groups = melds.map(m => ({
        label: (m.exposed ? '' : '') + ({ pung: m.tiles && m.tiles.length === 4 ? 'Kong' : 'Pung', chow: 'Chow' })[m.type],
        tiles: m.tiles || (m.type === 'pung' ? [tileOf(m.i), tileOf(m.i), tileOf(m.i)] : [tileOf(m.i), tileOf(m.i + 1), tileOf(m.i + 2)]),
        called: !!m.exposed,
      })).concat([{ label: 'Pair', tiles: [tileOf(d.pair), tileOf(d.pair)] }]);
      const res = finish(items, groups);
      if (!best || res.faan > best.faan) best = res;
    }
    return best;

    function finish(items, groups) {
      const all = items.concat(extras);
      let faan = all.reduce((a, [, f]) => a + f, 0);
      if (faan > LIMIT) faan = LIMIT;
      return { faan, items: all, points: POINTS[faan], groups };
    }
  }

  // ---------- game state ----------
  const nm = (G, s) => G.seats[s].name;
  function log(G, m) { G.log.push(m); if (G.log.length > 6) G.log.shift(); }
  function newMatch(seats) { return { variant: 'hk', seats, scores: [0, 0, 0, 0], dealer: 0, rot: 0, handNo: 0, phase: 'lobby', log: [] }; }

  function drawFor(G, s, fromBack) {
    while (G.wall.length) {
      const t = fromBack ? G.wall.shift() : G.wall.pop();
      if (isBonus(t)) { G.bonus[s].push(t); continue; }
      return t;
    }
    return null;
  }
  function startHand(G) {
    G.handNo++;
    G.wall = shuffle(buildWall());
    G.hands = [[], [], [], []]; G.bonus = [[], [], [], []];
    for (let s = 0; s < 4; s++) {
      const n = s === G.dealer ? 14 : 13;
      while (G.hands[s].length < n) { const t = drawFor(G, s, false); G.hands[s].push(t); }
      G.hands[s] = sortTiles(G.hands[s]);
    }
    G.exps = [[], [], [], []]; G.disc = []; G.dead = [false, false, false, false];
    G.phase = 'play'; G.turn = G.dealer; G.stage = 'discard'; G.claim = null; G.drawn = [null, null, null, null];
    G.result = null; G.log = []; G.afterKong = false;
    log(G, `Hand ${G.handNo} (Hong Kong): ${nm(G, G.dealer)} is East, ${({ E: 'East', S: 'South', W: 'West', N: 'North' })[roundWind(G)]} round.`);
  }

  const canWinWith = (G, s, extra) => complete(extra ? G.hands[s].concat(extra) : G.hands[s], G.exps[s]);

  // Ways seat s may call tile t thrown by seat `from`.
  function callOptions(G, s, t, from) {
    if (s === from || idx(t) < 0) return [];
    const h = G.hands[s], n = h.filter(x => x === t).length, out = [];
    if (n >= 2) out.push({ kind: 'pung', tiles: [t, t], label: 'Pung' });
    if (n >= 3) out.push({ kind: 'kong', tiles: [t, t, t], label: 'Kong' });
    if (s === (from + 1) % 4 && /^[bcd]/.test(t)) {
      const v = +t[1], su = t[0];
      for (const st of [v - 2, v - 1, v]) {
        if (st < 1 || st + 2 > 9) continue;
        const need = [st, st + 1, st + 2].filter(x => x !== v).map(x => su + x);
        if (need.every(x => h.includes(x)) && (need[0] !== need[1] || h.filter(x => x === need[0]).length >= 2)) out.push({ kind: 'chow', tiles: need, label: `Chow ${st}-${st + 1}-${st + 2}` });
      }
    }
    return out;
  }
  // Kongs the player on turn may declare from their own hand.
  function kongOptions(G, s) {
    const h = G.hands[s], out = [];
    for (const t of new Set(h)) {
      if (h.filter(x => x === t).length === 4) out.push({ tile: t, label: `Kong of ${tileName(t)}` });
      if (G.exps[s].some(e => meldType(e.tiles) === 'pung' && e.tiles[0] === t)) out.push({ tile: t, label: `Add ${tileName(t)} to your pung` });
    }
    return out;
  }

  function act(G, s, a, now = Date.now()) {
    if (G.phase !== 'play') return 'Not in play.';
    if (G.stage === 'discard') {
      if (s !== G.turn) return 'Not your turn.';
      if (a.type === 'discard') {
        if (!G.hands[s].includes(a.tile)) return 'You do not hold that tile.';
        G.hands[s] = removeOne(G.hands[s], a.tile); G.drawn[s] = null; G.afterKong = false;
        G.disc.push({ t: a.tile, s });
        log(G, `${nm(G, s)} discarded ${tileName(a.tile)}.`);
        openClaim(G, s, a.tile, now);
        return null;
      }
      if (a.type === 'mj') {
        if (!canWinWith(G, s)) return 'That is not a winning hand.';
        finishWin(G, s, null);
        return null;
      }
      if (a.type === 'kong') {
        const t = a.tile, h = G.hands[s];
        if (h.filter(x => x === t).length === 4) {
          G.hands[s] = h.filter(x => x !== t);
          G.exps[s].push({ t, tiles: [t, t, t, t], conc: true });
          log(G, `${nm(G, s)} declared a concealed kong.`);
        } else {
          const e = G.exps[s].find(x => meldType(x.tiles) === 'pung' && x.tiles[0] === t);
          if (!e || !h.includes(t)) return 'You cannot declare that kong.';
          G.hands[s] = removeOne(h, t); e.tiles.push(t);
          log(G, `${nm(G, s)} added ${tileName(t)} to make a kong.`);
        }
        return replacement(G, s);
      }
      return 'Discard a tile.';
    }
    if (G.stage === 'claim') {
      const c = G.claim;
      if (s === c.from) return 'You discarded that tile.';
      if (c.resp[s] !== undefined) return 'Already answered.';
      if (a.type === 'nocall') c.resp[s] = { type: 'pass' };
      else if (a.type === 'mj') {
        if (!canWinWith(G, s, c.tile)) return 'That tile does not complete your hand.';
        c.resp[s] = { type: 'mj' };
      } else if (a.type === 'call') {
        const opt = callOptions(G, s, c.tile, c.from).find(o => o.kind === a.kind && (a.kind !== 'chow' || (Array.isArray(a.tiles) && o.tiles.join() === a.tiles.join())));
        if (!opt) return 'You cannot call that.';
        c.resp[s] = { type: 'call', kind: opt.kind, tiles: opt.tiles };
      } else return 'Call or pass.';
      maybeResolve(G, now);
      return null;
    }
    return 'Wait.';
  }

  function replacement(G, s) {
    const t = drawFor(G, s, true);
    if (t === null) return wallGame(G), null;
    G.hands[s] = sortTiles(G.hands[s].concat(t)); G.drawn[s] = t; G.afterKong = true;
    G.turn = s; G.stage = 'discard';
    return null;
  }
  function openClaim(G, from, tile, now) {
    const elig = [];
    for (let s = 0; s < 4; s++) if (s !== from && (canWinWith(G, s, tile) || callOptions(G, s, tile, from).length)) elig.push(s);
    if (!elig.length) return nextDraw(G, from);
    G.stage = 'claim';
    G.claim = { tile, from, elig, resp: {}, until: now + CLAIM_MS };
  }
  function maybeResolve(G, now, force) {
    const c = G.claim; if (!c) return;
    const all = c.elig.every(s => c.resp[s] !== undefined);
    if (!all && !force && now < c.until) return;
    const order = [1, 2, 3].map(k => (c.from + k) % 4);
    const pick = test => order.find(s => c.resp[s] && test(c.resp[s]));
    const w = pick(r => r.type === 'mj');
    if (w !== undefined) {
      G.disc.pop();
      G.hands[w] = sortTiles(G.hands[w].concat(c.tile));
      G.claim = null;
      finishWin(G, w, c.from);
      return;
    }
    const k = pick(r => r.type === 'call' && r.kind !== 'chow') ?? pick(r => r.type === 'call');
    if (k !== undefined) {
      const r = c.resp[k];
      G.disc.pop();
      let h = G.hands[k]; for (const t of r.tiles) h = removeOne(h, t);
      G.hands[k] = h;
      const tiles = r.kind === 'chow' ? sortTiles(r.tiles.concat(c.tile)) : r.tiles.concat(c.tile);
      G.exps[k].push({ t: tiles[0], tiles, from: c.from });
      G.claim = null; G.turn = k; G.stage = 'discard';
      log(G, `${nm(G, k)} called ${tileName(c.tile)} for a ${r.kind}.`);
      if (r.kind === 'kong') replacement(G, k);
      return;
    }
    G.claim = null;
    nextDraw(G, c.from);
  }
  function wallGame(G) {
    G.phase = 'over'; G.stage = null; G.result = { wall: true };
    log(G, 'The wall is empty: a draw, no score.');
  }
  function nextDraw(G, from) {
    const s = (from + 1) % 4;
    const t = drawFor(G, s, false);
    if (t === null) return wallGame(G);
    G.hands[s] = sortTiles(G.hands[s].concat(t)); G.drawn[s] = t;
    G.turn = s; G.stage = 'discard';
  }
  function finishWin(G, w, from) {
    const ctx = { selfDrawn: from === null, afterKong: from === null && G.afterKong, lastTile: G.wall.filter(t => !isBonus(t)).length === 0 };
    const sc = score(G, w, G.hands[w], G.exps[w], ctx);
    const v = sc.points, pay = [0, 0, 0, 0];
    for (let s = 0; s < 4; s++) if (s !== w) {
      const amt = from === null ? 2 * v : (s === from ? 2 * v : v);
      pay[s] = -amt; pay[w] += amt;
    }
    for (let s = 0; s < 4; s++) G.scores[s] += pay[s];
    G.phase = 'over'; G.stage = null;
    const top = sc.items.filter(([, f]) => f > 0).sort((a, b) => b[1] - a[1]).map(([n]) => n);
    G.result = {
      w, from, pay, hk: { faan: sc.faan, points: sc.points, items: sc.items, title: top.length ? top.slice(0, 2).join(' + ') : 'Chicken hand' },
      tiles: G.hands[w].slice(), exps: G.exps[w].map(e => e.tiles.slice()),
      groups: sc.groups.map(g => ({ l: g.label, t: g.tiles, e: !!g.called })),
    };
    log(G, `${nm(G, w)} declares Mah Jongg${from === null ? ' (self-drawn)' : ` on ${nm(G, from)}'s discard`}: ${sc.faan} faan.`);
  }
  function nextHand(G) {
    if (G.result && !G.result.wall && G.result.w !== G.dealer) { G.dealer = (G.dealer + 1) % 4; G.rot = (G.rot || 0) + 1; }
    startHand(G);
  }

  // ---------- computer players ----------
  const valuable = (G, s, i) => i >= 31 || i === idx(seatWindOf(G, s)) || i === idx(roundWind(G));
  function visibleCounts(G) {
    const v = new Array(34).fill(0);
    for (const d of G.disc) { const i = idx(d.t); if (i >= 0) v[i]++; }
    for (const ex of G.exps) for (const e of ex) for (const t of e.tiles) v[idx(t)]++;
    return v;
  }
  function chooseDiscard(G, s, hand, exps, vis) {
    const m = exps.length; let best = null;
    const uniq = [...new Set(hand)];
    const scored = uniq.map(t => ({ t, sh: shanten(removeOne(hand, t), m) }));
    const minSh = Math.min(...scored.map(x => x.sh));
    for (const x of scored.filter(x => x.sh === minSh)) {
      const h = removeOne(hand, x.t), c = counts(h);
      let uke = 0;
      for (let j = 0; j < 34; j++) {
        const left = 4 - vis[j] - c[j]; if (left <= 0) continue;
        if (shanten(h.concat(tileOf(j)), m) < x.sh) uke += left;
      }
      const i = idx(x.t), n = hand.filter(y => y === x.t).length;
      let keep = uke * 10;
      if (valuable(G, s, i) && n >= 2) keep += 25;          // hold scoring honor pairs
      if (isHonor(i) && n === 1 && !valuable(G, s, i)) keep -= 6; // lone honors go first
      if (isTerm(i) && n === 1) keep -= 2;
      if (!best || keep < best.keep) best = { t: x.t, keep };
    }
    return best.t;
  }
  function aiAction(G, s) {
    if (G.phase !== 'play') return null;
    const vis = visibleCounts(G);
    if (G.stage === 'discard' && G.turn === s) {
      if (canWinWith(G, s)) return { type: 'mj' };
      const ko = kongOptions(G, s);
      if (ko.length && G.wall.length > 4) return { type: 'kong', tile: ko[0].tile };
      return { type: 'discard', tile: chooseDiscard(G, s, G.hands[s], G.exps[s], vis) };
    }
    if (G.stage === 'claim' && G.claim.elig.includes(s) && G.claim.resp[s] === undefined) {
      const t = G.claim.tile;
      if (canWinWith(G, s, t)) return { type: 'mj' };
      const opts = callOptions(G, s, t, G.claim.from);
      if (!opts.length) return { type: 'nocall' };
      const cur = shanten(G.hands[s], G.exps[s].length);
      let best = null;
      for (const o of opts) {
        let h = G.hands[s]; for (const x of o.tiles) h = removeOne(h, x);
        const m = G.exps[s].length + 1;
        let after;
        if (o.kind === 'kong') after = shanten(h, m) ; // replacement tile still to come
        else { const d = chooseDiscard(G, s, h, G.exps[s].concat([{ tiles: o.tiles.concat(t) }]), vis); after = shanten(removeOne(h, d), m); }
        const gain = cur - after + (o.kind !== 'chow' && valuable(G, s, idx(t)) ? 0.6 : 0) + (o.kind === 'kong' ? 0.4 : 0);
        if (!best || gain > best.gain) best = { o, gain };
      }
      if (best && best.gain > 0.5) return { type: 'call', kind: best.o.kind, tiles: best.o.tiles };
      return { type: 'nocall' };
    }
    return null;
  }

  // ---------- helper for human players ----------
  function advise(hand, exps, seen) {
    const m = exps.length, sh = shanten(hand, m);
    const vis = seen || new Array(34).fill(0);
    const res = { shanten: sh, discards: [], waits: [] };
    if ((hand.length + m * 3) % 3 === 2) {               // 14-tile shape: suggest discards
      const opts = [...new Set(hand)].map(t => {
        const h = removeOne(hand, t), s2 = shanten(h, m), c = counts(h);
        let uke = 0; for (let j = 0; j < 34; j++) { const left = 4 - vis[j] - c[j]; if (left > 0 && shanten(h.concat(tileOf(j)), m) < s2) uke += left; }
        return { t, sh: s2, uke };
      }).sort((a, b) => a.sh - b.sh || b.uke - a.uke);
      res.discards = opts.slice(0, 3);
    } else {                                              // 13-tile shape: what completes or improves it
      const c = counts(hand);
      for (let j = 0; j < 34; j++) { const left = 4 - vis[j] - c[j]; if (left <= 0) continue; if (shanten(hand.concat(tileOf(j)), m) < sh) res.waits.push({ t: tileOf(j), left }); }
    }
    return res;
  }

  function tileName(t) {
    if (/^f[1-4]$/.test(t)) return ['Plum', 'Orchid', 'Chrysanthemum', 'Bamboo'][+t[1] - 1] + ' (flower ' + t[1] + ')';
    if (/^q[1-4]$/.test(t)) return ['Spring', 'Summer', 'Autumn', 'Winter'][+t[1] - 1] + ' (season ' + t[1] + ')';
    if (t === '0') return 'White Dragon'; if (t === 'R') return 'Red Dragon'; if (t === 'G') return 'Green Dragon';
    if ('NEWS'.includes(t) && t.length === 1) return { N: 'North', E: 'East', W: 'West', S: 'South' }[t];
    return t[1] + ' ' + { b: 'Bam', c: 'Crak', d: 'Dot' }[t[0]];
  }

  const SCORING = [
    ['Chicken hand (nothing special)', 0], ['Self-drawn', 1], ['Concealed hand (won on a discard, nothing called)', 1],
    ['All chows', 1], ['Dragon pung (each)', 1], ['Your seat wind pung', 1], ['Round wind pung', 1],
    ['Your own flower or season (each)', 1], ['Won on a kong replacement tile', 1], ['Won on the last tile', 1],
    ['All four flowers, or all four seasons', 2], ['All pungs', 3], ['Mixed one suit (one suit plus honors)', 3],
    ['Little three dragons (2 dragon pungs + dragon pair)', 5], ['Pure one suit', 7], ['Big three dragons', 8],
    ['Little or big four winds', LIMIT], ['All honors', LIMIT], ['Thirteen Orphans', LIMIT],
  ];

  return {
    SEAT_WIND, CLAIM_MS, LIMIT, POINTS, SCORING, idx, tileOf, isBonus, sortTiles, removeOne, shanten, complete, score,
    newMatch, startHand, nextHand, act, maybeResolve, aiAction, canWinWith, callOptions, kongOptions, advise,
    tileName, seatWindOf, roundWind, meldType,
  };
})();
if (typeof module !== 'undefined') module.exports = HK;
