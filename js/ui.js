// RatRace Tracker — спільні шматки інтерфейсу: шапка, форматування, підказки.
// Увесь текст від користувачів виводиться через textContent (захист від XSS).

window.RR = window.RR || {};

// Створити елемент: h('a', {href: '#', class: 'x'}, 'текст', child, ...)
RR.h = function (tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'checked' || k === 'disabled' || k === 'value') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
};

// ---------- Форматування ----------
RR.fmtInt = (n) => Number(n || 0).toLocaleString('uk-UA');
RR.fmtPct = (n) => Number(n || 0).toFixed(4).replace('.', ',') + '%';

RR.plural = function (n, one, few, many) {
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return n + ' ' + one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return n + ' ' + few;
  return n + ' ' + many;
};
RR.survivalText = function (y, m, d) {
  const parts = [];
  if (y > 0) parts.push(RR.plural(y, 'рік', 'роки', 'років'));
  if (m > 0) parts.push(RR.plural(m, 'місяць', 'місяці', 'місяців'));
  if (d > 0) parts.push(RR.plural(d, 'день', 'дні', 'днів'));
  return parts.join(' ') || '0 днів';
};
RR.timeAgo = function (iso) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'щойно';
  if (s < 3600) return RR.plural(Math.floor(s / 60), 'хвилину', 'хвилини', 'хвилин') + ' тому';
  if (s < 86400) return RR.plural(Math.floor(s / 3600), 'годину', 'години', 'годин') + ' тому';
  if (s < 86400 * 30) return RR.plural(Math.floor(s / 86400), 'день', 'дні', 'днів') + ' тому';
  return new Date(iso).toLocaleDateString('uk-UA');
};

// ---------- Прогрес (та сама формула, що в базі; тут лише для попереднього перегляду) ----------
const REQ_KEYS = () => RR.REQUIREMENTS.map((r) => r[0]);
RR.outpostDone = (o) => !!o && REQ_KEYS().every((k) => o[k] === true);
RR.outpostsDone = (outposts) => RR.OUTPOSTS.filter(([k]) => RR.outpostDone((outposts || {})[k])).length;
// як у базі: якщо галочок аванпостів немає — береться кількість з імпорту / таблиці
RR.outpostsEff = (outposts, count) => (outposts && Object.keys(outposts).length ? RR.outpostsDone(outposts) : count || 0);
RR.runProgress = (run) => RR.progress(run.kills, RR.skillsMaxed(run), RR.outpostsEff(run.outposts, run.outposts_count));
RR.skillsMaxed = (run) => (run.skills && run.skills.length ? run.skills.length : run.skills_count || 0);
RR.progress = function (kills, skills, outposts) {
  const v = Math.min(Math.max(kills, 0), 1e6) / 1e6 * 50
    + Math.min(Math.max(skills, 0), 35) / 35 * 25
    + Math.min(Math.max(outposts, 0), 13) / 13 * 25;
  return Math.round(v * 10000) / 10000;
};

RR.bar = function (pct) {
  return RR.h('div', { class: 'pct' },
    RR.h('b', { text: RR.fmtPct(pct) }),
    RR.h('div', { class: 'bar' }, RR.h('i', { style: 'width:' + Math.min(100, Number(pct)) + '%' })));
};

// Безпечне посилання на стрім (лише http/https)
RR.safeUrl = (u) => (u && /^https?:\/\//i.test(u) ? u : null);

// ---------- Повідомлення ----------
RR.toast = function (msg, isErr) {
  const t = RR.h('div', { class: 'toast' + (isErr ? ' err' : ''), role: 'status', text: msg });
  document.body.append(t);
  setTimeout(() => t.remove(), isErr ? 6000 : 3000);
};

RR.param = (name) => new URLSearchParams(location.search).get(name);

// ---------- Шапка ----------
// active: 'table' | 'my' | 'admin' | 'login'
// Сайт закритий: якщо requireLogin і людина не увійшла — переходимо на вхід.
RR.header = async function (active, requireLogin) {
  const nav = RR.h('nav');
  const bar = RR.h('header', { class: 'top' },
    RR.h('div', { class: 'top-in' },
      RR.h('a', { class: 'logo', href: 'index.html' }, '🐀 ', RR.h('span', { text: 'RatRace' }), ' Tracker'),
      nav));
  document.body.prepend(bar);

  const link = (href, text, key) => RR.h('a', { href, class: active === key ? 'on' : null, text });

  let me = null;
  try { me = await RR.api.me(); } catch (e) { console.warn(e); }
  RR.me = me;
  if (!me && requireLogin) {
    location.replace('login.html');
    return new Promise(() => {}); // сторінку далі не малюємо
  }

  if (me) {
    nav.prepend(link('index.html', 'Таблиця', 'table'));
    nav.append(link('my-run.html', 'Мій забіг', 'my'));
    if (['admin', 'owner'].includes(me.role) && !me.is_banned) {
      const a = link('admin.html', 'Адмінка', 'admin');
      nav.append(a);
      RR.api.pendingCount().then((n) => {
        if (n) a.append(RR.h('span', { class: 'tag ban', title: 'Чекають на перевірку', text: String(n) }));
      }).catch(() => {});
    }
    nav.append(RR.h('span', { class: 'who', text: me.nickname }));
    nav.append(RR.h('a', {
      href: '#', text: 'Вийти',
      onclick: async (e) => { e.preventDefault(); await RR.api.signOut(); location.href = 'index.html'; },
    }));
  } else {
    nav.append(link('login.html', 'Вхід / Реєстрація', 'login'));
  }
  return me;
};

RR.footer = function () {
  document.body.append(RR.h('footer', {},
    'The Great Spiffo\'s Rat Race · Project Zomboid B42 · Прогрес: вбивства 50% + навички 25% + аванпости 25%'));
};
