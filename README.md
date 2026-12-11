# Bookr

A full-stack booking platform. Customers book time slots with local businesses, and business owners manage their services and bookings. Two people can never book the same slot.

## Features

- Register and log in, with passwords hashed using bcrypt and sessions handled by JWT
- Three roles: customer, business owner and admin, enforced on the server
- Owners create a business with opening hours and add services with a duration and price
- Availability endpoint that lists every free slot for a service on a given date
- Booking, cancelling and an owner view of all bookings
- Double-booking protection (see below)

## Double-booking protection

The overlap check and the insert run inside one database transaction, so two customers can't both pass the check and take the same slot. The second attempt is rejected:

![409 Conflict when booking a slot that is already taken](docs/double-booking-409.png)

## Tech stack

| Layer | Technology |
|---|---|
| API | Node.js, Express, TypeScript |
| Database | Prisma with SQLite (switchable to PostgreSQL) |
| Auth | JWT, bcrypt, role-based access |
| Front end | React and TypeScript with Vite (login screen done, booking screens in progress) |

## Run the API

Needs Node.js 20 or newer.

```bash
cd server
npm install
copy .env.example .env      # on macOS/Linux use: cp .env.example .env
# open .env and set JWT_SECRET (the command to generate one is inside the file)
npx prisma migrate dev --name init
npm run dev                 # http://localhost:4000
```

To try the whole booking flow, install the **REST Client** extension in VS Code, open `requests.http`, and click **Send Request** on each step from top to bottom.

## API endpoints

| Method | Path | Access |
|---|---|---|
| POST | /api/auth/register | public |
| POST | /api/auth/login | public |
| GET | /api/me | logged in |
| GET | /api/admin/users | ADMIN only |
| GET | /api/businesses, /api/businesses/:id | public |
| POST | /api/businesses | OWNER |
| POST | /api/businesses/:id/services | OWNER of that business |
| GET | /api/businesses/:id/availability?serviceId=&date=YYYY-MM-DD | public |
| POST | /api/bookings | CUSTOMER |
| GET | /api/bookings/mine | logged in |
| GET | /api/businesses/:id/bookings | OWNER of that business |
| PATCH | /api/bookings/:id/cancel | the customer or the business owner |

To make an admin, change a user's `role` to `ADMIN` with `npx prisma studio`. Never commit your `.env` file.

## Roadmap

- [x] Authentication and roles
- [x] Businesses, services and availability
- [x] Bookings with double-booking protection
- [ ] React screens: business list, slot picker, My bookings, owner dashboard
- [ ] Automated tests and CI
- [ ] Deployed live demo
