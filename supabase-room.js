// Supabase Realtime connection for game tables.
// Each table is one Realtime channel:
//   - Presence is used only to know who is at the table (tracked once per connection),
//     because Supabase closes a client's channel if it updates Presence too often.
//   - Each player's current state travels as Broadcast messages, sent at most ~4 times a second,
//     and re-sent every few seconds so a dropped message or a sleeping phone can't stall the game.
//   - If the channel closes or errors, it reconnects by itself.
(() => {
  window.MJ_HOSTED = true;
  const cfg = window.MJ_CONFIG || {};
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_KEY || !window.supabase) { window.claude = { use: async () => null }; return; }
  const client = window.MJ_SB || window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, { auth: { persistSession: false } });
  const myPeer = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
  const SEND_GAP = 250, RESEND_EVERY = 4000;

  async function join(name) {
    const topic = 'mj-table:' + name;
    let ch = null, ready = false, closed = false, gen = 0, retry = 0;
    let mine = Object.freeze({}), peers = Object.freeze([]), handlers = [];
    let lastSend = 0, sendTimer = null, dirty = false;
    const members = new Set();      // peers present on the channel (from Presence)
    const states = new Map();       // peer -> { json, obj } latest broadcast state

    const rebuild = () => {
      const before = new Set(peers.map(p => p.peer));
      const list = [{ peer: myPeer, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: mine, updatedAt: Date.now() }];
      for (const key of members) {
        if (key === myPeer) continue;
        const s = states.get(key);
        list.push({ peer: key, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false, presence: s ? s.obj : Object.freeze({}), updatedAt: Date.now() });
      }
      const now = new Set(list.map(p => p.peer));
      const left = [...before].filter(k => !now.has(k)).map(k => ({ peer: k }));
      const joined = list.filter(p => !before.has(p.peer));
      peers = Object.freeze(list);
      const change = { peers, joined, left, updated: [] };
      handlers.forEach(h => { try { h(change); } catch (e) { console.error(e); } });
    };

    const sendNow = () => {
      sendTimer = null;
      if (!ready || closed || !ch) { dirty = true; return; }
      dirty = false; lastSend = Date.now();
      ch.send({ type: 'broadcast', event: 'st', payload: { peer: myPeer, state: mine } }).catch(() => { dirty = true; });
    };
    const scheduleSend = () => {
      dirty = true;
      if (sendTimer) return;
      sendTimer = setTimeout(sendNow, Math.max(0, SEND_GAP - (Date.now() - lastSend)));
    };

    const connect = () => new Promise((resolve, reject) => {
      const my = ++gen;
      if (ch) { try { client.removeChannel(ch); } catch (e) {} }
      ready = false;
      ch = client.channel(topic, { config: { presence: { key: myPeer, enabled: true }, broadcast: { self: false, ack: false } } });
      ch.on('presence', { event: 'sync' }, () => {
        if (my !== gen) return;
        members.clear();
        for (const key of Object.keys(ch.presenceState())) members.add(key);
        for (const k of [...states.keys()]) if (!members.has(k)) states.delete(k);
        rebuild();
      });
      ch.on('broadcast', { event: 'st' }, ({ payload }) => {
        if (my !== gen || !payload || typeof payload.peer !== 'string' || payload.peer === myPeer) return;
        const json = JSON.stringify(payload.state || {});
        const prev = states.get(payload.peer);
        if (prev && prev.json === json) return;
        states.set(payload.peer, { json, obj: Object.freeze(JSON.parse(json)) });
        if (!members.has(payload.peer)) members.add(payload.peer);
        rebuild();
      });
      ch.on('broadcast', { event: 'hello' }, () => { if (my === gen) scheduleSend(); });
      const to = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'upstream_error' })), 10000);
      ch.subscribe(async status => {
        if (my !== gen || closed) return;
        if (status === 'SUBSCRIBED') {
          clearTimeout(to); ready = true; retry = 0;
          try { await ch.track({ at: Date.now() }); } catch (e) {}
          ch.send({ type: 'broadcast', event: 'hello', payload: { peer: myPeer } }).catch(() => {});
          scheduleSend(); resolve();
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          ready = false;
          const wait = Math.min(8000, 800 * 2 ** retry++);
          setTimeout(() => { if (!closed && my === gen) connect().catch(() => {}); }, wait);
        }
      });
    });

    await connect();
    const resend = setInterval(() => { if (ready && !closed) scheduleSend(); }, RESEND_EVERY);
    const onVisible = () => { if (document.visibilityState === 'visible' && !closed) { if (!ready) connect().catch(() => {}); else { ch.send({ type: 'broadcast', event: 'hello', payload: { peer: myPeer } }).catch(() => {}); scheduleSend(); } } };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);

    return {
      name,
      presence: async patch => {
        const o = { ...mine, ...patch };
        for (const k in patch) if (patch[k] === null) delete o[k];
        mine = Object.freeze(o); scheduleSend(); rebuild();
      },
      onPeers: h => { handlers.push(h); setTimeout(() => rebuild(), 0); return () => { handlers = handlers.filter(x => x !== h); }; },
      peers: () => peers,
      connected: () => ready && !closed,
      leave: async () => {
        closed = true; clearInterval(resend); clearTimeout(sendTimer);
        document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', onVisible);
        try { await ch.untrack(); } catch (e) {} try { client.removeChannel(ch); } catch (e) {}
      },
    };
  }
  const room = { join };
  window.claude = { use: async n => (n === 'room' ? room : null) };
})();
