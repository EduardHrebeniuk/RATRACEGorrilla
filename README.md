# RatRace Tracker

Трекер прогресу челенджу **The Great Spiffo's Rat Race** (Project Zomboid, Build 42) для стрімера **Gorrilla** та гравців, які проходять його паралельно.
Сайт закритий: без входу видно лише сторінку входу й реєстрації, а при реєстрації треба відповісти на контрольне питання.

**Сайт:** https://eduardhrebeniuk.github.io/RATRACEGorrilla/ *(запрацює після ввімкнення GitHub Pages)*

## Як рахується прогрес

| Ціль | Вага |
|---|---|
| 1 000 000 вбитих зомбі | 50% |
| 35 навичок на 10 рівні | 25% |
| 13 аванпостів (усі 5 вимог) | 25% |

## Стан

- [x] База даних у Supabase: таблиці, правила доступу, 6 імпортованих гравців
- [x] Сайт (закритий, тільки для зареєстрованих): загальна таблиця, сторінка гравця, вхід, «Мій забіг», адмін-панель
- [x] Скрипт синхронізації з Google-таблицею (`google-sheets/sync.gs`)

## Документи

- [docs/setup.md](docs/setup.md) — покроковий запуск (Supabase, GitHub Pages)
- [docs/google-sheet-sync.md](docs/google-sheet-sync.md) — як підключити Google-таблицю стрімера
- [CLAUDE.md](CLAUDE.md) — повний бриф проєкту

Стек: GitHub Pages + Supabase Free + Google Apps Script. Без витрат, без збірки.
