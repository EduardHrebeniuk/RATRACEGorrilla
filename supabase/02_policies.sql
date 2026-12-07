-- =====================================================================
-- RatRace Tracker — 02_policies.sql
-- Хто що може: правила RLS, доступи до колонок, дії гравця й адміна.
--
-- Запускати ПІСЛЯ 01_schema.sql: SQL Editor → вставити весь файл → Run.
-- Можна запускати повторно.
--
-- САЙТ ЗАКРИТИЙ: гість (anon) не бачить жодних даних. Гостю доступні лише
-- реєстрація/вхід, перевірка ніку й контрольної відповіді, а Google-таблиці —
-- sync_leaderboard з секретним токеном.
--
-- Принцип захисту (три рівні):
--   1) RLS — які РЯДКИ людина бачить і змінює (свій забіг / усі для адміна);
--   2) доступ до КОЛОНОК — через API можна міняти лише ігрові поля,
--      а роль, бан, «стрімер», «приховати» — ні;
--   3) усе адмінське — тільки через функції admin_*, які самі перевіряють права.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Увімкнути RLS
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.runs     enable row level security;
alter table public.settings enable row level security;  -- без правил = ніхто через API


-- ---------------------------------------------------------------------
-- 2. Доступи (явно, бо в проєкті вимкнене «Grant API access automatically»)
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

revoke all on public.profiles, public.runs, public.public_leaderboard, public.settings from anon, authenticated;

-- profiles: читати (RLS обмежить до свого / адміну всі), міняти тільки нік
grant select on public.profiles to authenticated;
grant update (nickname) on public.profiles to authenticated;

-- runs: читати тільки тим, хто увійшов (RLS ховає приховані), міняти тільки ігрові поля
grant select on public.runs to authenticated;
grant update (player_name, kills, skills, outposts,
              surv_years, surv_months, surv_days, stream_url, notes)
  on public.runs to authenticated;

-- загальна таблиця: тільки для тих, хто увійшов
grant select on public.public_leaderboard to authenticated;

-- Функції: спершу заборонити всі, далі дозволити потрібні
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.skill_keys(), public.outpost_keys(),
  public.skills_maxed(text[], integer), public.outposts_done(jsonb),
  public.progress_pct(integer, integer, integer),
  public.uk_plural(integer, text, text, text), public.survival_text(integer, integer, integer),
  public.my_role(), public.is_admin(), public.is_active_user()
  to authenticated;


-- ---------------------------------------------------------------------
-- 3. Правила RLS
-- ---------------------------------------------------------------------

-- profiles ------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using      (id = (select auth.uid()) and (select public.is_active_user()))
  with check (id = (select auth.uid()));

-- runs ----------------------------------------------------------------
drop policy if exists runs_select on public.runs;
drop policy if exists runs_select_auth on public.runs;
create policy runs_select on public.runs
  for select to authenticated
  using (not is_hidden
         or user_id = (select auth.uid())
         or (select public.is_admin()));

-- свій активний забіг (не забанений) — або будь-який, якщо адмін
drop policy if exists runs_update on public.runs;
create policy runs_update on public.runs
  for update to authenticated
  using (
    (user_id = (select auth.uid()) and status = 'active' and (select public.is_active_user()))
    or (select public.is_admin())
  )
  with check (
    (user_id = (select auth.uid()) and status = 'active' and (select public.is_active_user()))
    or (select public.is_admin())
  );
-- INSERT і DELETE через API заборонені: новий забіг створюють функції нижче.


-- ---------------------------------------------------------------------
-- 4. Дії гравця
-- ---------------------------------------------------------------------

-- Чи правильна відповідь на контрольне питання (для форми реєстрації)
-- (сама перевірка при створенні акаунта — у тригері handle_new_user)

-- Чи вільний нік (для форми реєстрації, доступно й гостям)
create or replace function public.nickname_available(p_nick text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles where lower(nickname) = lower(btrim(p_nick)))
$$;

-- Почати забіг (якщо активного ще немає). Повертає id забігу.
create or replace function public.start_run()
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_active_user() then raise exception 'Немає прав (не увійшов або забанений)'; end if;
  select id into v_id from public.runs where user_id = auth.uid() and status = 'active';
  if v_id is not null then return v_id; end if;
  insert into public.runs (user_id, player_name) values (auth.uid(), '-') returning id into v_id;
  return v_id;
end $$;

-- «Персонаж помер (Rip)»: активний забіг → архів, створюється новий порожній.
create or replace function public.rip_run()
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_old public.runs; v_id uuid;
begin
  if not public.is_active_user() then raise exception 'Немає прав (не увійшов або забанений)'; end if;
  select * into v_old from public.runs where user_id = auth.uid() and status = 'active' for update;
  if v_old.id is null then raise exception 'Активного забігу немає'; end if;
  update public.runs set status = 'dead', died_at = now() where id = v_old.id;
  insert into public.runs (user_id, player_name, is_streamer, stream_url)
    values (auth.uid(), '-', v_old.is_streamer, v_old.stream_url)
    returning id into v_id;
  return v_id;
end $$;


-- ---------------------------------------------------------------------
-- 5. Дії адміна
--    owner може все; admin банить лише звичайних гравців і не чіпає ролі.
-- ---------------------------------------------------------------------

-- Список користувачів з email (email бачать тільки адміни)
create or replace function public.admin_list_users()
returns table (id uuid, nickname text, email text, role text, is_banned boolean,
               created_at timestamptz, active_run_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Тільки для адмінів'; end if;
  return query
    select p.id, p.nickname, u.email::text, p.role, p.is_banned, p.created_at,
           (select r.id from public.runs r where r.user_id = p.id and r.status = 'active')
    from public.profiles p
    join auth.users u on u.id = p.id
    order by p.created_at;
end $$;

-- Забанити / розбанити
create or replace function public.admin_set_banned(p_user uuid, p_banned boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_target text; v_me text := public.my_role();
begin
  if v_me not in ('admin','owner') or v_me is null then raise exception 'Тільки для адмінів'; end if;
  if p_user = auth.uid() then raise exception 'Не можна банити себе'; end if;
  select role into v_target from public.profiles where id = p_user;
  if v_target is null then raise exception 'Користувача не знайдено'; end if;
  if v_target = 'owner' then raise exception 'Owner не можна банити'; end if;
  if v_target = 'admin' and v_me <> 'owner' then raise exception 'Адміна може банити тільки owner'; end if;
  update public.profiles set is_banned = p_banned where id = p_user;
end $$;

-- Видати / зняти адмінку (тільки owner)
create or replace function public.admin_set_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_target text;
begin
  if public.my_role() is distinct from 'owner' then raise exception 'Тільки для owner'; end if;
  if p_role not in ('user','admin') then raise exception 'Роль може бути лише user або admin'; end if;
  select role into v_target from public.profiles where id = p_user;
  if v_target is null then raise exception 'Користувача не знайдено'; end if;
  if v_target = 'owner' then raise exception 'Роль owner змінюється тільки через SQL'; end if;
  update public.profiles set role = p_role where id = p_user;
end $$;

-- Позначити забіг як стрімерський
create or replace function public.admin_set_streamer(p_run uuid, p_value boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Тільки для адмінів'; end if;
  update public.runs set is_streamer = p_value where id = p_run;
  if not found then raise exception 'Забіг не знайдено'; end if;
end $$;

-- Приховати / показати забіг у загальній таблиці
create or replace function public.admin_set_hidden(p_run uuid, p_value boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Тільки для адмінів'; end if;
  update public.runs set is_hidden = p_value where id = p_run;
  if not found then raise exception 'Забіг не знайдено'; end if;
end $$;

-- Прив'язати імпортований забіг до зареєстрованого акаунта.
-- Якщо в гравця вже є ПОРОЖНІЙ активний забіг — він видаляється.
create or replace function public.admin_link_run(p_run uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_run public.runs; v_cur public.runs;
begin
  if not public.is_admin() then raise exception 'Тільки для адмінів'; end if;
  select * into v_run from public.runs where id = p_run for update;
  if v_run.id is null then raise exception 'Забіг не знайдено'; end if;
  if v_run.user_id is not null then raise exception 'Забіг уже прив''язаний до акаунта'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'Користувача не знайдено';
  end if;
  if v_run.status = 'active' then
    select * into v_cur from public.runs where user_id = p_user and status = 'active' for update;
    if v_cur.id is not null then
      if v_cur.kills = 0 and cardinality(v_cur.skills) = 0 and v_cur.skills_count = 0
         and v_cur.outposts = '{}'::jsonb then
        delete from public.runs where id = v_cur.id;
      else
        raise exception 'У гравця вже є активний забіг з даними';
      end if;
    end if;
  end if;
  update public.runs set user_id = p_user where id = p_run;
end $$;

-- Дозволи на виклик
revoke execute on function
  public.nickname_available(text), public.signup_answer_ok(text), public.sync_leaderboard(text),
  public.start_run(), public.rip_run(),
  public.admin_list_users(), public.admin_set_banned(uuid, boolean),
  public.admin_set_role(uuid, text), public.admin_set_streamer(uuid, boolean),
  public.admin_set_hidden(uuid, boolean), public.admin_link_run(uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.nickname_available(text), public.signup_answer_ok(text),
  public.sync_leaderboard(text) to anon, authenticated;
grant execute on function
  public.start_run(), public.rip_run(),
  public.admin_list_users(), public.admin_set_banned(uuid, boolean),
  public.admin_set_role(uuid, text), public.admin_set_streamer(uuid, boolean),
  public.admin_set_hidden(uuid, boolean), public.admin_link_run(uuid, uuid)
  to authenticated;
