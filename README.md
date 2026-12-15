# QazaqBilet — Іс-шаралар мен концерттерге электронды QR-билет сату платформасы

Full-stack веб-қосымша: іс-шараларды жариялау, билет санаттарын (VIP, Стандарт, Фан-зона) басқару, онлайн сатып алу, бірегей криптографиялық QR-код генерациялау және кіреберісте билетті бір реттік тексеру жүйесі.

## Технологиялық стек
- **Frontend:** React, Vite, JSX
- **Backend:** NestJS, TypeScript, REST API
- **Дерекқор және ORM:** PostgreSQL 16, Prisma ORM (`$transaction` атомарлық транзакциялар)
- **Кэштеу:** Redis 7 (`GET /api/events` кэші)
- **Инфрақұрылым:** Docker, Docker Compose

## Пайдаланушы рөлдері
1. **Ұйымдастырушы (`ORGANIZER`)** — іс-шара мен билет санаттарын құру, өңдеу, сатылым және қатысу есебін қарау.
2. **Көрермен (`VIEWER`)** — афишаны қарау, билет сатып алу, QR-билеттерді және сатып алу тарихын көру.
3. **Бақылаушы (`CONTROLLER`)** — кіреберісте QR-кодты сканерлеу, бір реттік тексеру (`VALID` → `USED`) және кіру журналын бақылау.
4. **Әкімші (`ADMIN`)** — қызметкерлерді тіркеу, рөлдерді басқару және жүйелік журналдарды (`LoginLogs`, `CheckInLogs`) тексеру.

## Жобаны іске қосу нұсқаулығы

### 1. Docker контейнерлерін (PostgreSQL және Redis) көтеру
```bash
docker compose up -d
```

### 2. Backend (NestJS) іске қосу
```bash
cd backend
npm install
npx prisma generate
npx prisma db push
npm run start:dev
```

### 3. Frontend (React + Vite) іске қосу
```bash
cd frontend
npm install
npm run dev
```

## Тестілеуге арналған аккаунттар
- **Әкімші (Admin):** `admin1` / `1234`
- **Ұйымдастырушы (Organizer):** `org1` / `1234`
- **Бақылаушы (Controller):** `ctrl1` / `1234`
- **Көрермен (Viewer):** `user1` / `1234`
