# CollegeChat - закрытый мессенджер колледжа

Реализация MVP по ТЗ (`тз_new.txt`):
- роли `ADMIN` / `TEACHER` / `STUDENT`;
- закрытая авторизация по логину и паролю;
- админ-модуль управления пользователями и группами;
- генерация логина и временного пароля;
- CSV-импорт пользователей;
- автодобавление студентов и преподавателей в чат учебной группы;
- личные чаты и групповые чаты;
- история сообщений;
- статусы доставки/прочтения;
- поиск пользователей и групп;
- WebSocket обновления сообщений в реальном времени;
- аудит входов и критических действий.

## Стек
- Backend: Node.js + TypeScript + Express + Prisma + Socket.IO
- DB: PostgreSQL
- Frontend: React + TypeScript + Vite
- Контейнеризация: Docker Compose

## Что нужно установить

### Вариант 1 (рекомендуется): запуск через Docker
1. Docker Desktop (или Docker Engine + Compose)

### Вариант 2: запуск локально без Docker
1. Node.js 20+
2. npm 10+
3. PostgreSQL 16+

## Быстрый запуск через Docker
1. В корне проекта:
   ```bash
   docker compose up -d --build
   ```
2. Выполнить миграции и сид:
   ```bash
   docker compose exec backend npx prisma migrate dev --name init
   docker compose exec backend npm run seed
   ```
3. Открыть:
   - Frontend: `http://localhost:5173`
   - Backend health: `http://localhost:8080/api/health`

## Локальный запуск без Docker

### 1) Backend
1. Перейти в `backend`:
   ```bash
   cd backend
   ```
2. Установить зависимости:
   ```bash
   npm install
   ```
3. Создать `.env` из примера:
   ```bash
   cp .env.example .env
   ```
4. Указать рабочий `DATABASE_URL` (локальный PostgreSQL).
5. Применить миграции и сид:
   ```bash
   npx prisma generate
   npx prisma migrate dev --name init
   npm run seed
   ```
6. Запустить API:
   ```bash
   npm run dev
   ```

### 2) Frontend
1. В новом терминале:
   ```bash
   cd frontend
   npm install
   cp .env.example .env
   npm run dev
   ```
2. Открыть `http://localhost:5173`

## Демо-аккаунты после `seed`
- Админ:
  - логин: `admin`
  - пароль: `Admin123!`
- Преподаватели:
  - пароль: `Teacher123!`
- Студенты:
  - пароль: `Student123!`

## Формат CSV для импорта пользователей
Файл должен содержать заголовки:
- `fullName`
- `role` (`ADMIN` / `TEACHER` / `STUDENT`)
- `groupCode` (для студентов)
- `email` (опционально)
- `phone` (опционально)

Пример: `docs/users_import_example.csv`

## Основные API роуты
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/change-password`
- `GET /api/directory/users`
- `GET /api/directory/groups`
- `GET /api/chats`
- `POST /api/chats/direct/:userId`
- `GET /api/chats/:chatId/messages`
- `POST /api/chats/:chatId/messages`
- `POST /api/chats/:chatId/read`
- `GET /api/admin/users`
- `POST /api/admin/users`
- `POST /api/admin/users/import-csv`
- `POST /api/admin/users/:userId/reset-password`
- `PATCH /api/admin/users/:userId/active`
- `DELETE /api/admin/users/:userId`
- `GET /api/admin/groups`
- `POST /api/admin/groups`

## Реализованные требования из ТЗ
- Закрытая система без саморегистрации: реализовано (пользователей создает админ).
- Ролевой доступ: реализовано.
- Автоприсоединение к групповому чату: реализовано.
- Личные и групповые чаты: реализовано.
- Поиск пользователей/групп: реализовано.
- История сообщений: реализовано.
- Статусы прочтения/доставки: реализовано.
- Защита паролей (bcrypt): реализовано.
- Защита от brute-force на входе: реализовано (`express-rate-limit`).
- Логирование критичных действий: реализовано (`AuditLog`, `AdminAction`).

## Ограничения MVP
- Загрузка медиафайлов и push-уведомления реализованы базово (через WebSocket события).
- Политика "только преподаватели пишут в групповых чатах" не зафиксирована жестко и может быть включена дополнительной проверкой роли.
