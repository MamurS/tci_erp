# Демо-среда

Отдельная база и отдельный сайт для показов. Взломанная демо-учётка не
достаёт до боевых данных: общих ключей, паролей и учёток у сред нет.

| | Боевая | Демо |
|---|---|---|
| Supabase | `tci_erp` | `Demo_tci_erp` (`irujfhgyuhtvililuonf`) |
| Сайт | `tci-erp.pages.dev` | второй проект Cloudflare Pages |
| Код | `main` | `main` |
| Миграции | вручную | сами после слияния (`demo-db.yml`) |

## Настройка (владелец, один раз)

1. **GitHub** → Settings → Secrets and variables → Actions → New repository
   secret `DEMO_DB_URL`. Значение: Supabase → Demo_tci_erp → Connect →
   Session pooler, с подставленным паролем базы. Пароль лучше из букв и цифр:
   другие знаки нужно кодировать. Никому его не присылать.
2. **GitHub** → Actions → «Demo database» → Run workflow.
3. **Supabase (демо)** → Project Settings → Data API → Exposed schemas: `tci`.
4. **Supabase (демо)** → Authentication: регистрация выключена, подтверждение
   почты включено.
5. **Cloudflare** → Workers & Pages → Create → Pages → этот репозиторий, ветка
   `main`, настройки сборки как у боевого проекта, переменные:
   `VITE_SUPABASE_URL` = `https://irujfhgyuhtvililuonf.supabase.co` и
   `VITE_SUPABASE_ANON_KEY` = публичный ключ (anon) демо-проекта.
6. Первый администратор демо: `docs/create-user.sql` в SQL Editor демо-проекта;
   затем Админ › «Демо-данные» › загрузить.

## Правила

* Настоящих клиентов и отчётности здесь не бывает.
* Каждой роли свой длинный пароль; вне показов учётки заблокированы.
* Секреты резервных копий и санкционной выгрузки остаются у боевой среды.
