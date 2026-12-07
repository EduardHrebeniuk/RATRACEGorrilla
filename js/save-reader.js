// Читання сейву Project Zomboid (players.db) прямо в браузері.
// Файл нікуди не надсилається: його відкриває sql.js (SQLite у браузері),
// а дані персонажа розбираються з двійкового блоку.
window.RR = window.RR || {};

// Назви навичок у грі → ключі сайту (кілька варіантів назви, де гра їх змінювала)
RR.SAVE_PERKS = {
  Axe: 'axe', Blunt: 'long_blunt', LongBlunt: 'long_blunt', SmallBlunt: 'short_blunt',
  LongBlade: 'long_blade', SmallBlade: 'short_blade', Spear: 'spear', Maintenance: 'maintenance',
  Aiming: 'aiming', Reloading: 'reloading',
  Woodwork: 'carpentry', Carpentry: 'carpentry', Carving: 'carving', Cooking: 'cooking',
  Electricity: 'electrical', Electrical: 'electrical', Glassmaking: 'glassmaking',
  FlintKnapping: 'knapping', Knapping: 'knapping', Masonry: 'masonry',
  Blacksmith: 'blacksmithing', Blacksmithing: 'blacksmithing', Mechanics: 'mechanics',
  Pottery: 'pottery', Tailoring: 'tailoring', MetalWelding: 'welding', Welding: 'welding',
  Fishing: 'fishing', PlantScavenging: 'foraging', Foraging: 'foraging', Tracking: 'tracking',
  Trapping: 'trapping', Doctor: 'first_aid', FirstAid: 'first_aid',
  Fitness: 'fitness', Strength: 'strength', Lightfoot: 'lightfooted', Nimble: 'nimble',
  Sprinting: 'running', Sneak: 'sneaking',
  Farming: 'agriculture', Agriculture: 'agriculture', Husbandry: 'animal_care', AnimalCare: 'animal_care',
  Butchering: 'butchering',
};

const SQLJS = 'https://cdn.jsdelivr.net/npm/sql.js@1.17.0/dist/';

// ---------- розбір двійкових даних персонажа (big-endian, як пише Java) ----------
RR.parseCharacter = function (bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = bytes.length;
  const ascii = (i, len) => { let s = ''; for (let k = 0; k < len; k++) s += String.fromCharCode(bytes[i + k]); return s; };
  const isWord = (s) => /^[A-Za-z]+$/.test(s);

  // Рівні навичок: int кількість, далі (short довжина, назва, int рівень 0..10).
  // У файлі таких списків два: стартовий (професія й риси) і поточний — беремо останній.
  let levels = null;
  for (let i = 0; i + 4 <= n; i++) {
    const cnt = v.getInt32(i);
    if (cnt < 1 || cnt > 60) continue;
    let j = i + 4, ok = true;
    const map = {};
    for (let k = 0; k < cnt; k++) {
      if (j + 2 > n) { ok = false; break; }
      const len = v.getInt16(j);
      if (len < 3 || len > 30 || j + 6 + len > n) { ok = false; break; }
      const name = ascii(j + 2, len);
      if (!isWord(name)) { ok = false; break; }
      const lvl = v.getInt32(j + 2 + len);
      if (lvl < 0 || lvl > 10) { ok = false; break; }
      map[name] = lvl;
      j += 6 + len;
    }
    if (ok) { levels = map; i = j - 1; }
  }

  // Вбивства й час виживання: double години, int вбивства, далі список одягу
  // (byte кількість, потім «base:…» + short номер). Беремо останній такий збіг.
  let kills = null, hours = null;
  for (let i = 0; i + 13 + 2 <= n; i++) {
    const cnt = bytes[i + 12];
    if (cnt < 1 || cnt > 48) continue;
    const len = v.getInt16(i + 13);
    if (len < 6 || len > 64 || i + 15 + len + 2 > n) continue;
    const s = ascii(i + 15, len);
    if (!/^[a-z_]+:[A-Za-z0-9_]+$/.test(s)) continue;
    const idx = v.getInt16(i + 15 + len);
    if (idx < 0 || idx > 64) continue;
    const hh = v.getFloat64(i), kk = v.getInt32(i + 8);
    if (!(hh >= 0 && hh < 1e6) || kk < 0 || kk > 1e8) continue;
    hours = hh; kills = kk;
  }
  return { levels, kills, hours };
};

// Ігрові години → роки / місяці / дні (як у грі: місяць = 30 днів, рік = 12 місяців)
RR.hoursToSurvival = function (hours) {
  const days = Math.floor(hours / 24);
  const months = Math.floor(days / 30);
  return { years: Math.floor(months / 12), months: months % 12, days: days % 30 };
};

// Із рівнів навичок → ключі сайту навичок на 10 рівні + назви, яких сайт не знає
RR.maxedSkills = function (levels) {
  const keys = new Set(), unknown = [];
  for (const [name, lvl] of Object.entries(levels || {})) {
    const key = RR.SAVE_PERKS[name];
    if (!key) { unknown.push(name); continue; }
    if (lvl >= 10) keys.add(key);
  }
  return { keys: [...keys], unknown };
};

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('Не вдалося завантажити модуль читання сейву. Перевір інтернет.'));
    document.head.append(s);
  });
}

let sqlPromise = null;
function getSql() {
  if (!sqlPromise) {
    sqlPromise = (window.initSqlJs ? Promise.resolve() : loadScript(SQLJS + 'sql-wasm.js'))
      .then(() => window.initSqlJs({ locateFile: (f) => SQLJS + f }))
      .catch((e) => { sqlPromise = null; throw e; });
  }
  return sqlPromise;
}

// Повертає список персонажів: [{ name, dead, kills, hours, levels }]
RR.readSaveFile = async function (file) {
  if (file.size > 50 * 1024 * 1024) throw new Error('Файл завеликий. Потрібен players.db (зазвичай до 1 МБ).');
  const buf = new Uint8Array(await file.arrayBuffer());
  if (ascii16(buf) !== 'SQLite format 3\u0000') throw new Error('Це не players.db. Вибери файл players.db з папки сейву.');
  const SQL = await getSql();
  const db = new SQL.Database(buf);
  try {
    const out = [];
    for (const table of ['localPlayers', 'networkPlayers']) {
      let res;
      try { res = db.exec(`select name, isDead, data from ${table}`); } catch (e) { continue; }
      for (const row of (res[0] && res[0].values) || []) {
        const [name, dead, data] = row;
        if (!(data instanceof Uint8Array)) continue;
        out.push(Object.assign({ name: String(name || 'Без імені'), dead: !!dead }, RR.parseCharacter(data)));
      }
    }
    if (!out.length) throw new Error('У файлі немає персонажів.');
    return out;
  } finally {
    db.close();
  }
};

function ascii16(b) { let s = ''; for (let i = 0; i < 16 && i < b.length; i++) s += String.fromCharCode(b[i]); return s; }
