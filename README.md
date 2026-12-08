# CareNova — Full-Stack Smart Healthcare Platform

Smart healthcare web app powered by a **Node.js + SQLite (`node:sqlite`)** backend and a responsive **Leaflet + OpenStreetMap** frontend.

## Features
- **Authentication & Patient Profile** (`POST /api/auth/register`, `POST /api/auth/login`, `PATCH /api/auth/me`): Scrypt-hashed passwords, HMAC-signed guest sessions that automatically merge into your account upon login/registration, plus medical profile fields (blood group, age, allergies, emergency contact).
  - **Demo Patient Login**: `aarav@carenova.in` / `CareNova123!` (or click **Use Demo Patient** inside the Login modal).
- **AI Symptom Triage** (`POST /api/symptoms/analyze`, `GET /api/symptoms/history`): Supports English & Hinglish queries, duration & severity escalation, emergency red-flag detection, suggested lab tests, self-care checklist, and persistent check history.
- **Doctors & Hospitals Map + Patient Reviews** (`GET /api/doctors`, `GET /api/doctors/:id`, `POST /api/doctors/:id/reviews`, `GET /api/hospitals`): Server-side distance sorting (Haversine), specialty/video/ambulance filtering, consultation fees, and verified review submission.
- **Real-Time Appointment Booking** (`GET /api/doctors/:id/slots`, `GET/POST/PATCH/DELETE /api/appointments`): Live open slot checking, SQLite-enforced double-booking prevention (`409 Conflict`), In-Clinic & Video Consult options, rescheduling, cancellation, and printable Appointment Pass (`CN-XXXXXX`).
- **Personal Health Hub**:
  - **BMI & Vitals Tracker** (`/api/vitals`): BMI, Blood Pressure, Blood Sugar, and Temperature evaluation & trend logs.
  - **Medicine & Hydration Reminders** (`/api/reminders`): Daily dosage schedule with persistent completion toggle.
- **Emergency SOS & Contact Desk** (`/api/emergency-requests`, `/api/contact`): One-tap emergency helplines, first-aid guide, nearest 24x7 ER locator & callback logging, and care desk contact form.

## Project Structure
```text
CareNova/
├── server.js                  # HTTP server entry point (default port 3000)
├── package.json
├── public/                    # Static frontend assets
│   ├── index.html
│   ├── style.css
│   └── script.js
├── src/
│   ├── app.js                 # HTTP + API + static server factory
│   ├── db/
│   │   ├── database.js        # SQLite schema & idempotent seed data
│   │   └── seed.js            # Standalone DB seed script
│   ├── routes/
│   │   └── api.js             # REST API endpoints
│   ├── services/
│   │   ├── healthMetrics.js   # BMI, BP, sugar, temp classifiers
│   │   └── symptomEngine.js   # Triage & red-flag engine
│   └── utils/
│       ├── auth.js            # Scrypt password hashing & signed cookies
│       └── http.js            # Cookie, JSON body, validation helpers
└── tests/
    └── api.test.js            # Node test suite (node --test)
```

## Run Locally
Requires **Node.js >= 22.5** (built-in `node:sqlite`). No `npm install` needed.

```bash
npm start
# Open http://localhost:3000
```

Run tests:
```bash
npm test
```
