import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { db, initDb } from './index.js';
import { users } from './schema.js';
import { hashPassword } from '../utils/security.js';

/**
 * Production Fresh Start:
 * Initializes only the primary SUPER_ADMIN account when the database has zero users.
 * Does NOT generate any dummy transactions, mock groups, or sample users.
 */
export async function initProductionAdmin(): Promise<void> {
  initDb();

  const existingUsers = db.select().from(users).all();
  if (existingUsers.length > 0) {
    return;
  }

  const adminName = process.env.ADMIN_NAME || 'Administrator Utama';
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@nextcash.io').toLowerCase().trim();
  const configuredPassword = process.env.ADMIN_PASSWORD?.trim() || '';

  let adminPassword = configuredPassword;
  let generatedRandom = false;

  if (process.env.NODE_ENV === 'production') {
    if (!configuredPassword || configuredPassword === 'AdminPassword123!') {
      adminPassword = `${crypto.randomBytes(15).toString('base64url')}A1!`;
      generatedRandom = true;
    }
  } else if (!adminPassword) {
    adminPassword = 'AdminPassword123!';
  }

  const adminId = uuidv4();
  const passwordHash = await hashPassword(adminPassword);

  db.insert(users)
    .values({
      id: adminId,
      name: adminName,
      email: adminEmail,
      passwordHash,
      systemRole: 'SUPER_ADMIN',
      isActive: 1,
    })
    .run();

  console.log(`[Next-Cash] Inisialisasi awal (Production Fresh Start): SUPER_ADMIN dibuat -> ${adminEmail}`);
  if (generatedRandom) {
    console.warn(
      `[SECURITY WARNING] ADMIN_PASSWORD belum diset atau menggunakan default tidak aman. Kata sandi acak sekali pakai dibuat: ${adminPassword} — segera ubah setelah masuk.`
    );
  }
}

