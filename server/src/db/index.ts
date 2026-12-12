import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { v4 as uuidv4 } from 'uuid';
import * as schema from './schema.js';

const DB_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

export const DB_PATH = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(DB_DIR, 'nextcash.sqlite');

export const sqlite = new Database(DB_PATH);

// Enable WAL mode, foreign keys, and high-performance PRAGMAs
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');
sqlite.pragma('synchronous = NORMAL');
sqlite.pragma('cache_size = -64000');
sqlite.pragma('temp_store = MEMORY');
sqlite.pragma('mmap_size = 268435456');

// Initialize database schema tables directly
export function initDb() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      system_role TEXT NOT NULL DEFAULT 'USER' CHECK(system_role IN ('SUPER_ADMIN', 'USER')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      csrf_token TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      last_active_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS financial_groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT,
      currency TEXT NOT NULL DEFAULT 'IDR',
      budget_limit INTEGER NOT NULL DEFAULT 0,
      approval_enabled INTEGER NOT NULL DEFAULT 0,
      approval_threshold INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS group_members (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES financial_groups(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      group_role TEXT NOT NULL CHECK(group_role IN ('GROUP_MANAGER', 'EDITOR', 'VIEWER')),
      joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(group_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS group_categories (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES financial_groups(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'EXPENSE' CHECK(type IN ('EXPENSE', 'INCOME')),
      budget_allocation INTEGER NOT NULL DEFAULT 0,
      UNIQUE(group_id, name)
    );

    CREATE TABLE IF NOT EXISTS group_programs (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES financial_groups(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT,
      budget_allocation INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(group_id, name)
    );

    CREATE INDEX IF NOT EXISTS group_programs_group_idx ON group_programs(group_id);

    CREATE TABLE IF NOT EXISTS funding_sources (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES financial_groups(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'DONOR' CHECK(source_type IN ('DONOR', 'FOUNDATION', 'GRANT', 'INTERNAL', 'OTHER')),
      description TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(group_id, name)
    );

    CREATE INDEX IF NOT EXISTS funding_sources_group_idx ON funding_sources(group_id);

    CREATE TABLE IF NOT EXISTS group_units (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES financial_groups(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(group_id, name)
    );

    CREATE TABLE IF NOT EXISTS cash_accounts (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES financial_groups(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      account_type TEXT NOT NULL DEFAULT 'CASH' CHECK(account_type IN ('CASH', 'BANK', 'EWALLET', 'PETTY_CASH')),
      bank_name TEXT,
      account_number TEXT,
      currency TEXT,
      initial_balance INTEGER NOT NULL DEFAULT 0,
      opening_original_amount REAL,
      opening_exchange_rate REAL,
      opening_date TEXT,
      opening_conversion_note TEXT,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(group_id, name)
    );

    CREATE INDEX IF NOT EXISTS cash_accounts_group_idx ON cash_accounts(group_id);

    CREATE TABLE IF NOT EXISTS closed_periods (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES financial_groups(id) ON DELETE CASCADE,
      period TEXT NOT NULL,
      closed_by TEXT NOT NULL REFERENCES users(id),
      closed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      note TEXT,
      UNIQUE(group_id, period)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES financial_groups(id) ON DELETE CASCADE,
      tx_date TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'EXPENSE' CHECK(type IN ('EXPENSE', 'INCOME', 'TRANSFER')),
      expense_kind TEXT NOT NULL DEFAULT 'REGULAR' CHECK(expense_kind IN ('REGULAR', 'DEBT_SETTLEMENT')),
      description TEXT NOT NULL,
      category_id TEXT REFERENCES group_categories(id) ON DELETE SET NULL,
      program_id TEXT REFERENCES group_programs(id) ON DELETE SET NULL,
      funding_source_id TEXT REFERENCES funding_sources(id) ON DELETE SET NULL,
      account_id TEXT REFERENCES cash_accounts(id) ON DELETE SET NULL,
      transfer_account_id TEXT REFERENCES cash_accounts(id) ON DELETE SET NULL,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      unit_price REAL NOT NULL,
      total_price INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'IDR',
      exchange_rate REAL NOT NULL DEFAULT 1,
      original_unit_price REAL,
      original_total_price REAL,
      conversion_note TEXT,
      data_status TEXT NOT NULL DEFAULT 'OK' CHECK(data_status IN ('OK', 'INCOMPLETE', 'POTENTIAL_DUPLICATE', 'VERIFIED_DUPLICATE_OK')),
      approval_status TEXT NOT NULL DEFAULT 'APPROVED' CHECK(approval_status IN ('APPROVED', 'PENDING', 'REJECTED')),
      approved_by TEXT REFERENCES users(id),
      approved_at TEXT,
      approval_note TEXT,
      verification_note TEXT,
      verified_by TEXT REFERENCES users(id),
      receipt_path TEXT,
      created_by TEXT NOT NULL REFERENCES users(id),
      updated_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS transactions_group_date_idx ON transactions(group_id, tx_date);
    CREATE INDEX IF NOT EXISTS transactions_group_idx ON transactions(group_id);
    CREATE INDEX IF NOT EXISTS transactions_group_status_idx ON transactions(group_id, data_status);
    CREATE INDEX IF NOT EXISTS transactions_group_cat_idx ON transactions(group_id, category_id);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      group_id TEXT REFERENCES financial_groups(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES users(id),
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      old_values TEXT,
      new_values TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS audit_logs_group_created_idx ON audit_logs(group_id, created_at);
    CREATE INDEX IF NOT EXISTS audit_logs_actor_idx ON audit_logs(actor_id);

    CREATE TABLE IF NOT EXISTS group_documents (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES financial_groups(id) ON DELETE CASCADE,
      transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      original_filename TEXT,
      file_path TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
      file_size INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      uploaded_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS group_documents_group_idx ON group_documents(group_id);
    CREATE INDEX IF NOT EXISTS group_documents_tx_idx ON group_documents(transaction_id);
    CREATE INDEX IF NOT EXISTS group_documents_group_created_idx ON group_documents(group_id, created_at);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('brand_name', 'NextCash');
    UPDATE app_settings SET value = 'NextCash' WHERE key = 'brand_name' AND value IN ('Next-Cash', 'CashNext');
    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('organization_name', '');
    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('login_bg_mode', 'default');
    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('login_bg_blur', '6');
    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('login_bg_overlay', '55');

    CREATE TABLE IF NOT EXISTS banks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Idempotent migrations for existing SQLite databases
  const sessionCols = sqlite.prepare(`PRAGMA table_info(sessions)`).all() as Array<{ name: string }>;
  const sessionColNames = new Set(sessionCols.map((c) => c.name));
  if (!sessionColNames.has('last_active_at')) {
    sqlite.exec(`ALTER TABLE sessions ADD COLUMN last_active_at TEXT`);
  }

  const groupCols = sqlite.prepare(`PRAGMA table_info(financial_groups)`).all() as Array<{ name: string }>;
  const groupColNames = new Set(groupCols.map((c) => c.name));
  if (!groupColNames.has('approval_enabled')) {
    sqlite.exec(`ALTER TABLE financial_groups ADD COLUMN approval_enabled INTEGER NOT NULL DEFAULT 0`);
  }
  if (!groupColNames.has('approval_threshold')) {
    sqlite.exec(`ALTER TABLE financial_groups ADD COLUMN approval_threshold INTEGER NOT NULL DEFAULT 0`);
  }
  if (!groupColNames.has('currency')) {
    sqlite.exec(`ALTER TABLE financial_groups ADD COLUMN currency TEXT NOT NULL DEFAULT 'IDR'`);
  }

  const accountCols = sqlite.prepare(`PRAGMA table_info(cash_accounts)`).all() as Array<{ name: string }>;
  const accountColNames = new Set(accountCols.map((c) => c.name));
  if (!accountColNames.has('currency')) {
    sqlite.exec(`ALTER TABLE cash_accounts ADD COLUMN currency TEXT`);
  }
  if (!accountColNames.has('bank_name')) {
    sqlite.exec(`ALTER TABLE cash_accounts ADD COLUMN bank_name TEXT`);
  }
  if (!accountColNames.has('opening_original_amount')) {
    sqlite.exec(`ALTER TABLE cash_accounts ADD COLUMN opening_original_amount REAL`);
  }
  if (!accountColNames.has('opening_exchange_rate')) {
    sqlite.exec(`ALTER TABLE cash_accounts ADD COLUMN opening_exchange_rate REAL`);
  }
  if (!accountColNames.has('opening_date')) {
    sqlite.exec(`ALTER TABLE cash_accounts ADD COLUMN opening_date TEXT`);
  }
  if (!accountColNames.has('opening_conversion_note')) {
    sqlite.exec(`ALTER TABLE cash_accounts ADD COLUMN opening_conversion_note TEXT`);
  }

  const txTableMeta = sqlite
    .prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='transactions'`)
    .get() as { sql?: string } | undefined;

  if (txTableMeta?.sql && (!txTableMeta.sql.includes("'TRANSFER'") || !txTableMeta.sql.includes('approval_status'))) {
    sqlite.pragma('foreign_keys = OFF');
    try {
      sqlite.exec(`
        BEGIN;
        CREATE TABLE transactions_new (
          id TEXT PRIMARY KEY,
          group_id TEXT NOT NULL REFERENCES financial_groups(id) ON DELETE CASCADE,
          tx_date TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'EXPENSE' CHECK(type IN ('EXPENSE', 'INCOME', 'TRANSFER')),
          description TEXT NOT NULL,
          category_id TEXT REFERENCES group_categories(id) ON DELETE SET NULL,
          account_id TEXT REFERENCES cash_accounts(id) ON DELETE SET NULL,
          transfer_account_id TEXT REFERENCES cash_accounts(id) ON DELETE SET NULL,
          quantity REAL NOT NULL,
          unit TEXT NOT NULL,
          unit_price REAL NOT NULL,
          total_price INTEGER NOT NULL,
          data_status TEXT NOT NULL DEFAULT 'OK' CHECK(data_status IN ('OK', 'INCOMPLETE', 'POTENTIAL_DUPLICATE', 'VERIFIED_DUPLICATE_OK')),
          approval_status TEXT NOT NULL DEFAULT 'APPROVED' CHECK(approval_status IN ('APPROVED', 'PENDING', 'REJECTED')),
          approved_by TEXT REFERENCES users(id),
          approved_at TEXT,
          approval_note TEXT,
          verification_note TEXT,
          verified_by TEXT REFERENCES users(id),
          receipt_path TEXT,
          created_by TEXT NOT NULL REFERENCES users(id),
          updated_by TEXT NOT NULL REFERENCES users(id),
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        INSERT INTO transactions_new (
          id, group_id, tx_date, type, description, category_id,
          account_id, transfer_account_id, quantity, unit, unit_price, total_price,
          data_status, approval_status, approved_by, approved_at, approval_note,
          verification_note, verified_by, receipt_path, created_by, updated_by, created_at, updated_at
        )
        SELECT
          id, group_id, tx_date, type, description, category_id,
          NULL, NULL, quantity, unit, unit_price, total_price,
          data_status, 'APPROVED', NULL, NULL, NULL,
          verification_note, verified_by, receipt_path, created_by, updated_by, created_at, updated_at
        FROM transactions;

        DROP TABLE transactions;
        ALTER TABLE transactions_new RENAME TO transactions;

        CREATE INDEX IF NOT EXISTS transactions_group_date_idx ON transactions(group_id, tx_date);
        CREATE INDEX IF NOT EXISTS transactions_group_idx ON transactions(group_id);
        CREATE INDEX IF NOT EXISTS transactions_group_status_idx ON transactions(group_id, data_status);
        CREATE INDEX IF NOT EXISTS transactions_group_cat_idx ON transactions(group_id, category_id);
        CREATE INDEX IF NOT EXISTS transactions_group_account_idx ON transactions(group_id, account_id);
        CREATE INDEX IF NOT EXISTS transactions_group_approval_idx ON transactions(group_id, approval_status);
        COMMIT;
      `);
    } catch (err) {
      sqlite.exec('ROLLBACK;');
      throw err;
    } finally {
      sqlite.pragma('foreign_keys = ON');
    }
  }

  sqlite.exec(`
    CREATE INDEX IF NOT EXISTS transactions_group_account_idx ON transactions(group_id, account_id);
    CREATE INDEX IF NOT EXISTS transactions_group_approval_idx ON transactions(group_id, approval_status);
  `);

  const txCols = sqlite.prepare(`PRAGMA table_info(transactions)`).all() as Array<{ name: string }>;
  const txColNames = new Set(txCols.map((c) => c.name));
  if (!txColNames.has('currency')) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN currency TEXT NOT NULL DEFAULT 'IDR'`);
  }
  if (!txColNames.has('exchange_rate')) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN exchange_rate REAL NOT NULL DEFAULT 1`);
  }
  if (!txColNames.has('original_unit_price')) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN original_unit_price REAL`);
  }
  if (!txColNames.has('original_total_price')) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN original_total_price REAL`);
  }
  if (!txColNames.has('conversion_note')) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN conversion_note TEXT`);
  }
  if (!txColNames.has('program_id')) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN program_id TEXT REFERENCES group_programs(id) ON DELETE SET NULL`);
  }
  if (!txColNames.has('funding_source_id')) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN funding_source_id TEXT REFERENCES funding_sources(id) ON DELETE SET NULL`);
  }
  if (!txColNames.has('expense_kind')) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN expense_kind TEXT NOT NULL DEFAULT 'REGULAR'`);
  }

  sqlite.exec(`
    CREATE INDEX IF NOT EXISTS transactions_group_program_idx ON transactions(group_id, program_id);
    CREATE INDEX IF NOT EXISTS transactions_group_funding_idx ON transactions(group_id, funding_source_id);
  `);

  // Ensure every existing financial group has at least one default cash account & backfill unlinked txs
  const runBackfill = sqlite.transaction(() => {
    const groupsWithoutAccounts = sqlite
      .prepare(
        `SELECT id FROM financial_groups g WHERE NOT EXISTS (SELECT 1 FROM cash_accounts a WHERE a.group_id = g.id)`
      )
      .all() as Array<{ id: string }>;

    if (groupsWithoutAccounts.length === 0) return;

    const insertAccount = sqlite.prepare(
      `INSERT OR IGNORE INTO cash_accounts (id, group_id, name, account_type, initial_balance, is_default) VALUES (?, ?, 'Kas Utama', 'CASH', 0, 1)`
    );
    const backfillTx = sqlite.prepare(
      `UPDATE transactions SET account_id = ? WHERE group_id = ? AND account_id IS NULL`
    );

    for (const g of groupsWithoutAccounts) {
      try {
        const accId = uuidv4();
        const info = insertAccount.run(accId, g.id);
        if (info.changes > 0) {
          backfillTx.run(accId, g.id);
        }
      } catch {
        // Group may have been deleted concurrently by a parallel test
      }
    }
  });
  runBackfill.immediate();

  // Backfill existing transaction receipt_path entries into group_documents
  const runDocBackfill = sqlite.transaction(() => {
    const txsWithReceipts = sqlite
      .prepare(
        `SELECT id, group_id, description, receipt_path, created_by
         FROM transactions
         WHERE receipt_path IS NOT NULL AND receipt_path != ''
           AND NOT EXISTS (SELECT 1 FROM group_documents d WHERE d.file_path = transactions.receipt_path)`
      )
      .all() as Array<{
      id: string;
      group_id: string;
      description: string;
      receipt_path: string;
      created_by: string;
    }>;

    if (txsWithReceipts.length === 0) return;

    const insertDoc = sqlite.prepare(
      `INSERT OR IGNORE INTO group_documents (id, group_id, transaction_id, title, original_filename, file_path, mime_type, file_size, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const tx of txsWithReceipts) {
      try {
        const ext = path.extname(tx.receipt_path).toLowerCase();
        const mime =
          ext === '.png'
            ? 'image/png'
            : ext === '.webp'
            ? 'image/webp'
            : ext === '.pdf'
            ? 'application/pdf'
            : 'image/jpeg';
        const uploadDir = process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : path.resolve(process.cwd(), 'uploads');
        const fullPath = path.join(uploadDir, path.basename(tx.receipt_path));
        let size = 0;
        if (fs.existsSync(fullPath)) {
          size = fs.statSync(fullPath).size;
        }
        insertDoc.run(
          uuidv4(),
          tx.group_id,
          tx.id,
          tx.description || 'Bukti Transaksi',
          path.basename(tx.receipt_path),
          tx.receipt_path,
          mime,
          size,
          tx.created_by
        );
      } catch {
        // Ignore concurrent deletion
      }
    }
  });
  runDocBackfill.immediate();
}

// Auto initialize on load
initDb();

export const db = drizzle(sqlite, { schema });
