-- =====================================================================
-- RatRace Tracker — 03_import.sql
-- Перенос поточних гравців з Google-таблиці стрімера (стан на 07.12.2026).
--
-- Запускати один раз, після 01 і 02. Повторний запуск НЕ створить дублікатів:
-- гравці, які вже є в базі з таким ніком і статусом, пропускаються.
--
-- Для імпортованих відома лише КІЛЬКІСТЬ навичок → skills_count.
-- Коли гравець зареєструється, адмін прив'яже забіг до акаунта
-- (адмін-панель → «Прив'язати»), і гравець сам відмітить конкретні навички.
-- =====================================================================

insert into public.runs
  (player_name, status, kills, skills_count, surv_years, surv_months, surv_days, died_at)
select v.player_name, v.status, v.kills, v.skills_count, v.y, v.m, v.d,
       case when v.status = 'dead' then now() end
from (values
  -- Гравець         статус    вбито  навички роки міс. дні
  ('Gorrilla',       'active', 17349, 4,      1,   1,   17),
  ('Vovka74443',     'active',  6343, 1,      0,   2,    7),
  ('darken0rahl',    'active',  4704, 1,      0,   4,    9),
  ('Evil Ventrue',   'active',  3446, 1,      0,   3,   18),
  ('Senya',          'dead',    8673, 1,      0,   7,    1),
  ('Lehmann_Stas',   'dead',    2746, 1,      0,   4,   17)
) as v(player_name, status, kills, skills_count, y, m, d)
where not exists (
  select 1 from public.runs r
  where lower(r.player_name) = lower(v.player_name) and r.status = v.status
);

-- Стрімер: розкоментуй і впиши нік, коли Едуард підтвердить
-- update public.runs set is_streamer = true where player_name = 'Gorrilla' and status = 'active';

-- Перевірка: відсотки мають збігатися з Google-таблицею
-- Gorrilla 3.7246 · Vovka74443 1.0314 · darken0rahl 0.9495 · Evil Ventrue 0.8866
-- Senya 1.1479 · Lehmann_Stas 0.8516
select player_name, status, kills, skills_maxed, outposts_done, survival_text, progress_pct
from public.public_leaderboard;
