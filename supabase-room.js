// Supabase Realtime stand-in for the table connection the game uses.
// Each table is a Realtime channel; each player's state rides on presence.
(() => {
  window.MJ_HOSTED = true;
  const cfg = window.MJ_CONFIG || {};
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_KEY || !window.supabase) { window.claude = { use: async () => null }; return; }
  const client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, { auth: { persistSession: false } });
  const myPeer = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');

  async function join(name) {
    const ch = client.channel('mj-table:' + name, { config: { presence: { key: myPeer, enabled: true }, broadcast: { self: false } } });
    let mine = Object.freeze({}), peers = Object.freeze([]), handlers = [], ready = false, last = 0, timer = null, closed = false;
    const objs = new Map(); // keep the same frozen object while a peer's payload is unchanged
    const freezeFor = (key, payload) => {
      const json = JSON.stringify(payload);
      const prev = objs.get(key);
      if (prev && prev.json === json) return prev.obj;
      const obj = Object.freeze(payload); objs.set(key, { json, obj }); return obj;
    };
    const rebuild = () => {
      const state = ch.presenceState();
      const before = new Set(peers.map(p => p.peer));
      const list = [{ peer: myPeer, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: mine, updatedAt: Date.now() }];
      for (const [key, metas] of Object.entries(state)) {
        if (key === myPeer || !metas.length) continue;
        const { presence_ref, ...payload } = metas[metas.length - 1];
        list.push({ peer: key, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false, presence: freezeFor(key, payload), updatedAt: Date.now() });
      }
      const now = new Set(list.map(p => p.peer));
      const left = [...before].filter(k => !now.has(k)).map(k => ({ peer: k }));
      const joined = list.filter(p => !before.has(p.peer));
      peers = Object.freeze(list);
      for (const k of objs.keys()) if (!now.has(k)) objs.delete(k);
      const change = { peers, joined, left, updated: [] };
      handlers.forEach(h => { try { h(change); } catch (e) { console.error(e); } });
    };
    const flush = () => {
      timer = null; last = Date.now();
      if (ready && !closed) ch.track(mine).catch(() => {});
    };
    const schedule = () => { // at most ~6 updates a second, always sending the latest state
      if (timer) return;
      const wait = Math.max(0, 160 - (Date.now() - last));
      timer = setTimeout(flush, wait);
    };
    ch.on('presence', { event: 'sync' }, rebuild)
      .on('presence', { event: 'join' }, () => {})
      .on('presence', { event: 'leave' }, () => {});
    await new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'upstream_error' })), 10000);
      ch.subscribe(status => {
        if (status === 'SUBSCRIBED') { clearTimeout(to); ready = true; schedule(); resolve(); }
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { if (!ready) { clearTimeout(to); reject(Object.assign(new Error(status), { code: 'upstream_error' })); } }
      });
    });
    return {
      name,
      presence: async patch => {
        const o = { ...mine, ...patch };
        for (const k in patch) if (patch[k] === null) delete o[k];
        mine = Object.freeze(o); schedule(); rebuild();
      },
      onPeers: h => { handlers.push(h); setTimeout(() => rebuild(), 0); return () => { handlers = handlers.filter(x => x !== h); }; },
      peers: () => peers,
      connected: () => ready && !closed,
      leave: async () => { closed = true; try { await ch.untrack(); } catch (e) {} client.removeChannel(ch); },
    };
  }
  const room = { join };
  window.claude = { use: async n => (n === 'room' ? room : null) };
})();
