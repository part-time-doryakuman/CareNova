import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from '../utils/auth.js';

export const DEFAULT_DB_PATH = path.join(process.cwd(), 'data', 'carenova.db');

export const SEED_DOCTORS = [
  {
    id: 'doc-1',
    name: 'Dr. Naresh Trehan – Manipal Hospitals',
    specialty: 'cardiology',
    tag_label: 'Cardiologist',
    qualifications: 'MBBS, MD, DM (Cardiology)',
    experience_years: 22,
    fee: 1000,
    timings: 'Mon–Sat · 09:30 AM – 05:30 PM',
    bio: 'Senior interventional cardiologist specializing in preventive cardiology, heart failure management, and echocardiography.',
    address: 'Sector 6, Vidhyadhar Nagar, Jaipur',
    phone: '+91-141-6677000',
    website: 'https://www.manipalhospitals.com/jaipur/',
    rating: 4.8,
    lat: 26.9560,
    lng: 75.8190,
    video_available: 1,
    slots: ['09:30', '10:00', '10:30', '11:00', '11:30', '15:00', '15:30', '16:00', '16:30', '17:00']
  },
  {
    id: 'doc-2',
    name: 'Amritam Heart Care – Dr. P.K. Goel',
    specialty: 'cardiology',
    tag_label: 'Cardiologist',
    qualifications: 'MBBS, MD (Medicine), DM (Cardiology)',
    experience_years: 18,
    fee: 800,
    timings: 'Mon–Sat · 10:00 AM – 06:00 PM',
    bio: 'Dedicated cardiac specialist for hypertension, arrhythmias, ECG evaluation, and non-invasive heart diagnostics.',
    address: 'C-19, Tonk Road, Near Durgapura, Jaipur',
    phone: '+91-141-2701234',
    website: 'https://amritamheartcare.com/cardiology',
    rating: 4.7,
    lat: 26.8610,
    lng: 75.8240,
    video_available: 1,
    slots: ['10:00', '10:30', '11:00', '11:30', '12:00', '16:00', '16:30', '17:00', '17:30']
  },
  {
    id: 'doc-3',
    name: 'CKS Hospitals Cardiology',
    specialty: 'cardiology',
    tag_label: 'Cardiologist',
    qualifications: 'MBBS, DNB (Cardiology)',
    experience_years: 15,
    fee: 750,
    timings: 'Mon–Sun · 09:00 AM – 06:30 PM',
    bio: '24/7 cardiac consultation & chest pain triage unit with angiography and cardiac rehab support.',
    address: 'Airport Plaza, Durgapura, Jaipur',
    phone: '+91-141-4914141',
    website: 'https://ckshospitals.com/top-10-cardiologist-in-jaipur/',
    rating: 4.6,
    lat: 26.8540,
    lng: 75.8060,
    video_available: 0,
    slots: ['09:00', '09:30', '10:30', '11:30', '12:30', '16:00', '17:00', '18:00']
  },
  {
    id: 'doc-4',
    name: 'MGM Hospital – Skin & Dermatology',
    specialty: 'skin',
    tag_label: 'Dermatologist',
    qualifications: 'MBBS, MD (Dermatology & Venereology)',
    experience_years: 12,
    fee: 600,
    timings: 'Mon–Sat · 09:30 AM – 04:30 PM',
    bio: 'Clinical dermatology, eczema, fungal infections, allergy patch testing, and pediatric skin care.',
    address: 'Riico Institutional Area, Sitapura, Jaipur',
    phone: '+91-141-2770777',
    website: 'https://www.mgmch.org/speciality/skin-specialist-in-jaipur',
    rating: 4.7,
    lat: 26.7870,
    lng: 75.8560,
    video_available: 1,
    slots: ['09:30', '10:00', '10:30', '11:00', '12:00', '14:30', '15:00', '15:30', '16:00']
  },
  {
    id: 'doc-5',
    name: 'Dr. Priya Sharma – Skin Clinic',
    specialty: 'skin',
    tag_label: 'Dermatologist',
    qualifications: 'MBBS, DDVL (Dermatology)',
    experience_years: 10,
    fee: 550,
    timings: 'Mon–Sat · 10:30 AM – 07:00 PM',
    bio: 'Acne management, urticaria/hives treatment, hair loss therapy, and dermatologic allergies.',
    address: 'C-Scheme, Ashok Marg, Jaipur',
    phone: '+91-141-2369999',
    website: null,
    rating: 4.5,
    lat: 26.9080,
    lng: 75.8020,
    video_available: 1,
    slots: ['10:30', '11:00', '11:30', '12:00', '16:30', '17:00', '17:30', '18:00', '18:30']
  },
  {
    id: 'doc-6',
    name: 'Dr. Anil Mehta – General Physician',
    specialty: 'general',
    tag_label: 'General Physician',
    qualifications: 'MBBS, MD (Internal Medicine)',
    experience_years: 16,
    fee: 450,
    timings: 'Mon–Sun · 09:00 AM – 08:00 PM',
    bio: 'Primary care physician for viral fevers, respiratory infections, diabetes, thyroid, and preventive checkups.',
    address: 'Malviya Nagar, Jaipur',
    phone: '+91-141-2524444',
    website: 'https://www.manipalhospitals.com/jaipur/',
    rating: 4.6,
    lat: 26.8630,
    lng: 75.8120,
    video_available: 1,
    slots: ['09:00', '09:30', '10:00', '11:00', '12:00', '17:00', '17:30', '18:00', '19:00', '19:30']
  },
  {
    id: 'doc-7',
    name: 'Sawai Man Singh Hospital (SMS) OPD',
    specialty: 'general',
    tag_label: 'Multi-Specialty',
    qualifications: 'Govt. Teaching Hospital OPD Panel',
    experience_years: 25,
    fee: 100,
    timings: 'Mon–Sat · 08:30 AM – 02:00 PM',
    bio: 'Premier public tertiary care outpatient department offering accessible general medicine and multi-specialty referrals.',
    address: 'J.L.N. Marg, Jaipur',
    phone: '+91-141-2560291',
    website: null,
    rating: 4.3,
    lat: 26.9124,
    lng: 75.8158,
    video_available: 0,
    slots: ['08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '13:00']
  },
  {
    id: 'doc-8',
    name: 'Fortis Escorts – Neurology Dept.',
    specialty: 'neuro',
    tag_label: 'Neurologist',
    qualifications: 'MBBS, MD, DM (Neurology)',
    experience_years: 19,
    fee: 950,
    timings: 'Mon–Sat · 10:00 AM – 05:00 PM',
    bio: 'Comprehensive care for chronic migraines, vertigo, seizures, neuropathy, and rapid stroke evaluation.',
    address: 'Jawahar Lal Nehru Marg, Malviya Nagar, Jaipur',
    phone: '+91-141-2547000',
    website: 'https://www.fortishealthcare.com/india/hospital-in-jaipur',
    rating: 4.8,
    lat: 26.8680,
    lng: 75.8190,
    video_available: 1,
    slots: ['10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:30', '16:30']
  },
  {
    id: 'doc-9',
    name: 'Dr. Rakesh Jain – Orthopedic Clinic',
    specialty: 'ortho',
    tag_label: 'Orthopedist',
    qualifications: 'MBBS, MS (Orthopedics)',
    experience_years: 14,
    fee: 600,
    timings: 'Mon–Sat · 09:30 AM – 06:30 PM',
    bio: 'Sports injuries, knee osteoarthritis, fracture care, physiotherapy guidance, and joint rehabilitation.',
    address: 'Vaishali Nagar, Jaipur',
    phone: '+91-141-4040404',
    website: 'https://www.manipalhospitals.com/jaipur/',
    rating: 4.5,
    lat: 26.9210,
    lng: 75.7410,
    video_available: 1,
    slots: ['09:30', '10:00', '10:30', '11:30', '16:30', '17:00', '17:30', '18:00']
  },
  {
    id: 'doc-10',
    name: 'Dr. Sunita Gupta – Ortho & Spine',
    specialty: 'ortho',
    tag_label: 'Orthopedist',
    qualifications: 'MBBS, MS (Ortho), Spine Fellowship',
    experience_years: 13,
    fee: 650,
    timings: 'Mon–Sat · 10:00 AM – 07:00 PM',
    bio: 'Back pain, cervical spondylosis, sciatica, posture correction, and bone density care.',
    address: 'Tonk Road, Pratap Nagar, Jaipur',
    phone: '+91-141-3500500',
    website: 'https://www.manipalhospitals.com/jaipur/',
    rating: 4.4,
    lat: 26.8490,
    lng: 75.8300,
    video_available: 1,
    slots: ['10:00', '10:30', '11:00', '12:00', '17:00', '17:30', '18:00', '18:30']
  }
];

export const SEED_HOSPITALS = [
  {
    id: 'hosp-1',
    name: 'Manipal Hospitals Jaipur',
    address: 'Sector 6, Vidhyadhar Nagar, Jaipur – 302039',
    phone: '+91-141-6677000',
    emergency_phone: '+91-141-6677999',
    website: 'https://www.manipalhospitals.com/jaipur/',
    rating: 4.8,
    beds: '350+ Beds',
    icu_beds: 65,
    type: 'Multi-Specialty',
    emergency_24x7: 1,
    ambulance_available: 1,
    specialties: ['Cardiology', 'Neurology', 'Orthopedics', 'Emergency & Trauma', 'Oncology'],
    lat: 26.9560,
    lng: 75.8190
  },
  {
    id: 'hosp-2',
    name: 'Fortis Escorts Hospital',
    address: 'Jawahar Lal Nehru Marg, Malviya Nagar, Jaipur',
    phone: '+91-141-2547000',
    emergency_phone: '+91-141-2547108',
    website: 'https://www.fortishealthcare.com/india/hospital-in-jaipur',
    rating: 4.8,
    beds: '250+ Beds',
    icu_beds: 58,
    type: 'Cardiac & Multi-Specialty',
    emergency_24x7: 1,
    ambulance_available: 1,
    specialties: ['Cardiac Sciences', 'Neurology', 'Critical Care', 'Orthopedics'],
    lat: 26.8680,
    lng: 75.8190
  },
  {
    id: 'hosp-3',
    name: 'CKS Hospitals',
    address: 'Airport Plaza, Durgapura, Jaipur – 302018',
    phone: '+91-141-4914141',
    emergency_phone: '+91-141-4914100',
    website: 'https://ckshospitals.com/top-10-cardiologist-in-jaipur/',
    rating: 4.6,
    beds: '200+ Beds',
    icu_beds: 40,
    type: 'Cardiac & Ortho',
    emergency_24x7: 1,
    ambulance_available: 1,
    specialties: ['Cardiology', 'Orthopedics', 'Joint Replacement', 'Emergency'],
    lat: 26.8540,
    lng: 75.8060
  },
  {
    id: 'hosp-4',
    name: 'Sawai Man Singh (SMS) Hospital',
    address: 'J.L.N. Marg, Jaipur – 302004',
    phone: '+91-141-2560291',
    emergency_phone: '108',
    website: null,
    rating: 4.3,
    beds: '2000+ Beds',
    icu_beds: 220,
    type: 'Government Multi-Specialty',
    emergency_24x7: 1,
    ambulance_available: 1,
    specialties: ['Trauma Center', 'General Medicine', 'Cardiology', 'Neurosurgery', 'Pediatrics'],
    lat: 26.9124,
    lng: 75.8158
  },
  {
    id: 'hosp-5',
    name: 'MGM Hospital (MGMCH)',
    address: 'Riico Institutional Area, Sitapura, Jaipur',
    phone: '+91-141-2770777',
    emergency_phone: '+91-141-2770108',
    website: 'https://www.mgmch.org/speciality/skin-specialist-in-jaipur',
    rating: 4.7,
    beds: '500+ Beds',
    icu_beds: 80,
    type: 'Multi-Specialty',
    emergency_24x7: 1,
    ambulance_available: 1,
    specialties: ['Dermatology', 'General Medicine', 'Obstetrics', 'Trauma & ICU'],
    lat: 26.7870,
    lng: 75.8560
  },
  {
    id: 'hosp-6',
    name: 'Amritam Heart Care Hospital',
    address: 'C-19, Tonk Road, Durgapura, Jaipur',
    phone: '+91-141-2701234',
    emergency_phone: '+91-141-2701299',
    website: 'https://amritamheartcare.com/cardiology',
    rating: 4.7,
    beds: '100+ Beds',
    icu_beds: 24,
    type: 'Cardiac Care',
    emergency_24x7: 1,
    ambulance_available: 0,
    specialties: ['Cardiology', 'ECG & Echo', 'Hypertension Clinic'],
    lat: 26.8610,
    lng: 75.8240
  },
  {
    id: 'hosp-7',
    name: 'Narayana Multispeciality Hospital',
    address: 'Gopalpura Bypass Road, Jaipur',
    phone: '+91-141-7115000',
    emergency_phone: '+91-141-7115108',
    website: 'https://www.narayanahealth.org/hospitals/jaipur',
    rating: 4.5,
    beds: '300+ Beds',
    icu_beds: 52,
    type: 'Multi-Specialty',
    emergency_24x7: 1,
    ambulance_available: 1,
    specialties: ['Cardiac Care', 'Nephrology', 'Neurology', 'Emergency'],
    lat: 26.8730,
    lng: 75.7960
  },
  {
    id: 'hosp-8',
    name: 'Eternal Hospital',
    address: 'Survey No. 1, Jagatpura Road, Jaipur',
    phone: '+91-141-4444000',
    emergency_phone: '+91-141-4444112',
    website: 'https://www.eternalhospital.com',
    rating: 4.6,
    beds: '250+ Beds',
    icu_beds: 48,
    type: 'Multi-Specialty',
    emergency_24x7: 1,
    ambulance_available: 1,
    specialties: ['Cardiology', 'Pulmonology', 'Orthopedics', 'Critical Care'],
    lat: 26.8390,
    lng: 75.8630
  }
];

const SEED_REVIEWS = [
  { doctor_id: 'doc-1', author_name: 'Rohan Kulkarni', rating: 5, comment: 'Explained my ECG report patiently and avoided unnecessary medication.' },
  { doctor_id: 'doc-1', author_name: 'Meera Rathore', rating: 5, comment: 'Very thorough checkup and punctual OPD schedule.' },
  { doctor_id: 'doc-2', author_name: 'Suresh Agarwal', rating: 5, comment: 'Great follow-up care for blood pressure management.' },
  { doctor_id: 'doc-4', author_name: 'Ananya Verma', rating: 5, comment: 'Skin allergy cleared up within two weeks of starting treatment.' },
  { doctor_id: 'doc-6', author_name: 'Vikram Singh', rating: 5, comment: 'Very approachable physician, gave clear fever monitoring advice.' },
  { doctor_id: 'doc-8', author_name: 'Kavita Joshi', rating: 5, comment: 'Migraine triggers were identified accurately. Highly recommended.' },
  { doctor_id: 'doc-9', author_name: 'Deepak Sharma', rating: 4, comment: 'Good knee physiotherapy plan, minimal waiting time.' }
];

export function initDatabase(dbPath = DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      age INTEGER,
      blood_group TEXT,
      allergies TEXT DEFAULT '',
      emergency_contact TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'patient',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      specialty TEXT NOT NULL,
      tag_label TEXT NOT NULL,
      qualifications TEXT NOT NULL,
      experience_years INTEGER NOT NULL DEFAULT 5,
      fee INTEGER NOT NULL DEFAULT 500,
      timings TEXT NOT NULL,
      bio TEXT NOT NULL,
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      website TEXT,
      rating REAL NOT NULL DEFAULT 4.5,
      review_count INTEGER NOT NULL DEFAULT 0,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      video_available INTEGER NOT NULL DEFAULT 1,
      slots_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS doctor_reviews (
      id TEXT PRIMARY KEY,
      doctor_id TEXT NOT NULL,
      user_id TEXT,
      author_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hospitals (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      emergency_phone TEXT NOT NULL,
      website TEXT,
      rating REAL NOT NULL DEFAULT 4.5,
      beds TEXT NOT NULL,
      icu_beds INTEGER NOT NULL DEFAULT 20,
      type TEXT NOT NULL,
      emergency_24x7 INTEGER NOT NULL DEFAULT 1,
      ambulance_available INTEGER NOT NULL DEFAULT 1,
      specialties_json TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      booking_code TEXT NOT NULL UNIQUE,
      user_id TEXT,
      guest_id TEXT,
      doctor_id TEXT NOT NULL,
      doctor_name TEXT NOT NULL,
      patient_name TEXT NOT NULL,
      patient_phone TEXT NOT NULL,
      visit_type TEXT NOT NULL DEFAULT 'in-person' CHECK(visit_type IN ('in-person', 'video')),
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      reason TEXT DEFAULT '',
      fee INTEGER NOT NULL DEFAULT 500,
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed', 'rescheduled', 'cancelled', 'completed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_active_slot
      ON appointments(doctor_id, date, time)
      WHERE status != 'cancelled';

    CREATE TABLE IF NOT EXISTS symptom_checks (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      guest_id TEXT,
      symptoms_text TEXT NOT NULL,
      duration_days INTEGER,
      severity_self TEXT DEFAULT 'moderate',
      top_condition TEXT NOT NULL,
      urgency TEXT NOT NULL,
      recommended_specialty TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS health_vitals (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      guest_id TEXT,
      height_cm REAL,
      weight_kg REAL,
      bmi REAL,
      bmi_category TEXT,
      bp_systolic INTEGER,
      bp_diastolic INTEGER,
      sugar_mg_dl INTEGER,
      temp_f REAL,
      notes TEXT DEFAULT '',
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS med_reminders (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      guest_id TEXT,
      medicine_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      time_of_day TEXT NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'Daily',
      taken_today INTEGER NOT NULL DEFAULT 0,
      last_taken_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS emergency_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      guest_id TEXT,
      caller_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      location_text TEXT NOT NULL,
      lat REAL,
      lng REAL,
      emergency_type TEXT NOT NULL,
      notes TEXT DEFAULT '',
      nearest_hospital TEXT,
      status TEXT NOT NULL DEFAULT 'dispatched',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT DEFAULT '',
      topic TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'received',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedDatabase(db);
  return db;
}

export function seedDatabase(db) {
  const docCount = db.prepare('SELECT COUNT(*) AS count FROM doctors').get().count;
  if (docCount === 0) {
    const insertDoc = db.prepare(`
      INSERT INTO doctors (
        id, name, specialty, tag_label, qualifications, experience_years, fee, timings,
        bio, address, phone, website, rating, review_count, lat, lng, video_available, slots_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const d of SEED_DOCTORS) {
      insertDoc.run(
        d.id, d.name, d.specialty, d.tag_label, d.qualifications, d.experience_years,
        d.fee, d.timings, d.bio, d.address, d.phone, d.website, d.rating, 0,
        d.lat, d.lng, d.video_available, JSON.stringify(d.slots)
      );
    }
  }

  const hospCount = db.prepare('SELECT COUNT(*) AS count FROM hospitals').get().count;
  if (hospCount === 0) {
    const insertHosp = db.prepare(`
      INSERT INTO hospitals (
        id, name, address, phone, emergency_phone, website, rating, beds, icu_beds,
        type, emergency_24x7, ambulance_available, specialties_json, lat, lng
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const h of SEED_HOSPITALS) {
      insertHosp.run(
        h.id, h.name, h.address, h.phone, h.emergency_phone, h.website, h.rating,
        h.beds, h.icu_beds, h.type, h.emergency_24x7, h.ambulance_available,
        JSON.stringify(h.specialties), h.lat, h.lng
      );
    }
  }

  const revCount = db.prepare('SELECT COUNT(*) AS count FROM doctor_reviews').get().count;
  if (revCount === 0) {
    const insertRev = db.prepare(`
      INSERT INTO doctor_reviews (id, doctor_id, author_name, rating, comment)
      VALUES (?, ?, ?, ?, ?)
    `);
    SEED_REVIEWS.forEach((r, idx) => {
      insertRev.run(`rev-seed-${idx + 1}`, r.doctor_id, r.author_name, r.rating, r.comment);
    });
    const counts = db.prepare(`
      SELECT doctor_id, COUNT(*) AS cnt FROM doctor_reviews GROUP BY doctor_id
    `).all();
    const updCount = db.prepare('UPDATE doctors SET review_count = ? WHERE id = ?');
    for (const row of counts) {
      updCount.run(row.cnt, row.doctor_id);
    }
  }

  // Seed demo patient user for instant evaluation
  const demoUser = db.prepare('SELECT id FROM users WHERE email = ?').get('aarav@carenova.in');
  if (!demoUser) {
    const demoId = 'user-demo-aarav';
    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, age, blood_group, allergies, emergency_contact)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      demoId,
      'Aarav Sharma',
      'aarav@carenova.in',
      '9876543210',
      hashPassword('CareNova123!'),
      29,
      'B+',
      'Dust pollen',
      '+91-9876501234'
    );

    // Seed sample medicine reminder and vital log for demo account
    const remCount = db.prepare('SELECT COUNT(*) AS c FROM med_reminders WHERE user_id = ?').get(demoId).c;
    if (remCount === 0) {
      db.prepare(`
        INSERT INTO med_reminders (id, user_id, medicine_name, dosage, time_of_day, frequency, taken_today)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run('rem-demo-1', demoId, 'Vitamin D3', '1000 IU (1 tab)', '09:00', 'Daily after breakfast', 0);
      db.prepare(`
        INSERT INTO med_reminders (id, user_id, medicine_name, dosage, time_of_day, frequency, taken_today)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run('rem-demo-2', demoId, 'Hydration Check', '250 ml water', '14:00', 'Daily afternoon', 0);
    }

    const vitalCount = db.prepare('SELECT COUNT(*) AS c FROM health_vitals WHERE user_id = ?').get(demoId).c;
    if (vitalCount === 0) {
      db.prepare(`
        INSERT INTO health_vitals (id, user_id, height_cm, weight_kg, bmi, bmi_category, bp_systolic, bp_diastolic, sugar_mg_dl, temp_f, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run('vit-demo-1', demoId, 174, 70.5, 23.3, 'Normal weight', 118, 78, 94, 98.4, 'Morning wellness check');
    }
  }
}
