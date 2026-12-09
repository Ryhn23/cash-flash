import fs from 'node:fs';
import path from 'node:path';
import { eq, and, desc, ne } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import { groupDocuments, transactions } from '../db/schema.js';
import { getReceiptAbsolutePath } from './upload.js';

export function inferMimeFromFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.pdf') return 'application/pdf';
  return 'image/jpeg';
}

export function syncTransactionReceiptPath(groupId: string, transactionId: string): void {
  const latestDoc = db
    .select({ filePath: groupDocuments.filePath })
    .from(groupDocuments)
    .where(and(eq(groupDocuments.groupId, groupId), eq(groupDocuments.transactionId, transactionId)))
    .orderBy(desc(groupDocuments.createdAt))
    .get();

  db.update(transactions)
    .set({ receiptPath: latestDoc?.filePath || null })
    .where(and(eq(transactions.id, transactionId), eq(transactions.groupId, groupId)))
    .run();
}

export function ensureDocumentForReceiptPath(params: {
  groupId: string;
  transactionId: string | null;
  receiptPath: string;
  title: string;
  uploadedBy: string;
}): void {
  const existing = db
    .select()
    .from(groupDocuments)
    .where(eq(groupDocuments.filePath, params.receiptPath))
    .get();

  if (existing) {
    if (params.transactionId && !existing.transactionId && existing.groupId === params.groupId) {
      db.update(groupDocuments)
        .set({
          transactionId: params.transactionId,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(groupDocuments.id, existing.id))
        .run();
    }
    return;
  }

  const fullPath = getReceiptAbsolutePath(params.receiptPath);
  let size = 0;
  if (fullPath && fs.existsSync(fullPath)) {
    try {
      size = fs.statSync(fullPath).size;
    } catch {
      size = 0;
    }
  }

  db.insert(groupDocuments)
    .values({
      id: uuidv4(),
      groupId: params.groupId,
      transactionId: params.transactionId,
      title: params.title.trim() || 'Dokumen Struk',
      originalFilename: path.basename(params.receiptPath),
      filePath: params.receiptPath,
      mimeType: inferMimeFromFilename(params.receiptPath),
      fileSize: size,
      uploadedBy: params.uploadedBy,
    })
    .run();
}

export function safeDeletePhysicalFileIfUnused(filePath: string, excludeDocId?: string): void {
  const stillInDocs = excludeDocId
    ? db
        .select({ id: groupDocuments.id })
        .from(groupDocuments)
        .where(and(eq(groupDocuments.filePath, filePath), ne(groupDocuments.id, excludeDocId)))
        .get()
    : db
        .select({ id: groupDocuments.id })
        .from(groupDocuments)
        .where(eq(groupDocuments.filePath, filePath))
        .get();

  if (stillInDocs) return;

  const stillInTx = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(eq(transactions.receiptPath, filePath))
    .get();

  if (stillInTx) return;

  const fullPath = getReceiptAbsolutePath(filePath);
  if (fullPath && fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore file unlink errors
    }
  }
}
