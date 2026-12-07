-- =====================================================================
-- RatRace Tracker — 01_schema.sql
-- Таблиці, довідники, підрахунок прогресу, тригери, публічна таблиця.
--
-- Як запустити: Supabase → SQL Editor → New query → вставити ВЕСЬ файл → Run.
-- Потім так само запустити 02_policies.sql.
-- Файл можна запускати повторно: він нічого не видаляє з даних.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Довідники: 35 навичок і 13 аванпостів (ті самі ключі, що в js/data.js)
-- ---------------------------------------------------------------------
create or replace function public.skill_keys()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    -- Ближній бій (7)
    'axe','long_blunt','short_blunt','long_blade','short_blade','spear','maintenance',
    -- Вогнепальна (2)
    'aiming','reloading',
    -- Ремесло (12)
    'carpentry','carving','cooking','electrical','glassmaking','knapping','masonry',
    'blacksmithing','mechanics','pottery','tailoring','welding',
    -- Виживання (5)
    'fishing','foraging','tracking','trapping','first_aid',
    -- Фізичні (6)
    'fitness','strength','lightfooted','nimble','running','sneaking',
    -- Фермерство (3)
    'agriculture','animal_care','butchering'
  ]::text[]
$$;

create or replace function public.outpost_keys()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'louisville','irvington','brandenburg','muldraugh','west_point','rosewood',
    'march_ridge','ekron','riverside','valley_station','echo_creek','fallas_lake',
    'military_base'
  ]::text[]
$$;


-- ---------------------------------------------------------------------
-- 2. Таблиці
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  nickname    text not null
              check (char_length(nickname) between 2 and 32 and nickname = btrim(nickname)),
  role        text not null default 'user' check (role in ('user','admin','owner')),
  is_banned   boolean not null default false,
  created_at  timestamptz not null default now()
);
-- Нік унікальний без урахування регістру (Gorrilla = gorrilla)
create unique index if not exists profiles_nickname_uq on public.profiles (lower(nickname));

create table if not exists public.runs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid references public.profiles(id) on delete set null,
  player_name   text not null check (char_length(player_name) between 1 and 64),
  status        text not null default 'active' check (status in ('active','dead')),
  is_streamer   boolean not null default false,
  is_hidden     boolean not null default false,
  kills         integer not null default 0 check (kills between 0 and 100000000),
  skills        text[]  not null default '{}' check (skills <@ public.skill_keys()),
  skills_count  integer not null default 0 check (skills_count between 0 and 35),
  outposts      jsonb   not null default '{}'::jsonb
                check (jsonb_typeof(outposts) = 'object' and pg_column_size(outposts) < 8000),
  surv_years    integer not null default 0 check (surv_years  between 0 and 99),
  surv_months   integer not null default 0 check (surv_months between 0 and 11),
  surv_days     integer not null default 0 check (surv_days   between 0 and 31),
  stream_url    text check (stream_url is null
                            or (char_length(stream_url) <= 300 and stream_url ~* '^https?://')),
  notes         text check (notes is null or char_length(notes) <= 2000),
  died_at       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
-- Один активний забіг на користувача
create unique index if not exists runs_one_active_per_user
  on public.runs (user_id) where status = 'active' and user_id is not null;
create index if not exists runs_user_idx on public.runs (user_id);

-- Додано 07.12.2026: перевірка даних адміном і правки з Google-таблиці
alter table public.runs add column if not exists outposts_count integer not null default 0;  -- кількість аванпостів, якщо відома лише цифра (імпорт / таблиця)
alter table public.runs add column if not exists pending        jsonb;        -- нові дані гравця, що чекають на перевірку
alter table public.runs add column if not exists pending_at     timestamptz;  -- коли надіслано на перевірку
alter table public.runs add column if not exists review_note    text;         -- причина відхилення (бачить гравець)
do $$ begin
  alter table public.runs add constraint runs_outposts_count_check check (outposts_count between 0 and 13);
exception when duplicate_object then null; end $$;


-- Службові налаштування (недоступні через API, лише для функцій бази):
--   signup_answers — правильні відповіді на контрольне питання при реєстрації
--                    (через кому, малими літерами). Задається в SQL Editor, у репозиторій НЕ комітиться.
--   sync_token     — секрет для Google-таблиці стрімера; генерується автоматично.
--   screenshots_url — посилання «куди надсилати скриншоти» (задає адмін в адмінці; бачать усі, хто увійшов).
--   moderation      — 'on' | 'off': «Підтвердження через скриншот» (перемикає тільки owner; немає рядка = off).
create table if not exists public.settings (
  key   text primary key,
  value text not null
);
insert into public.settings (key, value)
values ('sync_token', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;


-- ---------------------------------------------------------------------
-- 3. Підрахунок прогресу — ЄДИНЕ місце, де він рахується
--    Вбивства 50% + навички 25% + аванпости 25%
-- ---------------------------------------------------------------------
create or replace function public.skills_maxed(p_skills text[], p_skills_count integer)
returns integer language sql immutable set search_path = '' as $$
  -- для імпортованих забігів відома лише кількість навичок
  select case when cardinality(p_skills) > 0 then cardinality(p_skills)
              else coalesce(p_skills_count, 0) end
$$;

create or replace function public.outposts_done(p_outposts jsonb)
returns integer language sql immutable set search_path = '' as $$
  -- аванпост зараховується, тільки якщо всі 5 вимог = true
  select count(*)::integer
  from unnest(public.outpost_keys()) as k
  where p_outposts -> k -> 'cleared'     = 'true'::jsonb
    and p_outposts -> k -> 'bed'         = 'true'::jsonb
    and p_outposts -> k -> 'perimeter'   = 'true'::jsonb
    and p_outposts -> k -> 'water_power' = 'true'::jsonb
    and p_outposts -> k -> 'food_car'    = 'true'::jsonb
$$;

-- Аванпости з урахуванням імпорту: якщо галочок немає — береться відома кількість
create or replace function public.outposts_effective(p_outposts jsonb, p_outposts_count integer)
returns integer language sql immutable set search_path = '' as $$
  select case when p_outposts <> '{}'::jsonb then public.outposts_done(p_outposts)
              else coalesce(p_outposts_count, 0) end
$$;

create or replace function public.progress_pct(p_kills integer, p_skills integer, p_outposts integer)
returns numeric language sql immutable set search_path = '' as $$
  select round(
      least(greatest(p_kills, 0), 1000000)::numeric / 1000000 * 50
    + least(greatest(p_skills, 0), 35)::numeric    / 35      * 25
    + least(greatest(p_outposts, 0), 13)::numeric  / 13      * 25
  , 4)
$$;

-- Українські відмінки: 1 рік / 2 роки / 5 років
create or replace function public.uk_plural(n integer, one text, few text, many text)
returns text language sql immutable set search_path = '' as $$
  select n::text || ' ' || case
    when n % 10 = 1 and n % 100 <> 11 then one
    when n % 10 between 2 and 4 and n % 100 not between 12 and 14 then few
    else many end
$$;

create or replace function public.survival_text(y integer, m integer, d integer)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(concat_ws(' ',
      case when y > 0 then public.uk_plural(y, 'рік', 'роки', 'років') end,
      case when m > 0 then public.uk_plural(m, 'місяць', 'місяці', 'місяців') end,
      case when d > 0 then public.uk_plural(d, 'день', 'дні', 'днів') end
    ), ''), '0 днів')
$$;


-- ---------------------------------------------------------------------
-- 4. Хто я: допоміжні функції для правил доступу
--    (security definer — читають profiles в обхід RLS, щоб не було циклу)
-- ---------------------------------------------------------------------
create or replace function public.my_role()
returns text language sql stable security definer set search_path = '' as $$
  -- роль поточного користувача; забанений або гість → null
  select p.role from public.profiles p
  where p.id = auth.uid() and not p.is_banned
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() in ('admin','owner'), false)
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.my_role() is not null
$$;


-- ---------------------------------------------------------------------
-- 5. Тригери
-- ---------------------------------------------------------------------

-- 5.0 Контрольне питання при реєстрації («нік стрімера»).
--     Якщо відповіді в settings не задані, реєстрація закрита для всіх.
create or replace function public.signup_answer_ok(p_answer text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.settings s,
           unnest(string_to_array(lower(s.value), ',')) as a
    where s.key = 'signup_answers'
      and btrim(a) <> ''
      and btrim(a) = lower(btrim(coalesce(p_answer, '')))
  )
$$;

-- 5.1 Профіль створюється автоматично при реєстрації.
--     Нік і відповідь на контрольне питання беруться з даних реєстрації
--     (options.data.nickname і options.data.streamer на сайті).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_nick text := btrim(coalesce(new.raw_user_meta_data ->> 'nickname', ''));
begin
  if not public.signup_answer_ok(new.raw_user_meta_data ->> 'streamer') then
    raise exception 'Неправильна відповідь на контрольне питання';
  end if;
  if char_length(v_nick) < 2 or char_length(v_nick) > 32 then
    v_nick := 'player_' || left(new.id::text, 8);
  end if;
  insert into public.profiles (id, nickname) values (new.id, v_nick);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5.2 Перед збереженням забігу: час оновлення, чистка навичок,
--     нік у таблиці = нік акаунта.
create or replace function public.runs_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  -- навички без повторів
  new.skills := array(select distinct s from unnest(new.skills) s order by s);
  -- гравець сам відмітив навички → кількість з імпорту більше не потрібна
  if tg_op = 'UPDATE' and new.skills is distinct from old.skills then
    new.skills_count := cardinality(new.skills);
  end if;
  -- гравець сам відмітив аванпости → кількість з імпорту / таблиці більше не потрібна
  if tg_op = 'UPDATE' and new.outposts is distinct from old.outposts then
    new.outposts_count := public.outposts_done(new.outposts);
  end if;
  if new.user_id is not null then
    select p.nickname into new.player_name from public.profiles p where p.id = new.user_id;
  end if;
  if new.status = 'dead' and new.died_at is null then
    new.died_at := now();
  end if;
  return new;
end $$;

drop trigger if exists runs_before_write on public.runs;
create trigger runs_before_write
  before insert or update on public.runs
  for each row execute function public.runs_before_write();

-- 5.3 Зміна ніку → оновити нік у всіх забігах гравця
create or replace function public.profiles_after_nick()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.runs set player_name = new.nickname where user_id = new.id;
  return new;
end $$;

drop trigger if exists profiles_after_nick on public.profiles;
create trigger profiles_after_nick
  after update of nickname on public.profiles
  for each row when (old.nickname is distinct from new.nickname)
  execute function public.profiles_after_nick();

-- 5.4 Захист ролей: через API (сайт, консоль браузера) змінити role,
--     is_banned чи id напряму неможливо — тільки через адмін-функції
--     з 02_policies.sql або вручну в SQL Editor.
create or replace function public.profiles_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') and (
       new.id <> old.id or new.role <> old.role
       or new.is_banned <> old.is_banned or new.created_at <> old.created_at) then
    raise exception 'Змінювати роль, бан чи id напряму заборонено';
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.profiles_guard();


-- ---------------------------------------------------------------------
-- 6. Загальна таблиця (для сайту; бачать тільки ті, хто увійшов)
--    Без email, без прихованих забігів. security_invoker = діють правила RLS.
-- ---------------------------------------------------------------------
create or replace view public.public_leaderboard
with (security_invoker = true) as
select
  r.id,
  r.player_name,
  r.status,
  r.is_streamer,
  r.kills,
  public.skills_maxed(r.skills, r.skills_count)                         as skills_maxed,
  public.outposts_effective(r.outposts, r.outposts_count)               as outposts_done,
  public.survival_text(r.surv_years, r.surv_months, r.surv_days)         as survival_text,
  r.surv_years * 365 + r.surv_months * 30 + r.surv_days                  as survival_days,
  public.progress_pct(r.kills,
                      public.skills_maxed(r.skills, r.skills_count),
                      public.outposts_effective(r.outposts, r.outposts_count)) as progress_pct,
  r.died_at,
  r.updated_at
from public.runs r
where not r.is_hidden
order by r.status, r.is_streamer desc, progress_pct desc;


-- ---------------------------------------------------------------------
-- 7. Дані для Google-таблиці стрімера: доступ тільки з секретним sync_token
--    (сайт закритий для гостей, тому таблиця ходить сюди з токеном)
-- ---------------------------------------------------------------------
create or replace function public.sync_leaderboard(p_token text)
returns setof public.public_leaderboard
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_token is null or not exists (
       select 1 from public.settings where key = 'sync_token' and value = p_token) then
    raise exception 'Неправильний токен синхронізації';
  end if;
  return query
    select * from public.public_leaderboard
    order by status, is_streamer desc, progress_pct desc;
end $$;


-- ---------------------------------------------------------------------
-- 8. Перевірка і застосування ігрових даних (для перевірки адміном)
-- ---------------------------------------------------------------------

-- Перевіряє й чистить дані з форми «Мій забіг». Повертає jsonb з полями:
-- kills, skills, outposts, surv_years, surv_months, surv_days.
create or replace function public.normalize_run_data(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_kills bigint; v_skills text[]; v_out jsonb := '{}'::jsonb; v_y int; v_m int; v_d int;
  k text; o jsonb; r text; v_entry jsonb; v_any boolean;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Немає даних'; end if;
  v_kills := coalesce((p ->> 'kills')::bigint, 0);
  if v_kills < 0 or v_kills > 100000000 then raise exception 'Неправильна кількість вбивств'; end if;
  select coalesce(array_agg(distinct s order by s), '{}') into v_skills
    from jsonb_array_elements_text(coalesce(p -> 'skills', '[]'::jsonb)) s;
  if not v_skills <@ public.skill_keys() then raise exception 'Невідома навичка'; end if;
  foreach k in array public.outpost_keys() loop
    o := p -> 'outposts' -> k;
    if o is null or jsonb_typeof(o) <> 'object' then continue; end if;
    v_entry := '{}'::jsonb; v_any := false;
    foreach r in array array['cleared','bed','perimeter','water_power','food_car'] loop
      v_entry := v_entry || jsonb_build_object(r, coalesce(o -> r = 'true'::jsonb, false));
      v_any := v_any or coalesce(o -> r = 'true'::jsonb, false);
    end loop;
    if v_any then v_out := v_out || jsonb_build_object(k, v_entry); end if;
  end loop;
  v_y := coalesce((p ->> 'surv_years')::int, 0);
  v_m := coalesce((p ->> 'surv_months')::int, 0);
  v_d := coalesce((p ->> 'surv_days')::int, 0);
  if v_y not between 0 and 99 or v_m not between 0 and 11 or v_d not between 0 and 31 then
    raise exception 'Неправильний час виживання';
  end if;
  return jsonb_build_object('kills', v_kills, 'skills', to_jsonb(v_skills), 'outposts', v_out,
                            'surv_years', v_y, 'surv_months', v_m, 'surv_days', v_d);
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'Неправильний формат числа';
end $$;

-- Записати перевірені дані в забіг (публікація) і очистити «на перевірці»
create or replace function public.apply_run_data(p_run uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare d jsonb := public.normalize_run_data(p);
begin
  update public.runs set
    kills       = (d ->> 'kills')::int,
    skills      = array(select jsonb_array_elements_text(d -> 'skills')),
    outposts    = d -> 'outposts',
    surv_years  = (d ->> 'surv_years')::int,
    surv_months = (d ->> 'surv_months')::int,
    surv_days   = (d ->> 'surv_days')::int,
    pending = null, pending_at = null, review_note = null
  where id = p_run;
end $$;
