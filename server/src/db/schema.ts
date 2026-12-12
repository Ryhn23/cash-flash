import { sqliteTable, text, integer, real, uniqueIndex, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// 1. Users table
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  systemRole: text('system_role', { enum: ['SUPER_ADMIN', 'USER'] }).notNull().default('USER'),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// 2. Sessions table
export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  csrfToken: text('csrf_token').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  expiresAt: text('expires_at').notNull(),
  lastActiveAt: text('last_active_at'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  sessionExpiresIdx: index('sessions_expires_at_idx').on(table.expiresAt),
}));

// 3. Financial Groups table
export const financialGroups = sqliteTable('financial_groups', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  groupType: text('group_type', { enum: ['MAIN', 'SUB'] }).notNull().default('SUB'),
  parentId: text('parent_id'),
  currency: text('currency').notNull().default('IDR'),
  budgetLimit: integer('budget_limit').notNull().default(0),
  approvalEnabled: integer('approval_enabled').notNull().default(0),
  approvalThreshold: integer('approval_threshold').notNull().default(0),
  isArchived: integer('is_archived').notNull().default(0),
  createdBy: text('created_by').notNull().references(() => users.id),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  parentIdx: index('financial_groups_parent_idx').on(table.parentId),
}));

// 4. Group Members table
export const groupMembers = sqliteTable('group_members', {
  id: text('id').primaryKey(),
  groupId: text('group_id').notNull().references(() => financialGroups.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  groupRole: text('group_role', { enum: ['GROUP_MANAGER', 'EDITOR', 'VIEWER'] }).notNull(),
  joinedAt: text('joined_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  groupUserIdx: uniqueIndex('group_members_group_user_idx').on(table.groupId, table.userId),
}));

// 5. Group Categories table
export const groupCategories = sqliteTable('group_categories', {
  id: text('id').primaryKey(),
  groupId: text('group_id').notNull().references(() => financialGroups.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: text('type', { enum: ['EXPENSE', 'INCOME'] }).notNull().default('EXPENSE'),
  budgetAllocation: integer('budget_allocation').notNull().default(0),
}, (table) => ({
  groupCatNameIdx: uniqueIndex('group_categories_group_name_idx').on(table.groupId, table.name),
}));

// 5b. Group Programs table (Pagu Anggaran per Program)
export const groupPrograms = sqliteTable('group_programs', {
  id: text('id').primaryKey(),
  groupId: text('group_id').notNull().references(() => financialGroups.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  budgetAllocation: integer('budget_allocation').notNull().default(0),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  groupProgramNameIdx: uniqueIndex('group_programs_group_name_idx').on(table.groupId, table.name),
  groupProgramIdx: index('group_programs_group_idx').on(table.groupId),
}));

// 5c. Funding Sources table (Sumber Dana per group)
export const fundingSources = sqliteTable('funding_sources', {
  id: text('id').primaryKey(),
  groupId: text('group_id').notNull().references(() => financialGroups.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  sourceType: text('source_type', { enum: ['DONOR', 'FOUNDATION', 'GRANT', 'INTERNAL', 'OTHER'] }).notNull().default('DONOR'),
  description: text('description'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  groupFundingNameIdx: uniqueIndex('funding_sources_group_name_idx').on(table.groupId, table.name),
  groupFundingIdx: index('funding_sources_group_idx').on(table.groupId),
}));

// Group Units table (Customizable units per group)
export const groupUnits = sqliteTable('group_units', {
  id: text('id').primaryKey(),
  groupId: text('group_id').notNull().references(() => financialGroups.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  groupUnitNameIdx: uniqueIndex('group_units_group_name_idx').on(table.groupId, table.name),
}));

// Cash Accounts table (Multi-account / source of funds per group)
export const cashAccounts = sqliteTable('cash_accounts', {
  id: text('id').primaryKey(),
  groupId: text('group_id').notNull().references(() => financialGroups.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  accountType: text('account_type', { enum: ['CASH', 'BANK', 'EWALLET', 'PETTY_CASH'] }).notNull().default('CASH'),
  bankName: text('bank_name'),
  accountNumber: text('account_number'),
  currency: text('currency'),
  initialBalance: integer('initial_balance').notNull().default(0),
  openingOriginalAmount: real('opening_original_amount'),
  openingExchangeRate: real('opening_exchange_rate'),
  openingDate: text('opening_date'),
  openingConversionNote: text('opening_conversion_note'),
  isDefault: integer('is_default').notNull().default(0),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  groupAccountNameIdx: uniqueIndex('cash_accounts_group_name_idx').on(table.groupId, table.name),
  groupAccountIdx: index('cash_accounts_group_idx').on(table.groupId),
}));

// Closed Periods table (Period Locking per group, YYYY-MM)
export const closedPeriods = sqliteTable('closed_periods', {
  id: text('id').primaryKey(),
  groupId: text('group_id').notNull().references(() => financialGroups.id, { onDelete: 'cascade' }),
  period: text('period').notNull(), // YYYY-MM
  closedBy: text('closed_by').notNull().references(() => users.id),
  closedAt: text('closed_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  note: text('note'),
}, (table) => ({
  groupPeriodIdx: uniqueIndex('closed_periods_group_period_idx').on(table.groupId, table.period),
}));

// 6. Transactions table
export const transactions = sqliteTable('transactions', {
  id: text('id').primaryKey(),
  groupId: text('group_id').notNull().references(() => financialGroups.id, { onDelete: 'cascade' }),
  txDate: text('tx_date').notNull(), // ISO YYYY-MM-DD
  type: text('type', { enum: ['EXPENSE', 'INCOME', 'TRANSFER'] }).notNull().default('EXPENSE'),
  expenseKind: text('expense_kind', { enum: ['REGULAR', 'DEBT_SETTLEMENT'] }).notNull().default('REGULAR'),
  description: text('description').notNull(),
  categoryId: text('category_id').references(() => groupCategories.id, { onDelete: 'set null' }),
  programId: text('program_id').references(() => groupPrograms.id, { onDelete: 'set null' }),
  fundingSourceId: text('funding_source_id').references(() => fundingSources.id, { onDelete: 'set null' }),
  accountId: text('account_id').references(() => cashAccounts.id, { onDelete: 'set null' }),
  transferAccountId: text('transfer_account_id').references(() => cashAccounts.id, { onDelete: 'set null' }),
  quantity: real('quantity').notNull(),
  unit: text('unit').notNull(),
  unitPrice: real('unit_price').notNull(),
  totalPrice: integer('total_price').notNull(), // Base currency amount (integer for IDR/JPY, 2 decimals for USD/EUR/etc.)
  currency: text('currency').notNull().default('IDR'),
  exchangeRate: real('exchange_rate').notNull().default(1),
  originalUnitPrice: real('original_unit_price'),
  originalTotalPrice: real('original_total_price'),
  conversionNote: text('conversion_note'),
  dataStatus: text('data_status', { 
    enum: ['OK', 'INCOMPLETE', 'POTENTIAL_DUPLICATE', 'VERIFIED_DUPLICATE_OK'] 
  }).notNull().default('OK'),
  approvalStatus: text('approval_status', {
    enum: ['APPROVED', 'PENDING', 'REJECTED']
  }).notNull().default('APPROVED'),
  approvedBy: text('approved_by').references(() => users.id),
  approvedAt: text('approved_at'),
  approvalNote: text('approval_note'),
  verificationNote: text('verification_note'),
  verifiedBy: text('verified_by').references(() => users.id),
  receiptPath: text('receipt_path'),
  createdBy: text('created_by').notNull().references(() => users.id),
  updatedBy: text('updated_by').notNull().references(() => users.id),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  groupDateIdx: index('transactions_group_date_idx').on(table.groupId, table.txDate),
  groupIdx: index('transactions_group_idx').on(table.groupId),
  groupStatusIdx: index('transactions_group_status_idx').on(table.groupId, table.dataStatus),
  groupCategoryIdx: index('transactions_group_cat_idx').on(table.groupId, table.categoryId),
  groupProgramIdx: index('transactions_group_program_idx').on(table.groupId, table.programId),
  groupFundingIdx: index('transactions_group_funding_idx').on(table.groupId, table.fundingSourceId),
  groupAccountIdx: index('transactions_group_account_idx').on(table.groupId, table.accountId),
  groupApprovalIdx: index('transactions_group_approval_idx').on(table.groupId, table.approvalStatus),
}));

// 7. Group Documents / Receipt Vault table
export const groupDocuments = sqliteTable('group_documents', {
  id: text('id').primaryKey(),
  groupId: text('group_id').notNull().references(() => financialGroups.id, { onDelete: 'cascade' }),
  transactionId: text('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  originalFilename: text('original_filename'),
  filePath: text('file_path').notNull().unique(),
  mimeType: text('mime_type').notNull().default('image/jpeg'),
  fileSize: integer('file_size').notNull().default(0),
  note: text('note'),
  uploadedBy: text('uploaded_by').notNull().references(() => users.id),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  groupIdx: index('group_documents_group_idx').on(table.groupId),
  txIdx: index('group_documents_tx_idx').on(table.transactionId),
  groupCreatedIdx: index('group_documents_group_created_idx').on(table.groupId, table.createdAt),
}));

// 8. Audit Logs table
export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  groupId: text('group_id').references(() => financialGroups.id, { onDelete: 'cascade' }),
  actorId: text('actor_id').notNull().references(() => users.id),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  oldValues: text('old_values'), // JSON
  newValues: text('new_values'), // JSON
  ipAddress: text('ip_address'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  groupCreatedIdx: index('audit_logs_group_created_idx').on(table.groupId, table.createdAt),
  actorIdx: index('audit_logs_actor_idx').on(table.actorId),
}));

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const banks = sqliteTable('banks', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type FinancialGroup = typeof financialGroups.$inferSelect;
export type GroupMember = typeof groupMembers.$inferSelect;
export type GroupCategory = typeof groupCategories.$inferSelect;
export type GroupProgram = typeof groupPrograms.$inferSelect;
export type FundingSource = typeof fundingSources.$inferSelect;
export type GroupUnit = typeof groupUnits.$inferSelect;
export type Bank = typeof banks.$inferSelect;
export type NewBank = typeof banks.$inferInsert;
export type CashAccount = typeof cashAccounts.$inferSelect;
export type ClosedPeriod = typeof closedPeriods.$inferSelect;
export type GroupDocument = typeof groupDocuments.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
export type AppSetting = typeof appSettings.$inferSelect;
