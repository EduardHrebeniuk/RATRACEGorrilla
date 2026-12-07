/**
 * RatRace Tracker ⇄ Google-таблиця (двостороння синхронізація).
 *
 * Сайт → таблиця: кожні 10 хвилин дані з сайту записуються у вкладку «Сайт».
 * Таблиця → сайт: якщо змінити у вкладці «Сайт» колонки
 *   B (вбивства), C (навички), D (аванпости) або E (час виживання),
 *   зміна одразу відправляється на сайт (публікується без перевірки — таблиця стрімера вважається довіреною).
 * Колонки A (гравець) і F (прогрес) рахує сайт — їх правки скасовуються.
 * Інші вкладки скрипт не чіпає.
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
const ID_COL = 7; // колонка G: службовий id забігу (прихована)
const EDITABLE = { 2: 'kills', 3: 'skills', 4: 'outposts', 5: 'survival' };

/** Меню «RatRace → Оновити зараз» */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('RatRace')
    .addItem('Оновити зараз', 'syncNow')
    .addToUi();
}

/** Один раз: автооновлення кожні 10 хвилин + відправка правок на сайт + перший імпорт */
function setup() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return ['syncNow', 'onSheetEdit'].indexOf(t.getHandlerFunction()) >= 0; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('syncNow').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
  syncNow();
}

function rpc_(name, body) {
  const res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: SUPABASE_KEY },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  const text = res.getContentText();
  if (res.getResponseCode() >= 300) {
    let msg = text;
    try { msg = JSON.parse(text).message || text; } catch (e) {}
    throw new Error(msg.slice(0, 300));
  }
  return text ? JSON.parse(text) : null;
}

/** Сайт → таблиця */
function syncNow() {
  const rows = rpc_('sync_leaderboard', { p_token: SYNC_TOKEN });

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
      r.id,
    ];
  };
  const header = ['Гравець', 'Вбитих зомбі', 'Скіли 10 рівня', 'Аутпости', 'Час виживання', 'Загальний прогрес (%)', 'id'];
  const data = [header].concat(live.map(function (r) { return line(r, false); }));
  if (dead.length) {
    data.push(['', '', '', '', '', '', '']);
    dead.forEach(function (r) { data.push(line(r, true)); });
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  sheet.clearContents();
  sheet.getRange(1, 1, data.length, header.length).setValues(data);
  sheet.getRange(1, 1, 1, header.length).setFontWeight('bold');
  sheet.getRange(2, 2, Math.max(data.length - 1, 1), 1).setNumberFormat('#,##0');
  sheet.getRange(2, 6, Math.max(data.length - 1, 1), 1).setNumberFormat('0.0000%');
  sheet.hideColumns(ID_COL);
  sheet.getRange(1, 8).setValue('Оновлено: ' + Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'dd.MM.yyyy HH:mm'));
  sheet.getRange(2, 8).setValue('Можна змінювати B–E: зміни одразу йдуть на сайт');
  sheet.autoResizeColumns(1, 6);
}

/** Таблиця → сайт (тригер «при зміні») */
function onSheetEdit(e) {
  const range = e && e.range;
  if (!range || range.getSheet().getName() !== SHEET_NAME) return;
  const sheet = range.getSheet();
  const values = range.getValues();
  const errors = [];
  let sent = 0;
  for (let i = 0; i < values.length; i++) {
    const row = range.getRow() + i;
    if (row < 2) continue;
    const id = String(sheet.getRange(row, ID_COL).getValue() || '');
    for (let j = 0; j < values[i].length; j++) {
      const col = range.getColumn() + j;
      const field = EDITABLE[col];
      if (!field || !id) continue;
      try {
        rpc_('sync_update_cell', { p_token: SYNC_TOKEN, p_run: id, p_field: field, p_value: String(values[i][j]) });
        sent++;
      } catch (err) {
        errors.push(sheet.getRange(row, 1).getValue() + ': ' + err.message);
      }
    }
  }
  // Повернути таблицю до стану сайту: показати перераховані відсотки або скасувати неправильні правки
  syncNow();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (errors.length) ss.toast(errors.join('\n'), '⚠ Не збережено на сайті', 15);
  else if (sent) ss.toast('Зміни збережено на сайті', 'RatRace', 4);
}
