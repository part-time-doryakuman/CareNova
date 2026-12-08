import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createApp } from '../src/app.js';

function tomorrowISO() {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

async function startTestServer() {
  const app = createApp({
    dbPath: ':memory:',
    publicDir: path.join(process.cwd(), 'public')
  });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { ...app, baseUrl };
}

class CookieClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  cookieHeader() {
    if (!this.cookies.size) return '';
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  captureCookies(res) {
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [];
    for (const raw of setCookies) {
      const firstPart = raw.split(';')[0];
      const eq = firstPart.indexOf('=');
      if (eq === -1) continue;
      const name = firstPart.slice(0, eq).trim();
      const val = firstPart.slice(eq + 1).trim();
      if (!val || raw.includes('Max-Age=0')) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  async request(method, pathname, body = undefined) {
    const headers = {};
    const cookieStr = this.cookieHeader();
    if (cookieStr) headers.Cookie = cookieStr;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(this.baseUrl + pathname, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    this.captureCookies(res);
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    return { status: res.status, headers: res.headers, text, json };
  }
}

test('Static files and security path traversal check', async () => {
  const srv = await startTestServer();
  try {
    const client = new CookieClient(srv.baseUrl);
    const home = await client.request('GET', '/');
    assert.equal(home.status, 200);
    assert.match(home.text, /CareNova/);

    const css = await client.request('GET', '/style.css');
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type'), /text\/css/);

    const js = await client.request('GET', '/script.js');
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);

    const traversal = await client.request('GET', '/../package.json');
    assert.ok(traversal.status === 403 || traversal.status === 404);
  } finally {
    await srv.close();
  }
});

test('Health, Doctors, Reviews, and Hospitals API', async () => {
  const srv = await startTestServer();
  try {
    const client = new CookieClient(srv.baseUrl);

    const health = await client.request('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.json.counts.doctors, 10);
    assert.equal(health.json.counts.hospitals, 8);
    assert.equal(health.json.counts.specialties, 5);

    const cardioDocs = await client.request('GET', '/api/doctors?specialty=cardiology&lat=26.9124&lng=75.7873');
    assert.equal(cardioDocs.status, 200);
    assert.equal(cardioDocs.json.doctors.length, 3);
    assert.ok(typeof cardioDocs.json.doctors[0].distanceKm === 'number');

    const videoDocs = await client.request('GET', '/api/doctors?videoOnly=1');
    assert.equal(videoDocs.status, 200);
    assert.ok(videoDocs.json.doctors.every(d => d.videoAvailable));

    const detail = await client.request('GET', '/api/doctors/doc-1');
    assert.equal(detail.status, 200);
    assert.equal(detail.json.doctor.id, 'doc-1');
    assert.ok(detail.json.reviews.length >= 1);

    const addRev = await client.request('POST', '/api/doctors/doc-1/reviews', {
      authorName: 'Test Patient',
      rating: 5,
      comment: 'Very clear explanation and helpful diagnosis.'
    });
    assert.equal(addRev.status, 201);
    assert.equal(addRev.json.review.authorName, 'Test Patient');

    const hosps = await client.request('GET', '/api/hospitals?q=Fortis&ambulanceOnly=1');
    assert.equal(hosps.status, 200);
    assert.equal(hosps.json.hospitals.length, 1);
    assert.equal(hosps.json.hospitals[0].name, 'Fortis Escorts Hospital');
  } finally {
    await srv.close();
  }
});

test('AI Symptom Checker with Hinglish, Red Flags, and History', async () => {
  const srv = await startTestServer();
  try {
    const client = new CookieClient(srv.baseUrl);

    // Hinglish input
    const res1 = await client.request('POST', '/api/symptoms/analyze', {
      symptoms: 'bukhar and khansi',
      durationDays: 5,
      severitySelf: 'moderate'
    });
    assert.equal(res1.status, 200);
    assert.ok(res1.json.matches.length >= 1);
    assert.equal(res1.json.recommendedSpecialty, 'general');

    // Red flag emergency
    const res2 = await client.request('POST', '/api/symptoms/analyze', {
      symptoms: 'chest pain and breathless',
      severitySelf: 'severe'
    });
    assert.equal(res2.status, 200);
    assert.equal(res2.json.overallUrgency, 'emergency');
    assert.ok(res2.json.redFlags.length >= 1);
    assert.equal(res2.json.recommendedSpecialty, 'cardiology');

    const hist = await client.request('GET', '/api/symptoms/history');
    assert.equal(hist.status, 200);
    assert.equal(hist.json.history.length, 2);

    const del = await client.request('DELETE', `/api/symptoms/history/${res1.json.checkId}`);
    assert.equal(del.status, 200);
  } finally {
    await srv.close();
  }
});

test('Appointments: live slots, double-booking prevention, reschedule, cancel, and guest merge on register', async () => {
  const srv = await startTestServer();
  try {
    const guest1 = new CookieClient(srv.baseUrl);
    const guest2 = new CookieClient(srv.baseUrl);
    const date = tomorrowISO();

    // Check slots before booking
    const slotsBefore = await guest1.request('GET', `/api/doctors/doc-2/slots?date=${date}`);
    assert.equal(slotsBefore.status, 200);
    const slot1000 = slotsBefore.json.slots.find(s => s.time === '10:00');
    assert.equal(slot1000.available, true);

    // Guest 1 books 10:00
    const book1 = await guest1.request('POST', '/api/appointments', {
      patient: 'Riya Kapoor',
      phone: '9876543210',
      doctorId: 'doc-2',
      date,
      time: '10:00',
      visitType: 'video',
      reason: 'Checkup'
    });
    assert.equal(book1.status, 201);
    assert.match(book1.json.appointment.bookingCode, /^CN-/);

    // Guest 2 tries to double-book same slot -> 409 Conflict
    const bookConflict = await guest2.request('POST', '/api/appointments', {
      patient: 'Another User',
      phone: '9988776655',
      doctorId: 'doc-2',
      date,
      time: '10:00'
    });
    assert.equal(bookConflict.status, 409);

    // Verify slot is marked unavailable
    const slotsAfter = await guest2.request('GET', `/api/doctors/doc-2/slots?date=${date}`);
    assert.equal(slotsAfter.json.slots.find(s => s.time === '10:00').available, false);

    // Guest 1 reschedules to 11:00
    const apptId = book1.json.appointment.id;
    const resched = await guest1.request('PATCH', `/api/appointments/${apptId}`, {
      date,
      time: '11:00'
    });
    assert.equal(resched.status, 200);
    assert.equal(resched.json.appointment.status, 'rescheduled');
    assert.equal(resched.json.appointment.time, '11:00');

    // Old 10:00 slot should now be free again!
    const slotsAfterResched = await guest2.request('GET', `/api/doctors/doc-2/slots?date=${date}`);
    assert.equal(slotsAfterResched.json.slots.find(s => s.time === '10:00').available, true);
    assert.equal(slotsAfterResched.json.slots.find(s => s.time === '11:00').available, false);

    // Guest 1 registers -> guest appointment merges to new user account!
    const reg = await guest1.request('POST', '/api/auth/register', {
      name: 'Riya Kapoor',
      email: 'riya@example.com',
      phone: '9876543210',
      password: 'Password123!'
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.user.email, 'riya@example.com');

    const myAppts = await guest1.request('GET', '/api/appointments');
    assert.equal(myAppts.status, 200);
    assert.equal(myAppts.json.appointments.length, 1);
    assert.equal(myAppts.json.appointments[0].id, apptId);

    // Cancel frees 11:00 slot
    const cancel = await guest1.request('PATCH', `/api/appointments/${apptId}`, { status: 'cancelled' });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.json.appointment.status, 'cancelled');

    const slotsAfterCancel = await guest2.request('GET', `/api/doctors/doc-2/slots?date=${date}`);
    assert.equal(slotsAfterCancel.json.slots.find(s => s.time === '11:00').available, true);
  } finally {
    await srv.close();
  }
});

test('Auth Demo Login, Profile Update, Vitals, Reminders, SOS, and Contact', async () => {
  const srv = await startTestServer();
  try {
    const client = new CookieClient(srv.baseUrl);

    const login = await client.request('POST', '/api/auth/login', {
      email: 'aarav@carenova.in',
      password: 'CareNova123!'
    });
    assert.equal(login.status, 200);
    assert.equal(login.json.user.name, 'Aarav Sharma');

    const patchProf = await client.request('PATCH', '/api/auth/me', {
      age: 30,
      bloodGroup: 'B+',
      allergies: 'None'
    });
    assert.equal(patchProf.status, 200);
    assert.equal(patchProf.json.user.age, 30);

    // Vitals
    const addVital = await client.request('POST', '/api/vitals', {
      heightCm: 175,
      weightKg: 70,
      bpSystolic: 120,
      bpDiastolic: 78,
      sugarMgDl: 92,
      tempF: 98.4
    });
    assert.equal(addVital.status, 201);
    assert.equal(addVital.json.vital.bmi, 22.9);
    assert.equal(addVital.json.vital.bmiCategory, 'Normal weight');

    // Reminders
    const addRem = await client.request('POST', '/api/reminders', {
      medicineName: 'Omega-3',
      dosage: '1 capsule',
      timeOfDay: '20:00',
      frequency: 'After dinner'
    });
    assert.equal(addRem.status, 201);
    const toggleRem = await client.request('PATCH', `/api/reminders/${addRem.json.reminder.id}`, {
      takenToday: true
    });
    assert.equal(toggleRem.status, 200);
    assert.equal(toggleRem.json.reminder.takenToday, true);

    // SOS
    const sos = await client.request('POST', '/api/emergency-requests', {
      callerName: 'Aarav Sharma',
      phone: '9876543210',
      locationText: 'Malviya Nagar, Jaipur',
      emergencyType: 'Cardiac / Chest Pain',
      lat: 26.868,
      lng: 75.819
    });
    assert.equal(sos.status, 201);
    assert.equal(sos.json.request.nearestHospital.name, 'Fortis Escorts Hospital');

    // Contact
    const contact = await client.request('POST', '/api/contact', {
      name: 'Aarav Sharma',
      email: 'aarav@carenova.in',
      topic: 'Appointment Help',
      message: 'Need help scheduling a follow-up cardiology visit.'
    });
    assert.equal(contact.status, 201);
    assert.equal(contact.json.ok, true);

    // Logout
    const logout = await client.request('POST', '/api/auth/logout');
    assert.equal(logout.status, 200);
    const meAfter = await client.request('GET', '/api/auth/me');
    assert.equal(meAfter.json.user, null);
  } finally {
    await srv.close();
  }
});
