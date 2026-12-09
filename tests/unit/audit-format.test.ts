import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatAuditEntry } from '../../client/src/utils/auditFormat.js';
import type { AuditLogItem } from '../../client/src/types/index.js';

const baseLog: Omit<AuditLogItem, 'action' | 'entityType' | 'oldValues' | 'newValues'> = {
  id: 'log-1',
  groupId: 'grp-1',
  actorId: 'usr-1',
  actorName: 'Administrator Utama',
  actorEmail: 'admin@nextcash.io',
  entityId: 'ent-1',
  ipAddress: '127.0.0.1',
  createdAt: '2026-11-10T03:31:00.000Z',
};

describe('Human-Readable Audit Log Formatter', () => {
  it('formats CREATE_GROUP in plain Indonesian without JSON syntax', () => {
    const entry = formatAuditEntry({
      ...baseLog,
      action: 'CREATE_GROUP',
      entityType: 'GROUP',
      oldValues: null,
      newValues: JSON.stringify({ name: 'BELANJA SAFIR', slug: 'belanja-safir', budgetLimit: 0 }),
    });

    assert.equal(entry.label, 'Membuat grup baru');
    assert.match(entry.summary, /BELANJA SAFIR/);
    assert.match(entry.summary, /Rp\s*0/);
    assert.equal(entry.changes.length, 3);
    assert.deepEqual(entry.changes[0], { label: 'Nama', singleValue: 'BELANJA SAFIR' });
    assert.deepEqual(entry.changes[1], { label: 'Kode Grup', singleValue: 'belanja-safir' });
    assert.equal(entry.changes[2].label, 'Batas Anggaran');
  });

  it('formats UPDATE_GROUP showing only changed fields with old and new values', () => {
    const entry = formatAuditEntry({
      ...baseLog,
      action: 'UPDATE_GROUP',
      entityType: 'GROUP',
      oldValues: JSON.stringify({ name: 'BELANJA SAFIR', budgetLimit: 50000000, isArchived: 0 }),
      newValues: JSON.stringify({ name: 'BELANJA SAFIR', budgetLimit: 85000000 }),
    });

    assert.equal(entry.label, 'Mengubah pengaturan grup');
    assert.match(entry.summary, /85\.000\.000/);
    assert.equal(entry.changes.length, 1);
    assert.equal(entry.changes[0].label, 'Batas Anggaran');
    assert.match(entry.changes[0].oldValue!, /50\.000\.000/);
    assert.match(entry.changes[0].newValue!, /85\.000\.000/);
  });

  it('formats CREATE_TRANSACTION with Rupiah summary and ignores internal IDs', () => {
    const entry = formatAuditEntry({
      ...baseLog,
      action: 'CREATE_TRANSACTION',
      entityType: 'TRANSACTION',
      oldValues: null,
      newValues: JSON.stringify({
        txDate: '2026-11-10',
        description: 'Kertas HVS A4',
        totalPrice: 180000,
        categoryId: 'cat-123',
      }),
    });

    assert.equal(entry.label, 'Menambah transaksi');
    assert.match(entry.summary, /Kertas HVS A4/);
    assert.match(entry.summary, /180\.000/);
    assert.equal(entry.changes.some((c) => c.label === 'categoryId'), false);
  });

  it('redacts passwordHash and handles malformed JSON gracefully', () => {
    const userUpdate = formatAuditEntry({
      ...baseLog,
      action: 'UPDATE_USER',
      entityType: 'USER',
      oldValues: JSON.stringify({ name: 'Budi' }),
      newValues: JSON.stringify({ name: 'Budi', passwordHash: '$argon2id$secret' }),
    });

    assert.equal(userUpdate.changes.length, 1);
    assert.deepEqual(userUpdate.changes[0], { label: 'Kata Sandi', newValue: 'Diperbarui' });

    const malformed = formatAuditEntry({
      ...baseLog,
      action: 'DELETE_GROUP',
      entityType: 'GROUP',
      oldValues: '{bad-json',
      newValues: null,
    });

    assert.equal(malformed.label, 'Menghapus grup');
    assert.equal(malformed.changes.length, 0);
  });
});
