# Bookr

![CI](https://github.com/Cals36/bookr/actions/workflows/ci.yml/badge.svg)

A full-stack booking platform. Customers find local businesses and book time slots, and business owners manage their services and bookings. Two people can never book the same slot.

## Live demo

**https://bookr-5ng2.onrender.com**

The demo runs on free hosting, so the first load can take about a minute while the API wakes up. The businesses on it are fictional.

To try it:
1. Sign up as a customer ("I want to book services"), open a business, pick a date and book a time.
2. Check **My bookings**, then cancel the booking and watch the time become free again.
3. Sign up as an owner ("I run a business") in a private window to add services and see the bookings on the dashboard.
4. For the double-booking protection, load the same free time in two windows, book it in one, then click it in the other.

![A confirmed booking on the live site](docs/live-my-bookings.png)

## Features

- Customer and owner registration and login (JWT-based authentication, bcrypt password hashing)
- Three roles (customer, owner, admin) enforced on the server
- Business discovery: browse businesses, opening hours, services and prices
- Booking flow: pick a service and date, see free times, book, and cancel
- Customer area: "My bookings" with upcoming and cancelled bookings
- Owner dashboard: create businesses, add services, edit or delete them (deleting is blocked once bookings exist), see and cancel bookings
- Double-booking protection (below), covered by automated tests

## Double-booking protection

The overlap check and the insert run inside one database transaction, so two customers can't both take the same slot. The second attempt is rejected. A PostgreSQL exclusion constraint also refuses overlapping bookings inside the database itself, and busy-database errors are retried before an answer is given:

![409 Conflict when booking a slot that is already taken](docs/double-booking-409.png)

Design notes: [docs/double-booking.md](docs/double-booking.md)

## Tech stack

| Layer | Technology |
|---|---|
| Front end | React, TypeScript, Vite, React Router |
| API | Node.js, Express, TypeScript |
| Database | PostgreSQL (Neon) with Prisma |
| Auth | JWT, bcrypt, role-based access control |
| Tests | Vitest and Supertest |
| Hosting | Render (API and static front end) and Neon (PostgreSQL), both on free tiers |
| CI | GitHub Actions type-checks, builds and tests on every push |

## Run it

Needs Node.js 20 or newer and a free [Neon](https://neon.com) PostgreSQL project with `dev` and `test` branches. Use two terminals.

**API** (http://localhost:4000)
```bash
cd server
npm install
copy .env.example .env      # macOS/Linux: cp .env.example .env
# open .env: paste your Neon dev-branch connection strings and set JWT_SECRET
npx prisma migrate dev
npm run dev
```

**Sample data (optional)**
```bash
cd server
npm run seed
```
Adds three demo businesses owned by `demo-owner@bookr.test` (password `demo12345`). It is safe to run more than once.

**Front end** (http://localhost:5173)
```bash
cd client
npm install
npm run dev
```

**Tests**
```bash
cd server
npm test
```
Tests run against the Neon `test` branch. Copy `.env.test.example` to `.env.test` and fill in that branch's connection strings. The tests delete every row in it, so never point it at your dev or production data.

## API endpoints

| Method | Path | Access |
|---|---|---|
| POST | /api/auth/register | public |
| POST | /api/auth/login | public |
| GET | /api/me | logged in |
| GET | /api/admin/users | ADMIN only |
| GET | /api/businesses, /api/businesses/:id | public |
| GET | /api/businesses/mine | OWNER |
| POST | /api/businesses | OWNER |
| PATCH, DELETE | /api/businesses/:id | OWNER of that business |
| POST | /api/businesses/:id/services | OWNER of that business |
| PATCH, DELETE | /api/services/:id | OWNER of that service's business |
| GET | /api/businesses/:id/availability?serviceId=&date=YYYY-MM-DD | public |
| POST | /api/bookings | CUSTOMER |
| GET | /api/bookings/mine | logged in |
| GET | /api/businesses/:id/bookings | OWNER of that business |
| PATCH | /api/bookings/:id/cancel | the customer or the business owner |

To make an admin, change a user's `role` to `ADMIN` with `npx prisma studio`. Never commit your `.env` file. `requests.http` lets you try the API from VS Code with the REST Client extension.

## Still to build

**Product**
- [ ] Admin dashboard (users, roles, platform activity)
- [ ] Rescheduling appointments
- [ ] Different opening hours per day, and holidays or blocked dates
- [ ] Buffer times, minimum notice and cancellation policies
- [ ] Staff members, each with their own availability
- [ ] Email confirmations and reminders
- [ ] Business search, filters and pagination
- [ ] Per-business time zones (currently South African time for every business)

**Engineering**
- [ ] Request validation with Zod
- [ ] Rate limiting on login and registration
- [ ] Front-end tests (Playwright) and more API tests
- [x] Move to PostgreSQL, ideally with an exclusion constraint for bookings
- [ ] Refresh tokens and httpOnly cookies instead of localStorage
- [ ] Structured logging and error monitoring
- [ ] OpenAPI (Swagger) documentation
- [x] GitHub Actions CI to run the tests on every push
- [x] Deploy the front end, API and database

**Later, only once real businesses are using it**
- [ ] Online payments and deposits (for example PayFast)
- [ ] Subscription plans
- [ ] Customer reviews and ratings
- [ ] Business analytics
- [ ] WhatsApp notifications
- [ ] Mobile app

## Known limitations

- Free hosting puts the API to sleep when it is idle, so the first request after a quiet spell is slow.
- Each business has one provider, so a slot taken by one customer is taken for everyone.
- Every open day shares the same opening hours.
- Sessions last one hour and there is no refresh token yet.
