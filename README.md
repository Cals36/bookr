# Bookr

Full-stack starter: React + TypeScript front end, Express + TypeScript API, Prisma + SQLite database, JWT login with roles.

## Run it

**API**
```bash
cd server
npm install
cp .env.example .env        # then set JWT_SECRET (command is inside the file)
npx prisma migrate dev --name init
npm run dev                 # http://localhost:4000
```

**Client**
```bash
npm create vite@latest client-app -- --template react-ts
# copy client/src/App.tsx over client-app/src/App.tsx
cd client-app && npm install && npm run dev   # http://localhost:5173
```

## Endpoints
| Method | Path | Access |
|---|---|---|
| POST | /api/auth/register | public |
| POST | /api/auth/login | public |
| GET | /api/me | logged in |
| GET | /api/admin/users | ADMIN only |

Never commit `.env`. To make an admin, change a user's `role` to `ADMIN` with `npx prisma studio`.

## Booking endpoints
| Method | Path | Access |
|---|---|---|
| GET | /api/businesses, /api/businesses/:id | public |
| POST | /api/businesses | OWNER |
| POST | /api/businesses/:id/services | OWNER of that business |
| GET | /api/businesses/:id/availability?serviceId=&date=YYYY-MM-DD | public |
| POST | /api/bookings | CUSTOMER |
| GET | /api/bookings/mine | logged in |
| GET | /api/businesses/:id/bookings | OWNER of that business |
| PATCH | /api/bookings/:id/cancel | the customer or the business owner |

After pulling these changes run `npm install` and `npx prisma migrate dev --name add-booking` in `server`.
Use `requests.http` to try the full flow in VS Code.
