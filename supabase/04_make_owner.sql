-- =====================================================================
-- RatRace Tracker — 04_make_owner.sql
-- Зробити Едуарда головним адміном (owner).
--
-- Коли: ПІСЛЯ того, як ти зареєструвався на сайті.
-- Як:  SQL Editor → вставити → замінити ТВІЙ_EMAIL на свою пошту → Run.
--      Пошту в цей файл у репозиторії НЕ вписуй — тільки в SQL Editor.
-- =====================================================================

update public.profiles p
set role = 'owner', is_banned = false
from auth.users u
where u.id = p.id
  and lower(u.email) = lower('ТВІЙ_EMAIL');

-- Перевірка: має показати один рядок з role = owner
select p.nickname, u.email, p.role
from public.profiles p join auth.users u on u.id = p.id
where p.role = 'owner';
