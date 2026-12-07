// RatRace Tracker — усі запити до Supabase в одному місці.
// Потрібні: бібліотека supabase-js (з CDN), js/config.js.

window.RR = window.RR || {};

RR.sb = window.supabase.createClient(RR.SUPABASE_URL, RR.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

// Переклад частих помилок на українську
RR.errText = function (e) {
  const m = (e && (e.message || e.error_description || String(e))) || 'Невідома помилка';
  const map = [
    [/Invalid login credentials/i, 'Неправильний email або пароль'],
    [/User already registered/i, 'Цей email уже зареєстрований'],
    [/Password should be at least/i, 'Пароль закороткий (мінімум 6 символів)'],
    [/Unable to validate email|invalid format/i, 'Неправильний формат email'],
    [/Database error saving new user/i, 'Не вдалося створити акаунт: перевір відповідь на контрольне питання і нік'],
    [/rate limit|too many/i, 'Забагато спроб, зачекай хвилину'],
    [/Failed to fetch|NetworkError/i, 'Немає зв\'язку з сервером. Перевір інтернет'],
    [/permission denied|row-level security/i, 'Немає прав на цю дію'],
    [/runs_stream_url_check/i, 'Посилання на стрім має починатися з https://'],
    [/JWT expired/i, 'Сесія застаріла, увійди ще раз'],
  ];
  for (const [re, t] of map) if (re.test(m)) return t;
  return m;
};

function must(res) {
  if (res.error) throw res.error;
  return res.data;
}

RR.api = {
  // ---------- Сесія і профіль ----------
  async session() {
    const { data } = await RR.sb.auth.getSession();
    return data.session;
  },
  async me() {
    const s = await this.session();
    if (!s) return null;
    const res = await RR.sb.from('profiles').select('id,nickname,role,is_banned').eq('id', s.user.id).maybeSingle();
    const p = must(res);
    return p ? Object.assign(p, { email: s.user.email }) : null;
  },
  async nicknameAvailable(nick) {
    return must(await RR.sb.rpc('nickname_available', { p_nick: nick }));
  },
  async signupAnswerOk(answer) {
    return must(await RR.sb.rpc('signup_answer_ok', { p_answer: answer }));
  },
  async signUp(email, password, nickname, streamer) {
    const data = must(await RR.sb.auth.signUp({ email, password, options: { data: { nickname, streamer } } }));
    return data;
  },
  async signIn(email, password) {
    return must(await RR.sb.auth.signInWithPassword({ email, password }));
  },
  async signOut() {
    await RR.sb.auth.signOut();
  },
  async setNickname(id, nickname) {
    must(await RR.sb.from('profiles').update({ nickname }).eq('id', id));
  },

  // ---------- Публічні дані ----------
  async leaderboard() {
    return must(await RR.sb.from('public_leaderboard').select('*'));
  },
  async run(id) {
    return must(await RR.sb.from('runs').select('*').eq('id', id).maybeSingle());
  },
  async runsOfUser(userId) {
    return must(await RR.sb.from('runs').select('*').eq('user_id', userId).order('created_at', { ascending: false }));
  },

  // ---------- Мій забіг ----------
  async myActiveRun(userId) {
    return must(await RR.sb.from('runs').select('*').eq('user_id', userId).eq('status', 'active').maybeSingle());
  },
  async startRun() {
    return must(await RR.sb.rpc('start_run'));
  },
  async saveRun(id, fields) {
    const allowed = ['kills', 'skills', 'outposts', 'surv_years', 'surv_months', 'surv_days', 'stream_url', 'notes', 'player_name'];
    const upd = {};
    for (const k of allowed) if (k in fields) upd[k] = fields[k];
    const rows = must(await RR.sb.from('runs').update(upd).eq('id', id).select('id'));
    if (!rows || !rows.length) throw new Error('Немає прав змінювати цей забіг');
  },
  async ripRun() {
    return must(await RR.sb.rpc('rip_run'));
  },

  // ---------- Адмін ----------
  async adminUsers() {
    return must(await RR.sb.rpc('admin_list_users'));
  },
  async adminRuns() {
    return must(await RR.sb.from('runs').select('*').order('created_at', { ascending: true }));
  },
  async setBanned(userId, banned) {
    must(await RR.sb.rpc('admin_set_banned', { p_user: userId, p_banned: banned }));
  },
  async setRole(userId, role) {
    must(await RR.sb.rpc('admin_set_role', { p_user: userId, p_role: role }));
  },
  async setStreamer(runId, value) {
    must(await RR.sb.rpc('admin_set_streamer', { p_run: runId, p_value: value }));
  },
  async setHidden(runId, value) {
    must(await RR.sb.rpc('admin_set_hidden', { p_run: runId, p_value: value }));
  },
  async linkRun(runId, userId) {
    must(await RR.sb.rpc('admin_link_run', { p_run: runId, p_user: userId }));
  },
};
