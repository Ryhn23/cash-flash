import { Hono } from 'hono';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import { groupDocuments } from '../db/schema.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { rateLimit, getClientIp } from '../middleware/rate-limit.js';
import { verifyMagicBytes, saveUploadedReceiptWithMeta } from '../services/upload.js';
import { scanInvoiceImage, parseInvoiceText } from '../services/smart-import.js';
import { stripHtml } from '../utils/security.js';
import type { AppEnv } from '../types/env.js';

export const smartImportRouter = new Hono<AppEnv>();

smartImportRouter.use('*', authMiddleware, csrfProtection);

const smartImportRateLimiter = rateLimit({
  storeName: 'smart-import',
  max: process.env.NODE_ENV === 'test' ? 1000 : 15,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (c) => c.get('user')?.id || getClientIp(c),
  message: 'Batas pemindaian nota tercapai (maksimal 15x per 15 menit). Silakan coba lagi nanti.',
});

// POST /api/groups/:groupId/smart-import/scan
smartImportRouter.post('/:groupId/smart-import/scan', requireGroupAccess('EDITOR'), smartImportRateLimiter, async (c) => {
  const actor = c.get('user');
  const groupId = c.req.param('groupId');
  const body = await c.req.parseBody();
  const file = body['file'];

  if (!file || !(file instanceof File)) {
    return c.json({ success: false, error: 'Berkas gambar faktur/nota wajib diunggah' }, 400);
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  // Validate Magic Bytes (Must be authentic PNG, JPG, or WEBP image)
  const { valid, ext } = verifyMagicBytes(buffer);
  if (!valid || (ext !== 'png' && ext !== 'jpg' && ext !== 'webp')) {
    return c.json(
      {
        success: false,
        error: 'Format berkas tidak didukung. Harap unggah foto/scan nota dalam format JPG, PNG, atau WEBP.',
      },
      400
    );
  }

  // 1. Save uploaded receipt image securely to storage
  const saved = await saveUploadedReceiptWithMeta(buffer);

  // 2. Perform OCR and deterministic heuristic parsing
  let detected;
  try {
    detected = await scanInvoiceImage(buffer);
  } catch {
    // Graceful fallback if OCR fails to process image
    detected = parseInvoiceText('');
  }

  // 3. Bind uploaded file immediately to this tenant's document vault
  const originalName = file.name ? stripHtml(path.basename(file.name)) : null;
  const docTitle = (detected.description || 'Hasil Scan Nota').slice(0, 120);
  db.insert(groupDocuments)
    .values({
      id: uuidv4(),
      groupId,
      transactionId: null,
      title: docTitle,
      originalFilename: originalName,
      filePath: saved.filename,
      mimeType: saved.mime,
      fileSize: saved.size,
      uploadedBy: actor.id,
    })
    .run();

  return c.json({
    success: true,
    detected,
    receiptPath: saved.filename,
  });
});

