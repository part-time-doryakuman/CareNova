import crypto from 'node:crypto';
import {
  EMAIL_RE,
  ISO_DATE_RE,
  TIME_RE,
  appendSetCookie,
  cleanPhone,
  haversineKm,
  isValidPhone,
  parseCookies,
  parseJsonBody,
  sendError,
  sendJson,
  serializeCookie,
  todayLocalISO
} from '../utils/http.js';
import {
  generateBookingCode,
  generateSessionToken,
  hashPassword,
  hashToken,
  newGuestId,
  signGuestId,
  verifyPassword,
  verifySignedGuestId
} from '../utils/auth.js';
import { analyzeSymptomsDetailed } from '../services/symptomEngine.js';
import { evaluateVitals } from '../services/healthMetrics.js';

const SESSION_COOKIE = 'carenova_session';
const GUEST_COOKIE = 'carenova_guest';
const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    age: row.age ?? null,
    bloodGroup: row.blood_group || '',
    allergies: row.allergies || '',
    emergencyContact: row.emergency_contact || '',
    role: row.role,
    createdAt: row.created_at
  };
}

function formatDoctor(row, lat = null, lng = null) {
  let slots = [];
  try { slots = JSON.parse(row.slots_json || '[]'); } catch { slots = []; }
  const out = {
    id: row.id,
    name: row.name,
    specialty: row.specialty,
    tagLabel: row.tag_label,
    qualifications: row.qualifications,
    experienceYears: row.experience_years,
    fee: row.fee,
    timings: row.timings,
    bio: row.bio,
    address: row.address,
    phone: row.phone,
    website: row.website || null,
    rating: Number(Number(row.rating).toFixed(1)),
    reviewCount: row.review_count || 0,
    lat: row.lat,
    lng: row.lng,
    videoAvailable: Boolean(row.video_available),
    slots
  };
  if (lat !== null && lng !== null) {
    out.distanceKm = Number(haversineKm(lat, lng, row.lat, row.lng).toFixed(2));
  }
  return out;
}

function formatHospital(row, lat = null, lng = null) {
  let specialties = [];
  try { specialties = JSON.parse(row.specialties_json || '[]'); } catch { specialties = []; }
  const out = {
    id: row.id,
    name: row.name,
    address: row.address,
    phone: row.phone,
    emergencyPhone: row.emergency_phone,
    website: row.website || null,
    rating: Number(Number(row.rating).toFixed(1)),
    beds: row.beds,
    icuBeds: row.icu_beds,
    type: row.type,
    emergency24x7: Boolean(row.emergency_24x7),
    ambulanceAvailable: Boolean(row.ambulance_available),
    specialties,
    lat: row.lat,
    lng: row.lng
  };
  if (lat !== null && lng !== null) {
    out.distanceKm = Number(haversineKm(lat, lng, row.lat, row.lng).toFixed(2));
  }
  return out;
}

function formatAppointment(row) {
  return {
    id: row.id,
    bookingCode: row.booking_code,
    doctorId: row.doctor_id,
    doctor: row.doctor_name,
    doctorAddress: row.doctor_address || '',
    doctorPhone: row.doctor_phone || '',
    specialty: row.doctor_specialty || '',
    patient: row.patient_name,
    phone: row.patient_phone,
    visitType: row.visit_type,
    date: row.date,
    time: row.time,
    reason: row.reason || '',
    fee: row.fee,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function resolveIdentity(req, res, db, createGuestIfMissing = false) {
  const cookies = parseCookies(req.headers.cookie || '');
  let token = cookies[SESSION_COOKIE] || '';
  const authHeader = req.headers.authorization || '';
  if (!token && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }

  let user = null;
  if (token) {
    const tokenHash = hashToken(token);
    const row = db.prepare(`
      SELECT u.* FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > datetime('now')
    `).get(tokenHash);
    if (row) user = sanitizeUser(row);
  }

  let guestId = verifySignedGuestId(cookies[GUEST_COOKIE]);
  if (!user && !guestId && createGuestIfMissing) {
    guestId = newGuestId();
    appendSetCookie(
      res,
      serializeCookie(GUEST_COOKIE, signGuestId(guestId), {
        maxAge: SESSION_MAX_AGE_SEC,
        httpOnly: true,
        sameSite: 'Lax'
      })
    );
  }

  return { user, guestId, token };
}

function createSession(res, db, userId) {
  const rawToken = generateSessionToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SEC * 1000)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)
  `).run(tokenHash, userId, expiresAt);

  appendSetCookie(
    res,
    serializeCookie(SESSION_COOKIE, rawToken, {
      maxAge: SESSION_MAX_AGE_SEC,
      httpOnly: true,
      sameSite: 'Lax'
    })
  );
  return rawToken;
}

function mergeGuestRecords(db, guestId, userId) {
  if (!guestId || !userId) return;
  const tables = ['appointments', 'symptom_checks', 'health_vitals', 'med_reminders', 'emergency_requests'];
  for (const tbl of tables) {
    db.prepare(`UPDATE ${tbl} SET user_id = ?, guest_id = NULL WHERE guest_id = ? AND user_id IS NULL`).run(userId, guestId);
  }
}

function ownershipClause(identity) {
  if (identity.user) {
    return { sql: 'user_id = ?', params: [identity.user.id] };
  }
  if (identity.guestId) {
    return { sql: 'guest_id = ? AND user_id IS NULL', params: [identity.guestId] };
  }
  return null;
}

function currentLocalHHMM() {
  const now = new Date();
  return String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
}

function parseCoords(searchParams) {
  const latStr = searchParams.get('lat');
  const lngStr = searchParams.get('lng');
  if (latStr === null || lngStr === null || latStr === '' || lngStr === '') return { lat: null, lng: null };
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { lat: null, lng: null };
  }
  return { lat, lng };
}

export async function handleApiRequest(req, res, url, db) {
  const pathname = url.pathname;
  const method = req.method.toUpperCase();

  // ── HEALTH ──────────────────────────────────────────────────────────────────
  if (method === 'GET' && pathname === '/api/health') {
    const doctors = db.prepare('SELECT COUNT(*) AS c FROM doctors').get().c;
    const hospitals = db.prepare('SELECT COUNT(*) AS c FROM hospitals').get().c;
    const specialties = db.prepare('SELECT COUNT(DISTINCT specialty) AS c FROM doctors').get().c;
    const activeAppointments = db.prepare("SELECT COUNT(*) AS c FROM appointments WHERE status != 'cancelled'").get().c;
    return sendJson(res, 200, {
      ok: true,
      service: 'CareNova Node.js Backend',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      counts: { doctors, hospitals, specialties, activeAppointments }
    });
  }

  // ── AUTH ────────────────────────────────────────────────────────────────────
  if (method === 'GET' && pathname === '/api/auth/me') {
    const identity = resolveIdentity(req, res, db, false);
    return sendJson(res, 200, { user: identity.user });
  }

  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = await parseJsonBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    const age = body.age !== undefined && body.age !== '' && body.age !== null ? Number(body.age) : null;
    const bloodGroup = String(body.bloodGroup || '').trim().slice(0, 10);
    const allergies = String(body.allergies || '').trim().slice(0, 200);
    const emergencyContact = String(body.emergencyContact || '').trim().slice(0, 40);

    const errors = {};
    if (name.length < 2) errors.name = 'Please enter your full name (at least 2 characters).';
    if (!EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
    if (!isValidPhone(phone)) errors.phone = 'Enter a valid 10-digit phone number.';
    if (password.length < 6) errors.password = 'Password must be at least 6 characters.';
    if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) {
      errors.age = 'Age must be between 1 and 120.';
    }
    if (Object.keys(errors).length) {
      return sendError(res, 400, 'Please fix the highlighted registration fields.', errors);
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return sendError(res, 409, 'An account with this email already exists. Please log in instead.');
    }

    const userId = 'u_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const passwordHash = hashPassword(password);
    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, age, blood_group, allergies, emergency_contact)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, name, email, phone, passwordHash, age, bloodGroup, allergies, emergencyContact);

    const identity = resolveIdentity(req, res, db, false);
    mergeGuestRecords(db, identity.guestId, userId);

    const token = createSession(res, db, userId);
    const user = sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
    return sendJson(res, 201, { user, token });
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await parseJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      return sendError(res, 400, 'Email and password are required.');
    }

    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!row || !verifyPassword(password, row.password_hash)) {
      return sendError(res, 401, 'Invalid email or password.');
    }

    const identity = resolveIdentity(req, res, db, false);
    mergeGuestRecords(db, identity.guestId, row.id);

    const token = createSession(res, db, row.id);
    return sendJson(res, 200, { user: sanitizeUser(row), token });
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const identity = resolveIdentity(req, res, db, false);
    if (identity.token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(identity.token));
    }
    appendSetCookie(
      res,
      serializeCookie(SESSION_COOKIE, '', { maxAge: 0, httpOnly: true, sameSite: 'Lax' })
    );
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'PATCH' && pathname === '/api/auth/me') {
    const identity = resolveIdentity(req, res, db, false);
    if (!identity.user) {
      return sendError(res, 401, 'Please log in to update your profile.');
    }
    const body = await parseJsonBody(req);
    const name = body.name !== undefined ? String(body.name).trim() : identity.user.name;
    const phone = body.phone !== undefined ? String(body.phone).trim() : identity.user.phone;
    const age = body.age === '' || body.age === null
      ? null
      : (body.age !== undefined ? Number(body.age) : identity.user.age);
    const bloodGroup = body.bloodGroup !== undefined ? String(body.bloodGroup).trim().slice(0, 10) : identity.user.bloodGroup;
    const allergies = body.allergies !== undefined ? String(body.allergies).trim().slice(0, 200) : identity.user.allergies;
    const emergencyContact = body.emergencyContact !== undefined
      ? String(body.emergencyContact).trim().slice(0, 40)
      : identity.user.emergencyContact;

    const errors = {};
    if (name.length < 2) errors.name = 'Please enter your full name.';
    if (!isValidPhone(phone)) errors.phone = 'Enter a valid 10-digit phone number.';
    if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) errors.age = 'Enter a valid age (1–120).';
    if (Object.keys(errors).length) return sendError(res, 400, 'Invalid profile data.', errors);

    db.prepare(`
      UPDATE users
      SET name = ?, phone = ?, age = ?, blood_group = ?, allergies = ?, emergency_contact = ?
      WHERE id = ?
    `).run(name, phone, age, bloodGroup, allergies, emergencyContact, identity.user.id);

    const updated = sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(identity.user.id));
    return sendJson(res, 200, { user: updated });
  }

  // ── DOCTORS ─────────────────────────────────────────────────────────────────
  if (method === 'GET' && pathname === '/api/doctors') {
    const specialty = (url.searchParams.get('specialty') || 'all').trim().toLowerCase();
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const videoOnly = url.searchParams.get('videoOnly') === 'true' || url.searchParams.get('videoOnly') === '1';
    const sortBy = (url.searchParams.get('sort') || '').trim().toLowerCase();
    const { lat, lng } = parseCoords(url.searchParams);

    let rows = db.prepare('SELECT * FROM doctors').all();
    rows = rows.filter(d => {
      if (specialty !== 'all' && d.specialty !== specialty) return false;
      if (videoOnly && !d.video_available) return false;
      if (q) {
        const hay = `${d.name} ${d.address} ${d.tag_label} ${d.qualifications} ${d.bio}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const formatted = rows.map(r => formatDoctor(r, lat, lng));
    if ((sortBy === 'distance' || (lat !== null && lng !== null && !sortBy)) && lat !== null && lng !== null) {
      formatted.sort((a, b) => a.distanceKm - b.distanceKm);
    } else if (sortBy === 'rating') {
      formatted.sort((a, b) => b.rating - a.rating);
    } else if (sortBy === 'fee') {
      formatted.sort((a, b) => a.fee - b.fee);
    }

    const specialties = db.prepare('SELECT DISTINCT specialty, tag_label FROM doctors').all();
    return sendJson(res, 200, { doctors: formatted, specialties });
  }

  const docMatch = pathname.match(/^\/api\/doctors\/([^/]+)$/);
  if (method === 'GET' && docMatch) {
    const doctorId = decodeURIComponent(docMatch[1]);
    const row = db.prepare('SELECT * FROM doctors WHERE id = ?').get(doctorId);
    if (!row) return sendError(res, 404, 'Doctor not found.');
    const reviews = db.prepare(`
      SELECT id, author_name AS authorName, rating, comment, created_at AS createdAt
      FROM doctor_reviews
      WHERE doctor_id = ?
      ORDER BY created_at DESC, rowid DESC
      LIMIT 30
    `).all(doctorId);
    return sendJson(res, 200, { doctor: formatDoctor(row), reviews });
  }

  const slotsMatch = pathname.match(/^\/api\/doctors\/([^/]+)\/slots$/);
  if (method === 'GET' && slotsMatch) {
    const doctorId = decodeURIComponent(slotsMatch[1]);
    const row = db.prepare('SELECT id, name, slots_json FROM doctors WHERE id = ?').get(doctorId);
    if (!row) return sendError(res, 404, 'Doctor not found.');

    const date = (url.searchParams.get('date') || todayLocalISO()).trim();
    if (!ISO_DATE_RE.test(date)) {
      return sendError(res, 400, 'Date must be formatted as YYYY-MM-DD.');
    }

    const baseSlots = JSON.parse(row.slots_json || '[]');
    const bookedRows = db.prepare(`
      SELECT time FROM appointments
      WHERE doctor_id = ? AND date = ? AND status != 'cancelled'
    `).all(doctorId, date);
    const bookedSet = new Set(bookedRows.map(r => r.time));
    const today = todayLocalISO();
    const nowHHMM = currentLocalHHMM();

    const slots = baseSlots.map(time => {
      const isPast = date < today || (date === today && time <= nowHHMM);
      const isBooked = bookedSet.has(time);
      return {
        time,
        available: !isPast && !isBooked,
        isPast,
        isBooked
      };
    });

    return sendJson(res, 200, { doctorId, doctorName: row.name, date, slots });
  }

  const reviewMatch = pathname.match(/^\/api\/doctors\/([^/]+)\/reviews$/);
  if (method === 'POST' && reviewMatch) {
    const doctorId = decodeURIComponent(reviewMatch[1]);
    const doc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(doctorId);
    if (!doc) return sendError(res, 404, 'Doctor not found.');

    const identity = resolveIdentity(req, res, db, false);
    const body = await parseJsonBody(req);
    const authorName = identity.user ? identity.user.name : String(body.authorName || '').trim();
    const rating = Number(body.rating);
    const comment = String(body.comment || '').trim();

    if (authorName.length < 2) return sendError(res, 400, 'Please enter your name (at least 2 characters).');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return sendError(res, 400, 'Rating must be between 1 and 5.');
    if (comment.length < 4 || comment.length > 500) return sendError(res, 400, 'Review comment must be between 4 and 500 characters.');

    const reviewId = 'rev_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
    db.prepare(`
      INSERT INTO doctor_reviews (id, doctor_id, user_id, author_name, rating, comment)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(reviewId, doctorId, identity.user?.id || null, authorName, rating, comment);

    const agg = db.prepare(`
      SELECT COUNT(*) AS cnt, AVG(rating) AS avgRating FROM doctor_reviews WHERE doctor_id = ?
    `).get(doctorId);
    const newCount = agg.cnt;
    const updatedRating = Number(((doc.rating * 3 + agg.avgRating * newCount) / (3 + newCount)).toFixed(1));

    db.prepare('UPDATE doctors SET rating = ?, review_count = ? WHERE id = ?').run(updatedRating, newCount, doctorId);
    const createdReview = db.prepare(`
      SELECT id, author_name AS authorName, rating, comment, created_at AS createdAt
      FROM doctor_reviews WHERE id = ?
    `).get(reviewId);

    return sendJson(res, 201, {
      review: createdReview,
      doctorRating: updatedRating,
      reviewCount: newCount
    });
  }

  // ── HOSPITALS ───────────────────────────────────────────────────────────────
  if (method === 'GET' && pathname === '/api/hospitals') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const emergencyOnly = url.searchParams.get('emergencyOnly') === 'true' || url.searchParams.get('emergencyOnly') === '1';
    const ambulanceOnly = url.searchParams.get('ambulanceOnly') === 'true' || url.searchParams.get('ambulanceOnly') === '1';
    const { lat, lng } = parseCoords(url.searchParams);

    let rows = db.prepare('SELECT * FROM hospitals').all();
    rows = rows.filter(h => {
      if (emergencyOnly && !h.emergency_24x7) return false;
      if (ambulanceOnly && !h.ambulance_available) return false;
      if (q) {
        const hay = `${h.name} ${h.address} ${h.type} ${h.specialties_json}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const hospitals = rows.map(r => formatHospital(r, lat, lng));
    if (lat !== null && lng !== null) {
      hospitals.sort((a, b) => a.distanceKm - b.distanceKm);
    }
    return sendJson(res, 200, { hospitals });
  }

  // ── SYMPTOM CHECKER ─────────────────────────────────────────────────────────
  if (method === 'POST' && pathname === '/api/symptoms/analyze') {
    const identity = resolveIdentity(req, res, db, true);
    const body = await parseJsonBody(req);
    const symptoms = String(body.symptoms || '').trim();
    if (symptoms.length < 2) {
      return sendError(res, 400, 'Please describe at least one symptom.');
    }

    const durationDays = body.durationDays !== undefined && body.durationDays !== '' ? Number(body.durationDays) : null;
    const severitySelf = ['mild', 'moderate', 'severe'].includes(body.severitySelf) ? body.severitySelf : 'moderate';
    const age = body.age !== undefined && body.age !== '' ? Number(body.age) : (identity.user?.age ?? null);

    const analysis = analyzeSymptomsDetailed({ text: symptoms, durationDays, severitySelf, age });
    const checkId = 'sym_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
    const topTitle = analysis.matches[0]?.title || 'Unclassified symptom inquiry';

    db.prepare(`
      INSERT INTO symptom_checks (
        id, user_id, guest_id, symptoms_text, duration_days, severity_self,
        top_condition, urgency, recommended_specialty, result_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      checkId,
      identity.user?.id || null,
      identity.user ? null : identity.guestId,
      symptoms.slice(0, 500),
      analysis.durationDays,
      severitySelf,
      topTitle,
      analysis.overallUrgency,
      analysis.recommendedSpecialty,
      JSON.stringify(analysis)
    );

    return sendJson(res, 200, { checkId, ...analysis });
  }

  if (method === 'GET' && pathname === '/api/symptoms/history') {
    const identity = resolveIdentity(req, res, db, false);
    const own = ownershipClause(identity);
    if (!own) return sendJson(res, 200, { history: [] });

    const rows = db.prepare(`
      SELECT id, symptoms_text AS symptoms, duration_days AS durationDays, severity_self AS severitySelf,
             top_condition AS topCondition, urgency, recommended_specialty AS recommendedSpecialty,
             created_at AS createdAt
      FROM symptom_checks
      WHERE ${own.sql}
      ORDER BY created_at DESC, rowid DESC
      LIMIT 15
    `).all(...own.params);

    return sendJson(res, 200, { history: rows });
  }

  const symDelMatch = pathname.match(/^\/api\/symptoms\/history\/([^/]+)$/);
  if (method === 'DELETE' && symDelMatch) {
    const id = decodeURIComponent(symDelMatch[1]);
    const identity = resolveIdentity(req, res, db, false);
    const own = ownershipClause(identity);
    if (!own) return sendError(res, 404, 'Record not found.');
    const info = db.prepare(`DELETE FROM symptom_checks WHERE id = ? AND ${own.sql}`).run(id, ...own.params);
    if (!info.changes) return sendError(res, 404, 'Symptom check not found.');
    return sendJson(res, 200, { ok: true });
  }

  // ── APPOINTMENTS ────────────────────────────────────────────────────────────
  if (method === 'GET' && pathname === '/api/appointments') {
    const identity = resolveIdentity(req, res, db, false);
    const own = ownershipClause(identity);
    if (!own) return sendJson(res, 200, { appointments: [] });

    const apptWhere = identity.user ? 'a.user_id = ?' : 'a.guest_id = ? AND a.user_id IS NULL';
    const rows = db.prepare(`
      SELECT a.*, d.address AS doctor_address, d.phone AS doctor_phone, d.specialty AS doctor_specialty
      FROM appointments a
      LEFT JOIN doctors d ON d.id = a.doctor_id
      WHERE ${apptWhere}
      ORDER BY a.date ASC, a.time ASC, a.created_at DESC
    `).all(...own.params);

    return sendJson(res, 200, { appointments: rows.map(formatAppointment) });
  }

  if (method === 'POST' && pathname === '/api/appointments') {
    const identity = resolveIdentity(req, res, db, true);
    const body = await parseJsonBody(req);

    const patient = String(body.patient || body.patientName || '').trim();
    const phone = String(body.phone || body.patientPhone || '').trim();
    const doctorIdInput = String(body.doctorId || '').trim();
    const doctorNameInput = String(body.doctor || '').trim();
    const date = String(body.date || '').trim();
    const time = String(body.time || '').trim();
    const visitType = body.visitType === 'video' ? 'video' : 'in-person';
    const reason = String(body.reason || '').trim().slice(0, 300);

    const doctorRow = doctorIdInput
      ? db.prepare('SELECT * FROM doctors WHERE id = ?').get(doctorIdInput)
      : db.prepare('SELECT * FROM doctors WHERE name = ?').get(doctorNameInput);

    const errors = {};
    if (patient.length < 2) errors.patientName = 'Please enter the patient name.';
    if (!isValidPhone(phone)) errors.patientPhone = 'Enter a valid 10-digit phone number.';
    if (!doctorRow) errors.doctorSelect = 'Please select a valid doctor.';
    if (!ISO_DATE_RE.test(date)) errors.appointmentDate = 'Choose a valid date (YYYY-MM-DD).';
    else if (date < todayLocalISO()) errors.appointmentDate = 'Pick today or a future date.';
    if (!TIME_RE.test(time)) errors.appointmentTime = 'Choose a valid time (HH:MM).';
    else if (date === todayLocalISO() && time < currentLocalHHMM()) {
      errors.appointmentTime = 'That time has already passed today.';
    }

    if (Object.keys(errors).length) {
      return sendError(res, 400, 'Please check the appointment form fields.', errors);
    }

    if (visitType === 'video' && !doctorRow.video_available) {
      return sendError(res, 400, `${doctorRow.name} currently accepts in-clinic visits only.`);
    }

    // Check slot conflict
    const conflict = db.prepare(`
      SELECT id FROM appointments
      WHERE doctor_id = ? AND date = ? AND time = ? AND status != 'cancelled'
    `).get(doctorRow.id, date, time);
    if (conflict) {
      return sendError(res, 409, `The ${time} slot on ${date} with ${doctorRow.name} is already booked. Please choose another time.`);
    }

    const apptId = 'appt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
    let bookingCode = generateBookingCode();
    while (db.prepare('SELECT id FROM appointments WHERE booking_code = ?').get(bookingCode)) {
      bookingCode = generateBookingCode();
    }

    db.prepare(`
      INSERT INTO appointments (
        id, booking_code, user_id, guest_id, doctor_id, doctor_name,
        patient_name, patient_phone, visit_type, date, time, reason, fee, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')
    `).run(
      apptId,
      bookingCode,
      identity.user?.id || null,
      identity.user ? null : identity.guestId,
      doctorRow.id,
      doctorRow.name,
      patient,
      phone,
      visitType,
      date,
      time,
      reason,
      doctorRow.fee
    );

    const created = db.prepare(`
      SELECT a.*, d.address AS doctor_address, d.phone AS doctor_phone, d.specialty AS doctor_specialty
      FROM appointments a
      LEFT JOIN doctors d ON d.id = a.doctor_id
      WHERE a.id = ?
    `).get(apptId);

    return sendJson(res, 201, { appointment: formatAppointment(created) });
  }

  const apptMatch = pathname.match(/^\/api\/appointments\/([^/]+)$/);
  if (method === 'PATCH' && apptMatch) {
    const apptId = decodeURIComponent(apptMatch[1]);
    const identity = resolveIdentity(req, res, db, false);
    const own = ownershipClause(identity);
    if (!own) return sendError(res, 401, 'No active session found for this appointment.');

    const existing = db.prepare(`SELECT * FROM appointments WHERE id = ? AND ${own.sql}`).get(apptId, ...own.params);
    if (!existing) return sendError(res, 404, 'Appointment not found.');

    const body = await parseJsonBody(req);
    const nextStatus = body.status !== undefined ? String(body.status) : existing.status;
    if (!['confirmed', 'rescheduled', 'cancelled', 'completed'].includes(nextStatus)) {
      return sendError(res, 400, 'Invalid appointment status.');
    }

    const nextDate = body.date !== undefined ? String(body.date).trim() : existing.date;
    const nextTime = body.time !== undefined ? String(body.time).trim() : existing.time;
    const nextReason = body.reason !== undefined ? String(body.reason).trim().slice(0, 300) : existing.reason;
    const nextVisitType = body.visitType !== undefined ? (body.visitType === 'video' ? 'video' : 'in-person') : existing.visit_type;

    if (nextStatus === 'confirmed' || nextStatus === 'rescheduled') {
      if (!ISO_DATE_RE.test(nextDate) || nextDate < todayLocalISO()) {
        return sendError(res, 400, 'Pick today or a future date.');
      }
      if (!TIME_RE.test(nextTime) || (nextDate === todayLocalISO() && nextTime < currentLocalHHMM())) {
        return sendError(res, 400, 'Pick a valid future time slot.');
      }
      const conflict = db.prepare(`
        SELECT id FROM appointments
        WHERE doctor_id = ? AND date = ? AND time = ? AND status != 'cancelled' AND id != ?
      `).get(existing.doctor_id, nextDate, nextTime, apptId);
      if (conflict) {
        return sendError(res, 409, `The ${nextTime} slot on ${nextDate} is already booked.`);
      }
    }

    const effectiveStatus = (body.date !== undefined || body.time !== undefined) && nextStatus !== 'cancelled'
      ? 'rescheduled'
      : nextStatus;

    db.prepare(`
      UPDATE appointments
      SET date = ?, time = ?, visit_type = ?, reason = ?, status = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(nextDate, nextTime, nextVisitType, nextReason, effectiveStatus, apptId);

    const updated = db.prepare(`
      SELECT a.*, d.address AS doctor_address, d.phone AS doctor_phone, d.specialty AS doctor_specialty
      FROM appointments a
      LEFT JOIN doctors d ON d.id = a.doctor_id
      WHERE a.id = ?
    `).get(apptId);

    return sendJson(res, 200, { appointment: formatAppointment(updated) });
  }

  if (method === 'DELETE' && apptMatch) {
    const apptId = decodeURIComponent(apptMatch[1]);
    const identity = resolveIdentity(req, res, db, false);
    const own = ownershipClause(identity);
    if (!own) return sendError(res, 404, 'Appointment not found.');

    const info = db.prepare(`DELETE FROM appointments WHERE id = ? AND ${own.sql}`).run(apptId, ...own.params);
    if (!info.changes) return sendError(res, 404, 'Appointment not found.');
    return sendJson(res, 200, { ok: true, id: apptId });
  }

  // ── HEALTH VITALS & BMI TRACKER ─────────────────────────────────────────────
  if (method === 'GET' && pathname === '/api/vitals') {
    const identity = resolveIdentity(req, res, db, false);
    const own = ownershipClause(identity);
    if (!own) return sendJson(res, 200, { vitals: [] });

    const rows = db.prepare(`
      SELECT id, height_cm AS heightCm, weight_kg AS weightKg, bmi, bmi_category AS bmiCategory,
             bp_systolic AS bpSystolic, bp_diastolic AS bpDiastolic, sugar_mg_dl AS sugarMgDl,
             temp_f AS tempF, notes, recorded_at AS recordedAt
      FROM health_vitals
      WHERE ${own.sql}
      ORDER BY recorded_at DESC, rowid DESC
      LIMIT 20
    `).all(...own.params);

    const vitals = rows.map(r => ({
      ...r,
      ...evaluateVitals({
        heightCm: r.heightCm,
        weightKg: r.weightKg,
        bpSystolic: r.bpSystolic,
        bpDiastolic: r.bpDiastolic,
        sugarMgDl: r.sugarMgDl,
        tempF: r.tempF
      })
    }));

    return sendJson(res, 200, { vitals });
  }

  if (method === 'POST' && pathname === '/api/vitals') {
    const identity = resolveIdentity(req, res, db, true);
    const body = await parseJsonBody(req);

    const num = v => (v === '' || v === null || v === undefined ? null : Number(v));
    const heightCm = num(body.heightCm);
    const weightKg = num(body.weightKg);
    const bpSystolic = num(body.bpSystolic);
    const bpDiastolic = num(body.bpDiastolic);
    const sugarMgDl = num(body.sugarMgDl);
    const tempF = num(body.tempF);
    const notes = String(body.notes || '').trim().slice(0, 200);

    if (
      heightCm === null && weightKg === null &&
      bpSystolic === null && sugarMgDl === null && tempF === null
    ) {
      return sendError(res, 400, 'Enter at least one health measurement (height/weight, BP, sugar, or temperature).');
    }

    if (heightCm !== null && (!Number.isFinite(heightCm) || heightCm < 40 || heightCm > 260)) {
      return sendError(res, 400, 'Height must be between 40 and 260 cm.');
    }
    if (weightKg !== null && (!Number.isFinite(weightKg) || weightKg < 2 || weightKg > 350)) {
      return sendError(res, 400, 'Weight must be between 2 and 350 kg.');
    }
    if ((bpSystolic !== null || bpDiastolic !== null) &&
      (!Number.isFinite(bpSystolic) || !Number.isFinite(bpDiastolic) || bpSystolic < 50 || bpSystolic > 280 || bpDiastolic < 30 || bpDiastolic > 180)) {
      return sendError(res, 400, 'Enter valid systolic (50–280) and diastolic (30–180) blood pressure values.');
    }
    if (sugarMgDl !== null && (!Number.isFinite(sugarMgDl) || sugarMgDl < 20 || sugarMgDl > 700)) {
      return sendError(res, 400, 'Blood sugar must be between 20 and 700 mg/dL.');
    }
    if (tempF !== null && (!Number.isFinite(tempF) || tempF < 90 || tempF > 110)) {
      return sendError(res, 400, 'Temperature must be between 90°F and 110°F.');
    }

    const evalRes = evaluateVitals({ heightCm, weightKg, bpSystolic, bpDiastolic, sugarMgDl, tempF });
    const id = 'vit_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);

    db.prepare(`
      INSERT INTO health_vitals (
        id, user_id, guest_id, height_cm, weight_kg, bmi, bmi_category,
        bp_systolic, bp_diastolic, sugar_mg_dl, temp_f, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      identity.user?.id || null,
      identity.user ? null : identity.guestId,
      heightCm, weightKg, evalRes.bmi, evalRes.bmiCategory,
      bpSystolic, bpDiastolic, sugarMgDl, tempF, notes
    );

    const row = db.prepare(`
      SELECT id, height_cm AS heightCm, weight_kg AS weightKg, bmi, bmi_category AS bmiCategory,
             bp_systolic AS bpSystolic, bp_diastolic AS bpDiastolic, sugar_mg_dl AS sugarMgDl,
             temp_f AS tempF, notes, recorded_at AS recordedAt
      FROM health_vitals WHERE id = ?
    `).get(id);

    return sendJson(res, 201, { vital: { ...row, ...evalRes } });
  }

  const vitalDelMatch = pathname.match(/^\/api\/vitals\/([^/]+)$/);
  if (method === 'DELETE' && vitalDelMatch) {
    const id = decodeURIComponent(vitalDelMatch[1]);
    const identity = resolveIdentity(req, res, db, false);
    const own = ownershipClause(identity);
    if (!own) return sendError(res, 404, 'Vital record not found.');
    const info = db.prepare(`DELETE FROM health_vitals WHERE id = ? AND ${own.sql}`).run(id, ...own.params);
    if (!info.changes) return sendError(res, 404, 'Vital record not found.');
    return sendJson(res, 200, { ok: true });
  }

  // ── MEDICINE & HYDRATION REMINDERS ──────────────────────────────────────────
  if (method === 'GET' && pathname === '/api/reminders') {
    const identity = resolveIdentity(req, res, db, false);
    const own = ownershipClause(identity);
    if (!own) return sendJson(res, 200, { reminders: [] });

    const today = todayLocalISO();
    const rows = db.prepare(`
      SELECT id, medicine_name AS medicineName, dosage, time_of_day AS timeOfDay,
             frequency, taken_today AS takenToday, last_taken_date AS lastTakenDate, created_at AS createdAt
      FROM med_reminders
      WHERE ${own.sql}
      ORDER BY time_of_day ASC, created_at DESC
    `).all(...own.params);

    const reminders = rows.map(r => ({
      ...r,
      takenToday: Boolean(r.takenToday) && r.lastTakenDate === today
    }));
    return sendJson(res, 200, { reminders });
  }

  if (method === 'POST' && pathname === '/api/reminders') {
    const identity = resolveIdentity(req, res, db, true);
    const body = await parseJsonBody(req);
    const medicineName = String(body.medicineName || '').trim();
    const dosage = String(body.dosage || '').trim();
    const timeOfDay = String(body.timeOfDay || '').trim();
    const frequency = String(body.frequency || 'Daily').trim().slice(0, 50);

    if (medicineName.length < 2) return sendError(res, 400, 'Please enter a medicine or reminder name.');
    if (!dosage) return sendError(res, 400, 'Please enter dosage or amount (e.g. 500mg or 1 tab).');
    if (!TIME_RE.test(timeOfDay)) return sendError(res, 400, 'Please select a valid time (HH:MM).');

    const id = 'rem_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
    db.prepare(`
      INSERT INTO med_reminders (id, user_id, guest_id, medicine_name, dosage, time_of_day, frequency)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      identity.user?.id || null,
      identity.user ? null : identity.guestId,
      medicineName.slice(0, 80),
      dosage.slice(0, 60),
      timeOfDay,
      frequency || 'Daily'
    );

    return sendJson(res, 201, {
      reminder: { id, medicineName, dosage, timeOfDay, frequency, takenToday: false }
    });
  }

  const remMatch = pathname.match(/^\/api\/reminders\/([^/]+)$/);
  if (method === 'PATCH' && remMatch) {
    const id = decodeURIComponent(remMatch[1]);
    const identity = resolveIdentity(req, res, db, false);
    const own = ownershipClause(identity);
    if (!own) return sendError(res, 404, 'Reminder not found.');

    const row = db.prepare(`SELECT * FROM med_reminders WHERE id = ? AND ${own.sql}`).get(id, ...own.params);
    if (!row) return sendError(res, 404, 'Reminder not found.');

    const body = await parseJsonBody(req);
    const taken = Boolean(body.takenToday);
    const today = todayLocalISO();
    db.prepare(`
      UPDATE med_reminders SET taken_today = ?, last_taken_date = ? WHERE id = ?
    `).run(taken ? 1 : 0, taken ? today : null, id);

    return sendJson(res, 200, {
      reminder: {
        id: row.id,
        medicineName: row.medicine_name,
        dosage: row.dosage,
        timeOfDay: row.time_of_day,
        frequency: row.frequency,
        takenToday: taken
      }
    });
  }

  if (method === 'DELETE' && remMatch) {
    const id = decodeURIComponent(remMatch[1]);
    const identity = resolveIdentity(req, res, db, false);
    const own = ownershipClause(identity);
    if (!own) return sendError(res, 404, 'Reminder not found.');
    const info = db.prepare(`DELETE FROM med_reminders WHERE id = ? AND ${own.sql}`).run(id, ...own.params);
    if (!info.changes) return sendError(res, 404, 'Reminder not found.');
    return sendJson(res, 200, { ok: true });
  }

  // ── EMERGENCY SOS & CALLBACK REQUESTS ───────────────────────────────────────
  if (method === 'POST' && pathname === '/api/emergency-requests') {
    const identity = resolveIdentity(req, res, db, true);
    const body = await parseJsonBody(req);
    const callerName = String(body.callerName || identity.user?.name || '').trim();
    const phone = String(body.phone || identity.user?.phone || '').trim();
    const locationText = String(body.locationText || 'Jaipur').trim();
    const emergencyType = String(body.emergencyType || 'Medical Emergency').trim().slice(0, 80);
    const notes = String(body.notes || '').trim().slice(0, 300);
    const lat = body.lat !== undefined && body.lat !== null ? Number(body.lat) : null;
    const lng = body.lng !== undefined && body.lng !== null ? Number(body.lng) : null;

    if (callerName.length < 2) return sendError(res, 400, 'Please enter caller or patient name.');
    if (!isValidPhone(phone)) return sendError(res, 400, 'Enter a valid 10-digit emergency phone number.');
    if (locationText.length < 2) return sendError(res, 400, 'Enter your current area or address.');

    // Find nearest 24x7 emergency hospital
    const hospitals = db.prepare('SELECT * FROM hospitals WHERE emergency_24x7 = 1').all();
    let nearest = hospitals[0] || null;
    if (Number.isFinite(lat) && Number.isFinite(lng) && hospitals.length) {
      nearest = hospitals
        .map(h => ({ h, dist: haversineKm(lat, lng, h.lat, h.lng) }))
        .sort((a, b) => a.dist - b.dist)[0].h;
    }

    const id = 'sos_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    db.prepare(`
      INSERT INTO emergency_requests (
        id, user_id, guest_id, caller_name, phone, location_text, lat, lng,
        emergency_type, notes, nearest_hospital, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'dispatched')
    `).run(
      id,
      identity.user?.id || null,
      identity.user ? null : identity.guestId,
      callerName,
      phone,
      locationText,
      Number.isFinite(lat) ? lat : null,
      Number.isFinite(lng) ? lng : null,
      emergencyType,
      notes,
      nearest ? `${nearest.name} (${nearest.emergency_phone})` : 'SMS Hospital (108)'
    );

    return sendJson(res, 201, {
      request: {
        id,
        callerName,
        phone,
        locationText,
        emergencyType,
        status: 'dispatched',
        nearestHospital: nearest ? formatHospital(nearest, Number.isFinite(lat) ? lat : null, Number.isFinite(lng) ? lng : null) : null
      }
    });
  }

  // ── CONTACT / CALLBACK INQUIRY ──────────────────────────────────────────────
  if (method === 'POST' && pathname === '/api/contact') {
    const body = await parseJsonBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim();
    const phone = String(body.phone || '').trim();
    const topic = String(body.topic || 'General Inquiry').trim().slice(0, 60);
    const message = String(body.message || '').trim();

    if (name.length < 2) return sendError(res, 400, 'Please enter your name.');
    if (!EMAIL_RE.test(email)) return sendError(res, 400, 'Please enter a valid email address.');
    if (phone && !isValidPhone(phone)) return sendError(res, 400, 'Phone number must be 10 digits if provided.');
    if (message.length < 8 || message.length > 1000) return sendError(res, 400, 'Message must be between 8 and 1000 characters.');

    const id = 'msg_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    db.prepare(`
      INSERT INTO contact_messages (id, name, email, phone, topic, message)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, name, email, phone, topic, message);

    return sendJson(res, 201, {
      ok: true,
      id,
      message: 'Thanks for reaching out! Our CareNova coordinator will reply shortly.'
    });
  }

  return sendError(res, 404, `API endpoint not found: ${method} ${pathname}`);
}
