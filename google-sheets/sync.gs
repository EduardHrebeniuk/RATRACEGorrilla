/**
 * RatRace Tracker → Google-таблиця.
 * Кожні 10 хвилин забирає загальну таблицю з сайту і записує у вкладку «Сайт».
 * Інші вкладки не чіпає.
 *
 * Налаштування (один раз):
 *   1. Розширення → Apps Script → вставити цей файл → зберегти.
 *   2. Вписати SYNC_TOKEN нижче (його дає адмін сайту; це секрет — не публікуй).
 *   3. Вибрати функцію «setup» → «Виконати» → дати дозволи.
 * Детальна інструкція: docs/google-sheet-sync.md
 */

const SUPABASE_URL = 'https://zmggnsmnrbbvvyxgnngw.supabase.co';
const SUPABASE_KEY = 'sb_publishable_l5lUFqitdqxipO_aqEBmtg_oAfzTF9Z'; // публічний ключ
const SYNC_TOKEN = 'ВСТАВ_ТОКЕН_ВІД_АДМІНА';
const SHEET_NAME = 'Сайт';

/** Меню «RatRace → Оновити зараз» */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('RatRace')
    .addItem('Оновити зараз', 'syncNow')
    .addToUi();
}

/** Один раз: перший імпорт + автооновлення кожні 10 хвилин */
function setup() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'syncNow'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncNow').timeBased().everyMinutes(10).create();
  syncNow();
}

function syncNow() {
  const res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/sync_leaderboard', {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: SUPABASE_KEY },
    payload: JSON.stringify({ p_token: SYNC_TOKEN }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('Сайт відповів ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  }
  const rows = JSON.parse(res.getContentText());

  const byProgress = function (a, b) {
    return (b.is_streamer ? 1 : 0) - (a.is_streamer ? 1 : 0) || Number(b.progress_pct) - Number(a.progress_pct);
  };
  const live = rows.filter(function (r) { return r.status === 'active'; }).sort(byProgress);
  const dead = rows.filter(function (r) { return r.status === 'dead'; }).sort(byProgress);

  const line = function (r, rip) {
    return [
      r.player_name + (rip ? ' - Rip' : ''),
      Number(r.kills),
      Number(r.skills_maxed),
      Number(r.outposts_done),
      r.survival_text,
      Number(r.progress_pct) / 100, // формат відсотка задається нижче
    ];
  };
  const header = ['Гравець', 'Вбитих зомбі', 'Скіли 10 рівня', 'Аутпости', 'Час виживання', 'Загальний прогрес (%)'];
  const data = [header].concat(live.map(function (r) { return line(r, false); }));
  if (dead.length) {
    data.push(['', '', '', '', '', '']);
    dead.forEach(function (r) { data.push(line(r, true)); });
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  sheet.clearContents();
  sheet.getRange(1, 1, data.length, header.length).setValues(data);
  sheet.getRange(1, 1, 1, header.length).setFontWeight('bold');
  sheet.getRange(2, 2, Math.max(data.length - 1, 1), 1).setNumberFormat('#,##0');
  sheet.getRange(2, 6, Math.max(data.length - 1, 1), 1).setNumberFormat('0.0000%');
  sheet.getRange(1, 8).setValue('Оновлено: ' + Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'dd.MM.yyyy HH:mm'));
  sheet.autoResizeColumns(1, header.length);
}
