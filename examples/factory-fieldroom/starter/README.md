# Fieldroom

A small equipment reservation desk for a shared creative studio. Members can see the calendar, reserve equipment and cancel their own reservations. Overlapping reservations for the same equipment are not allowed. Adjacent reservations are fine.

## Run locally

Requires Node.js 22 or later. No dependencies or network service are needed.

```sh
npm start
npm test
```

Open <http://localhost:4173>. The app uses synthetic studio members, equipment and bookings. Choose a member from the header to explore their view. This is a local in-memory example, not a production authentication system; it resets on server restart. Do not enter real names or private booking information.

The browser sends the selected synthetic member ID in `X-Demo-Member`. The server validates that identity, checks the equipment and requested slot, and only lets members cancel their own reservations. The browser lists reservations for all equipment, highlights those belonging to the selected member and displays any request errors. Dates and times are studio-local schedule labels; each interval is half-open (`[start, end)`) in actual minute units. Reservations are same-day, on half-hour boundaries, between 08:00 and 18:00. The seeded schedule is May 4, 2032, chosen for deterministic local tests.

## Local HTTP API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/members` | Synthetic members and their display names |
| GET | `/api/equipment` | Equipment catalogue |
| GET | `/api/reservations` | Current schedule |
| POST | `/api/reservations` | Create reservation for selected member |
| DELETE | `/api/reservations/:id` | Cancel own reservation |

Create body: `{"equipmentId":"camera","day":"2032-05-04","start":540,"end":600}`. `start` and `end` are integer minutes after midnight. Writes return the affected reservation or a JSON `{ "error": "..." }` with an appropriate HTTP status. Server-side checks are authoritative.
