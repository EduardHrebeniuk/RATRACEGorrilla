# Запуск RatRace Tracker: інструкція для Едуарда

Усе безкоштовно. Секретні речі (пароль бази, Secret / service_role key) нікому не передавай: ні в чат, ні в репозиторій.

## Крок 1. Проєкт у Supabase

supabase.com → **New project**. Що обирати у формі:

| Поле | Що обрати |
|---|---|
| Organization | `EduardHrebeniuk's Org` (FREE). Залишити як є |
| GitHub (optional) | **Не підключати.** Нам не потрібно |
| Project name | `ratrace` |
| Database password | Натиснути **Generate a password** і зберегти пароль у себе (менеджер паролів або нотатка). Нікому не передавати |
| Region | **Europe** (або через «Need a specific region?» → **Central EU (Frankfurt)**) |
| Data access → Enable Data API | ✅ **Увімкнено** (через це працює сайт) |
| Grant API access to new tables automatically | ☐ **Вимкнено** (доступи видає наш SQL, так безпечніше) |
| Enable RLS on new tables automatically | ✅ **Увімкнено** (запасний захист) |
| Advanced configuration | Не чіпати |

→ **Create new project**, зачекати 1–2 хвилини.

## Крок 2. Вимкнути підтвердження пошти

Authentication → **Sign In / Providers** → **Email** → вимкнути **Confirm email** → Save.

## Крок 3. Запустити SQL

SQL Editor → **New query** → відкрити на GitHub файл → кнопка «Copy raw file» → вставити → **Run**:

1. `supabase/01_schema.sql` — таблиці й підрахунок прогресу. Має бути **Success. No rows returned**.
2. `supabase/02_policies.sql` — правила доступу. Теж **Success**.
3. `supabase/03_import.sql` — поточні гравці з Google-таблиці. Унизу з'явиться таблиця з 6 гравцями, і відсотки мають збігатися з таблицею стрімера (Gorrilla 3.7246 тощо).
4. **Контрольне питання для реєстрації** (сайт закритий: без правильної відповіді зареєструватися не можна). Варіанти відповіді пишуться через кому, регістр неважливий:
   ```sql
   insert into public.settings values ('signup_answers', 'відповідь1,відповідь2')
   on conflict (key) do update set value = excluded.value;
   ```
   Цей рядок у репозиторій не комітимо, щоб відповідь не була видна на GitHub.

> ✅ 07.12.2026 кроки 1–4 уже виконав Claude через Supabase API.

Якщо Supabase покаже попередження про «destructive operation» — це через рядки `drop trigger / drop policy if exists`, вони безпечні: тисни **Run this query**.

## Крок 4. Передати Claude два публічні значення

Project Settings → **API Keys** (або **Data API**):
- **Project URL** (`https://xxxx.supabase.co`);
- **Publishable key** (`sb_publishable_...`) або, у старому вигляді, **anon public**.

Ці два значення публічні: вони будуть у коді сайту, захист забезпечують правила в базі.
❌ **Не передавай:** Secret key / service_role, пароль бази.

## Крок 5. Увімкнути GitHub Pages (коли Claude скаже, що сайт готовий)

github.com/EduardHrebeniuk/RATRACEGorrilla → **Settings** → **Pages** → Source: **Deploy from a branch** → Branch: **main**, папка **/(root)** → **Save**.
За 1–2 хвилини сайт з'явиться тут: https://eduardhrebeniuk.github.io/RATRACEGorrilla/

## Крок 6. Стати owner

1. Зареєструватися на сайті.
2. SQL Editor → вставити `supabase/04_make_owner.sql` → замінити `ТВІЙ_EMAIL` на свою пошту → **Run**.
3. Не зберігати свою пошту у файлі в репозиторії.

## Токен для Google-таблиці стрімера

SQL Editor → `select value from public.settings where key = 'sync_token';` → скопіювати значення і передати стрімеру разом з інструкцією `docs/google-sheet-sync.md`.
Щоб змінити токен (наприклад, якщо він потрапив не в ті руки):
`update public.settings set value = replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','') where key = 'sync_token';`

## Як змінити контрольне питання

`update public.settings set value = 'нова_відповідь,ще_варіант' where key = 'signup_answers';`

## Якщо гравець забув пароль

Authentication → Users → знайти гравця → «…» → **Send password recovery** або встановити новий пароль вручну.
