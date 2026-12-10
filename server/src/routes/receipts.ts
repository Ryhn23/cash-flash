import { Hono } from 'hono';
import path from 'node:path';
import fs from 'node:fs';
import { eq, and } from 'drizzle-orm';
import { db } from '../db/index.js';
import { transactions, groupDocuments, groupMembers } from '../db/schema.js';
import { authMiddleware } from '../middleware/auth.js';
import { getReceiptAbsolutePath } from '../services/upload.js';
import type { AppEnv } from '../types/env.js';

export const receiptsRouter = new Hono<AppEnv>();

// GET /uploads/:filename - Secure receipt file serving with tenant boundary check
receiptsRouter.get('/:filename', authMiddleware, async (c) => {
  const user = c.get('user');
  const filename = c.req.param('filename');
  const safePath = getReceiptAbsolutePath(filename);
  if (!safePath) {
    return c.json({ success: false, error: 'Berkas tidak ditemukan' }, 404);
  }

  const doc = db
    .select({ groupId: groupDocuments.groupId, title: groupDocuments.title })
    .from(groupDocuments)
    .where(eq(groupDocuments.filePath, filename))
    .get();

  // Enforce tenant authorization: Super Admin can access all; members only their group's receipts
  if (user.systemRole !== 'SUPER_ADMIN') {
    let targetGroupId = doc?.groupId || null;

    if (!targetGroupId) {
      const tx = db
        .select({ groupId: transactions.groupId })
        .from(transactions)
        .where(eq(transactions.receiptPath, filename))
        .get();
      targetGroupId = tx?.groupId || null;
    }

    if (!targetGroupId) {
      return c.json({ success: false, error: 'Akses ditolak: Dokumen tidak terikat pada grup' }, 403);
    }

    const membership = db
      .select({ id: groupMembers.id })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, targetGroupId), eq(groupMembers.userId, user.id)))
      .get();

    if (!membership) {
      return c.json({ success: false, error: 'Akses ditolak: Anda tidak memiliki akses ke berkas grup ini' }, 403);
    }
  }

  const ext = path.extname(filename).toLowerCase();
  const mimeTypes: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.pdf': 'application/pdf',
  };

  const contentType = mimeTypes[ext] || 'application/octet-stream';
  const isDownload = c.req.query('download') === '1';
  const cleanTitle = (doc?.title || path.basename(filename, ext))
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'dokumen';

  c.header('Content-Type', contentType);
  c.header('X-Content-Type-Options', 'nosniff');
  if (ext === '.pdf') {
    c.header('Content-Security-Policy', "sandbox; default-src 'none'");
  }
  c.header(
    'Content-Disposition',
    isDownload
      ? `attachment; filename="${cleanTitle}${ext}"`
      : `inline; filename="${path.basename(filename)}"`
  );
  c.header('Cache-Control', 'private, no-cache, no-store, must-revalidate');

  const fileStream = fs.createReadStream(safePath);
  return c.body(fileStream as any);
});

