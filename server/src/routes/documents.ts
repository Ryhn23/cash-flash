import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import path from 'node:path';
import { eq, and, desc } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import { groupDocuments, transactions, users, appSettings, type FinancialGroup } from '../db/schema.js';
import { stripHtml } from '../utils/security.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { rateLimit, getClientIp } from '../middleware/rate-limit.js';
import { recordAuditLog } from '../services/audit.js';
import { saveUploadedReceiptWithMeta } from '../services/upload.js';
import { isPeriodClosed, extractPeriod } from '../services/period-lock.js';
import {
  syncTransactionReceiptPath,
  safeDeletePhysicalFileIfUnused,
} from '../services/documents.js';
import { generateDocumentsExcelWorkbook } from '../services/excel.js';
import type { AppEnv } from '../types/env.js';

export const documentsRouter = new Hono<AppEnv>();

documentsRouter.use('*', authMiddleware, csrfProtection);

const uploadRateLimiter = rateLimit({
  storeName: 'document-upload',
  max: process.env.NODE_ENV === 'test' ? 1000 : 40,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (c) => c.get('user')?.id || getClientIp(c),
  message: 'Batas unggah dokumen tercapai. Silakan tunggu beberapa saat.',
});

function queryGroupDocuments(
  groupId: string,
  filters: { search?: string; status?: string; month?: string; transactionId?: string }
) {
  const rows = db
    .select({
      id: groupDocuments.id,
      groupId: groupDocuments.groupId,
      transactionId: groupDocuments.transactionId,
      title: groupDocuments.title,
      originalFilename: groupDocuments.originalFilename,
      filePath: groupDocuments.filePath,
      mimeType: groupDocuments.mimeType,
      fileSize: groupDocuments.fileSize,
      note: groupDocuments.note,
      uploadedBy: groupDocuments.uploadedBy,
      uploaderName: users.name,
      txDate: transactions.txDate,
      txDescription: transactions.description,
      txTotalPrice: transactions.totalPrice,
      createdAt: groupDocuments.createdAt,
      updatedAt: groupDocuments.updatedAt,
    })
    .from(groupDocuments)
    .innerJoin(users, eq(groupDocuments.uploadedBy, users.id))
    .leftJoin(transactions, eq(groupDocuments.transactionId, transactions.id))
    .where(eq(groupDocuments.groupId, groupId))
    .orderBy(desc(groupDocuments.createdAt))
    .all();

  let linkedCount = 0;
  let unlinkedCount = 0;
  let totalSizeBytes = 0;

  for (const r of rows) {
    if (r.transactionId) linkedCount += 1;
    else unlinkedCount += 1;
    totalSizeBytes += r.fileSize || 0;
  }

  const kw = filters.search?.trim().toLowerCase() || '';
  const filtered = rows.filter((r) => {
    if (filters.transactionId && r.transactionId !== filters.transactionId) return false;
    if (filters.status === 'LINKED' && !r.transactionId) return false;
    if (filters.status === 'UNLINKED' && r.transactionId) return false;
    if (filters.month && /^\d{4}-\d{2}$/.test(filters.month)) {
      const refDate = r.txDate || r.createdAt;
      if (!refDate.startsWith(filters.month)) return false;
    }
    if (kw) {
      const mTitle = r.title.toLowerCase().includes(kw);
      const mNote = r.note?.toLowerCase().includes(kw) || false;
      const mTx = r.txDescription?.toLowerCase().includes(kw) || false;
      const mOrig = r.originalFilename?.toLowerCase().includes(kw) || false;
      if (!mTitle && !mNote && !mTx && !mOrig) return false;
    }
    return true;
  });

  return {
    documents: filtered,
    stats: {
      totalCount: rows.length,
      linkedCount,
      unlinkedCount,
      totalSizeBytes,
    },
  };
}

// GET /api/groups/:groupId/documents
documentsRouter.get('/:groupId/documents', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const { search, status, month, transactionId } = c.req.query();

  const result = queryGroupDocuments(groupId, { search, status, month, transactionId });
  return c.json({ success: true, ...result });
});

// GET /api/groups/:groupId/documents/export
documentsRouter.get('/:groupId/documents/export', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;
  const { search, status, month } = c.req.query();

  const { documents } = queryGroupDocuments(groupId, { search, status, month });
  const orgName = (
    db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, 'organization_name')).get()?.value || ''
  ).trim();
  const excelBuffer = await generateDocumentsExcelWorkbook(group.name, documents, orgName, group.currency || 'IDR');

  const safeFilename = `DOKUMEN_${group.slug.toUpperCase()}_${new Date().toISOString().split('T')[0]}.xlsx`;
  c.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  c.header('Content-Disposition', `attachment; filename="${safeFilename}"`);
  return c.body(excelBuffer as any);
});

// POST /api/groups/:groupId/documents
documentsRouter.post('/:groupId/documents', requireGroupAccess('EDITOR'), uploadRateLimiter, async (c) => {
  const actor = c.get('user');
  const groupId = c.req.param('groupId');
  const body = await c.req.parseBody();
  const file = body['file'];

  if (!file || typeof file === 'string') {
    return c.json({ success: false, error: 'Berkas dokumen/nota wajib diunggah' }, 400);
  }

  const rawTitle = typeof body['title'] === 'string' ? stripHtml(body['title']).trim() : '';
  const rawNote = typeof body['note'] === 'string' ? stripHtml(body['note']).trim() : '';
  const rawTxId = typeof body['transactionId'] === 'string' ? body['transactionId'].trim() : '';

  if (rawTxId) {
    const targetTx = db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, rawTxId), eq(transactions.groupId, groupId)))
      .get();

    if (!targetTx) {
      return c.json({ success: false, error: 'Transaksi tidak ditemukan pada grup ini' }, 404);
    }

    if (isPeriodClosed(groupId, targetTx.txDate)) {
      return c.json(
        { success: false, error: `Periode ${extractPeriod(targetTx.txDate)} sudah ditutup buku` },
        403
      );
    }
  }

  const originalName = (file as File).name ? stripHtml(path.basename((file as File).name)) : null;
  const fallbackTitle = originalName ? originalName.replace(/\.[^.]+$/, '') : 'Dokumen Struk';
  const title = (rawTitle || fallbackTitle || 'Dokumen Struk').slice(0, 120);

  const buffer = Buffer.from(await (file as File).arrayBuffer());

  try {
    const saved = await saveUploadedReceiptWithMeta(buffer);
    const id = uuidv4();

    db.insert(groupDocuments)
      .values({
        id,
        groupId,
        transactionId: rawTxId || null,
        title,
        originalFilename: originalName,
        filePath: saved.filename,
        mimeType: saved.mime,
        fileSize: saved.size,
        note: rawNote ? rawNote.slice(0, 300) : null,
        uploadedBy: actor.id,
      })
      .run();

    if (rawTxId) {
      syncTransactionReceiptPath(groupId, rawTxId);
    }

    const created = db.select().from(groupDocuments).where(eq(groupDocuments.id, id)).get();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'UPLOAD_DOCUMENT',
      entityType: 'DOCUMENT',
      entityId: id,
      newValues: { title, transactionId: rawTxId || null, filePath: saved.filename },
    });

    return c.json({ success: true, document: created });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Gagal mengunggah dokumen' }, 400);
  }
});

// PATCH /api/groups/:groupId/documents/:docId
documentsRouter.patch(
  '/:groupId/documents/:docId',
  requireGroupAccess('EDITOR'),
  zValidator(
    'json',
    z.object({
      title: z.string().trim().min(1, 'Nama dokumen wajib diisi').max(120).transform(stripHtml).optional(),
      note: z
        .string()
        .trim()
        .max(300)
        .transform((v) => (v ? stripHtml(v) : null))
        .nullable()
        .optional(),
      transactionId: z.string().uuid().nullable().optional(),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const docId = c.req.param('docId');
    const body = c.req.valid('json');

    const current = db
      .select()
      .from(groupDocuments)
      .where(and(eq(groupDocuments.id, docId), eq(groupDocuments.groupId, groupId)))
      .get();

    if (!current) {
      return c.json({ success: false, error: 'Dokumen tidak ditemukan pada grup ini' }, 404);
    }

    if (current.transactionId) {
      const oldTx = db
        .select({ txDate: transactions.txDate })
        .from(transactions)
        .where(and(eq(transactions.id, current.transactionId), eq(transactions.groupId, groupId)))
        .get();
      if (oldTx && isPeriodClosed(groupId, oldTx.txDate)) {
        return c.json(
          { success: false, error: `Periode ${extractPeriod(oldTx.txDate)} sudah ditutup buku` },
          403
        );
      }
    }

    if (body.transactionId) {
      const targetTx = db
        .select({ id: transactions.id, txDate: transactions.txDate })
        .from(transactions)
        .where(and(eq(transactions.id, body.transactionId), eq(transactions.groupId, groupId)))
        .get();
      if (!targetTx) {
        return c.json({ success: false, error: 'Transaksi tujuan tidak ditemukan pada grup ini' }, 404);
      }
      if (isPeriodClosed(groupId, targetTx.txDate)) {
        return c.json(
          { success: false, error: `Periode ${extractPeriod(targetTx.txDate)} sudah ditutup buku` },
          403
        );
      }
    }

    const updates: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    if (body.title !== undefined) updates.title = body.title;
    if (body.note !== undefined) updates.note = body.note;
    if (body.transactionId !== undefined) updates.transactionId = body.transactionId;

    db.update(groupDocuments)
      .set(updates)
      .where(and(eq(groupDocuments.id, docId), eq(groupDocuments.groupId, groupId)))
      .run();

    if (body.transactionId !== undefined && body.transactionId !== current.transactionId) {
      if (current.transactionId) {
        syncTransactionReceiptPath(groupId, current.transactionId);
      }
      if (body.transactionId) {
        syncTransactionReceiptPath(groupId, body.transactionId);
      }
    }

    const updated = db.select().from(groupDocuments).where(eq(groupDocuments.id, docId)).get();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'UPDATE_DOCUMENT',
      entityType: 'DOCUMENT',
      entityId: docId,
      oldValues: { title: current.title, note: current.note, transactionId: current.transactionId },
      newValues: updates,
    });

    return c.json({ success: true, document: updated });
  }
);

// DELETE /api/groups/:groupId/documents/:docId
documentsRouter.delete('/:groupId/documents/:docId', requireGroupAccess('EDITOR'), async (c) => {
  const actor = c.get('user');
  const groupId = c.req.param('groupId');
  const docId = c.req.param('docId');

  const current = db
    .select()
    .from(groupDocuments)
    .where(and(eq(groupDocuments.id, docId), eq(groupDocuments.groupId, groupId)))
    .get();

  if (!current) {
    return c.json({ success: false, error: 'Dokumen tidak ditemukan pada grup ini' }, 404);
  }

  if (current.transactionId) {
    const linkedTx = db
      .select({ txDate: transactions.txDate })
      .from(transactions)
      .where(and(eq(transactions.id, current.transactionId), eq(transactions.groupId, groupId)))
      .get();
    if (linkedTx && isPeriodClosed(groupId, linkedTx.txDate)) {
      return c.json(
        { success: false, error: `Periode ${extractPeriod(linkedTx.txDate)} sudah ditutup buku` },
        403
      );
    }
  }

  db.delete(groupDocuments)
    .where(and(eq(groupDocuments.id, docId), eq(groupDocuments.groupId, groupId)))
    .run();

  if (current.transactionId) {
    syncTransactionReceiptPath(groupId, current.transactionId);
  }

  safeDeletePhysicalFileIfUnused(current.filePath, docId);

  recordAuditLog({
    groupId,
    actorId: actor.id,
    action: 'DELETE_DOCUMENT',
    entityType: 'DOCUMENT',
    entityId: docId,
    oldValues: { title: current.title, filePath: current.filePath },
  });

  return c.json({ success: true, message: 'Dokumen berhasil dihapus' });
});
