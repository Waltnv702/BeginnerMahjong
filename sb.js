// One shared Supabase client for accounts (auth.js) and online tables (supabase-room.js).
// It keeps players signed in on this device and picks up the sign-in from email links
// (confirming a new account, or resetting a password).
(() => {
  const cfg = window.MJ_CONFIG || {};
  window.MJ_SB = (cfg.SUPABASE_URL && cfg.SUPABASE_KEY && window.supabase)
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit', storageKey: 'mj-auth' },
      })
    : null;
})();
