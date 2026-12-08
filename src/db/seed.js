import { initDatabase, DEFAULT_DB_PATH } from './database.js';

const db = initDatabase(DEFAULT_DB_PATH);
const docs = db.prepare('SELECT COUNT(*) AS c FROM doctors').get().c;
const hosps = db.prepare('SELECT COUNT(*) AS c FROM hospitals').get().c;
const users = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
console.log(`CareNova database initialized at ${DEFAULT_DB_PATH}`);
console.log(`Doctors: ${docs}, Hospitals: ${hosps}, Users: ${users}`);
db.close();
