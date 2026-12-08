import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SECRET_FILE = path.join(process.cwd(), 'data', '.secret');

function loadOrCreateSecret() {
  if (process.env.CARENOVA_SECRET) return process.env.CARENOVA_SECRET;
  try {
    fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true });
    if (fs.existsSync(SECRET_FILE)) {
      const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const created = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, created, { mode: 0o600 });
    return created;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const APP_SECRET = loadOrCreateSecret();

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function signGuestId(guestId) {
  const sig = crypto.createHmac('sha256', APP_SECRET).update(guestId).digest('hex').slice(0, 24);
  return `${guestId}.${sig}`;
}

export function verifySignedGuestId(cookieValue) {
  if (!cookieValue || !cookieValue.includes('.')) return null;
  const idx = cookieValue.lastIndexOf('.');
  const guestId = cookieValue.slice(0, idx);
  const sig = cookieValue.slice(idx + 1);
  if (!guestId || !sig || guestId.length > 64) return null;
  const expected = crypto.createHmac('sha256', APP_SECRET).update(guestId).digest('hex').slice(0, 24);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return null;
    return crypto.timingSafeEqual(a, b) ? guestId : null;
  } catch {
    return null;
  }
}

export function newGuestId() {
  return 'g_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}

export function generateBookingCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return `CN-${code}`;
}
