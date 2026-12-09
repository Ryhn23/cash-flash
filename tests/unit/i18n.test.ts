import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { idTranslations } from '../../client/src/i18n/id.js';
import { enTranslations } from '../../client/src/i18n/en.js';
import { translate } from '../../client/src/i18n/index.js';
import { formatCompactRupiah, formatDateIndo, formatQuantity } from '../../client/src/utils/format.js';
import { formatAuditEntry } from '../../client/src/utils/auditFormat.js';
import type { AuditLogItem } from '../../client/src/types/index.js';

const sampleLog: AuditLogItem = {
  id: 'log-i18n-1',
  groupId: 'grp-1',
  actorId: 'usr-1',
  actorName: 'Administrator Utama',
  actorEmail: 'admin@nextcash.io',
  action: 'CREATE_GROUP',
  entityType: 'GROUP',
  entityId: 'ent-1',
  oldValues: null,
  newValues: JSON.stringify({ name: 'BELANJA SAFIR', slug: 'belanja-safir', budgetLimit: 0 }),
  ipAddress: '127.0.0.1',
  createdAt: '2026-11-10T03:31:00.000Z',
};

describe('i18n Dictionaries & Translation Helper', () => {
  it('has identical keys and non-empty strings in id and en dictionaries', () => {
    const idKeys = Object.keys(idTranslations).sort();
    const enKeys = Object.keys(enTranslations).sort();

    assert.deepEqual(enKeys, idKeys);

    for (const key of idKeys) {
      const idVal = idTranslations[key as keyof typeof idTranslations];
      const enVal = enTranslations[key as keyof typeof enTranslations];
      assert.equal(typeof idVal, 'string', `id key ${key} must be string`);
      assert.equal(typeof enVal, 'string', `en key ${key} must be string`);
      assert.ok(idVal.trim().length > 0, `id key ${key} must not be empty`);
      assert.ok(enVal.trim().length > 0, `en key ${key} must not be empty`);
    }
  });

  it('translates keys and interpolates parameters for both id and en', () => {
    assert.equal(translate('id', 'nav.dashboard'), 'Ringkasan');
    assert.equal(translate('en', 'nav.dashboard'), 'Overview');

    assert.equal(
      translate('id', 'kpi.remainingPct', { pct: 42 }),
      '42% tersisa'
    );
    assert.equal(
      translate('en', 'kpi.remainingPct', { pct: 42 }),
      '42% left'
    );
  });
});

describe('Locale-aware Formatters', () => {
  it('formats compact rupiah according to locale', () => {
    const idCompact = formatCompactRupiah(2_500_000, 'id');
    const enCompact = formatCompactRupiah(2_500_000, 'en');
    assert.match(idCompact, /Jt/);
    assert.match(enCompact, /M/);

    const idBillion = formatCompactRupiah(1_200_000_000, 'id');
    const enBillion = formatCompactRupiah(1_200_000_000, 'en');
    assert.match(idBillion, /M/);
    assert.match(enBillion, /B/);
  });

  it('formats dates and quantities for id and en without errors', () => {
    const idDate = formatDateIndo('2026-08-10', 'id');
    const enDate = formatDateIndo('2026-08-10', 'en');
    assert.ok(idDate.length > 0);
    assert.match(enDate, /Aug/);

    assert.equal(formatQuantity(12.5, 'id'), '12,5');
    assert.equal(formatQuantity(12.5, 'en'), '12.5');
  });

  it('formats audit log entries in English when lang="en"', () => {
    const idEntry = formatAuditEntry(sampleLog, 'id');
    const enEntry = formatAuditEntry(sampleLog, 'en');

    assert.equal(idEntry.label, 'Membuat grup baru');
    assert.notEqual(enEntry.label, idEntry.label);
    assert.match(enEntry.summary, /BELANJA SAFIR/);
    assert.doesNotMatch(enEntry.summary, /[{}[\]]/);
  });
});
