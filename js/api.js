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
  // Гравець: дані йдуть на перевірку. Адмін: публікуються одразу.
  // Повертає 'pending' | 'published' | 'unchanged'.
  async submitRun(id, data) {
    return must(await RR.sb.rpc('submit_run', { p_run: id, p_data: data }));
  },
  async siteSettings() {
    return must(await RR.sb.rpc('get_site_settings')) || {};
  },
  async ripRun() {
    return must(await RR.sb.rpc('rip_run'));
  },

  // ---------- Адмін ----------
  async adminUsers() {
    return must(await RR.sb.rpc('admin_list_users'));
  },
  async pendingCount() {
    const rows = must(await RR.sb.from('runs').select('id').not('pending', 'is', null));
    return rows.length;
  },
  async approve(runId) {
    must(await RR.sb.rpc('admin_approve', { p_run: runId }));
  },
  async reject(runId, note) {
    must(await RR.sb.rpc('admin_reject', { p_run: runId, p_note: note }));
  },
  async setSetting(key, value) {
    must(await RR.sb.rpc('admin_set_setting', { p_key: key, p_value: value }));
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
