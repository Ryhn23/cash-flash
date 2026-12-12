export type SystemRole = 'SUPER_ADMIN' | 'USER';
export type GroupRole = 'GROUP_MANAGER' | 'EDITOR' | 'VIEWER';
export type GroupType = 'MAIN' | 'SUB';
export type CurrencyCode = 'IDR' | 'USD' | 'EUR' | 'SGD' | 'MYR' | 'SAR' | 'AUD' | 'GBP' | 'JPY' | 'CNY';
export type TransactionType = 'EXPENSE' | 'INCOME' | 'TRANSFER';
export type ExpenseKind = 'REGULAR' | 'DEBT_SETTLEMENT';
export type DataStatus = 'OK' | 'INCOMPLETE' | 'POTENTIAL_DUPLICATE' | 'VERIFIED_DUPLICATE_OK';
export type ApprovalStatus = 'APPROVED' | 'PENDING' | 'REJECTED';
export type AccountType = 'CASH' | 'BANK' | 'EWALLET' | 'PETTY_CASH';
export type FundingSourceType = 'DONOR' | 'FOUNDATION' | 'GRANT' | 'INTERNAL' | 'OTHER';

export interface User {
  id: string;
  name: string;
  email: string;
  systemRole: SystemRole;
  isActive?: number;
  createdAt?: string;
  updatedAt?: string;
  groups?: Array<{
    groupId: string;
    groupName: string;
    groupRole: GroupRole;
  }>;
}

export interface FinancialGroup {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  groupType?: GroupType;
  parentId?: string | null;
  parentName?: string | null;
  subGroupCount?: number;
  accessScope?: 'DIRECT' | 'INHERITED';
  currency?: CurrencyCode;
  budgetLimit: number;
  approvalEnabled?: number;
  approvalThreshold?: number;
  isArchived: number;
  userRole?: GroupRole;
  memberCount?: number;
  transactionCount?: number;
  createdAt?: string;
}

export interface GroupMember {
  id: string;
  userId: string;
  groupRole: GroupRole;
  joinedAt: string;
  name: string;
  email: string;
  inherited?: boolean;
}

export interface GroupCategory {
  id: string;
  groupId: string;
  name: string;
  type: TransactionType;
  budgetAllocation: number;
}

export interface GroupProgram {
  id: string;
  groupId: string;
  name: string;
  description: string | null;
  budgetAllocation: number;
  isActive: number;
  createdAt?: string;
  expenseTotal?: number;
  settlementTotal?: number;
  netSpent?: number;
  remainingBudget?: number;
  utilizationPct?: number;
  txCount?: number;
}

export interface FundingSource {
  id: string;
  groupId: string;
  name: string;
  sourceType: FundingSourceType;
  description: string | null;
  createdAt?: string;
  incomeTotal?: number;
  expenseTotal?: number;
  netFlow?: number;
  txCount?: number;
}

export interface GroupDocument {
  id: string;
  groupId: string;
  transactionId: string | null;
  title: string;
  originalFilename: string | null;
  filePath: string;
  mimeType: string;
  fileSize: number;
  note: string | null;
  uploadedBy: string;
  uploaderName?: string;
  txDate?: string | null;
  txDescription?: string | null;
  txTotalPrice?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentsResponse {
  success: boolean;
  documents: GroupDocument[];
  stats: {
    totalCount: number;
    linkedCount: number;
    unlinkedCount: number;
    totalSizeBytes: number;
  };
}

export interface BankItem {
  id: string;
  name: string;
  createdAt?: string;
}

export interface CashAccount {
  id: string;
  groupId: string;
  name: string;
  accountType: AccountType;
  bankName?: string | null;
  accountNumber: string | null;
  currency?: CurrencyCode | null;
  initialBalance: number;
  openingOriginalAmount?: number | null;
  openingExchangeRate?: number | null;
  openingDate?: string | null;
  openingConversionNote?: string | null;
  isDefault: number;
  createdAt: string;
  totalIn: number;
  totalOut: number;
  currentBalance: number;
  txCount: number;
  balanceHidden?: boolean;
}

export interface ClosedPeriodItem {
  id: string;
  groupId: string;
  period: string;
  closedBy: string;
  closedByName: string;
  closedAt: string;
  note: string | null;
}

export interface PeriodSummaryItem {
  period: string;
  txCount: number;
  pendingCount: number;
  totalExpense: number;
  totalIncome: number;
  isClosed: boolean;
  closedAt: string | null;
  closedByName: string | null;
  note: string | null;
}

export interface FinancialReport {
  groupType?: GroupType;
  parentId?: string | null;
  hideCashBalance?: boolean;
  period: string;
  prevPeriod: string;
  isClosed: boolean;
  groupName: string;
  currency?: CurrencyCode;
  budgetLimit: number;
  generatedAt: string;
  current: {
    totalExpense: number;
    totalIncome: number;
    netCashflow: number;
    totalTransfer: number;
    txCount: number;
    pendingCount: number;
  };
  previous: {
    totalExpense: number;
    totalIncome: number;
    netCashflow: number;
    txCount: number;
  };
  delta: {
    expenseDiff: number;
    expensePct: number | null;
    incomeDiff: number;
    incomePct: number | null;
    netDiff: number;
  };
  budgetVsActual: Array<{
    id: string | null;
    name: string;
    budgetAllocation: number;
    actual: number;
    settlementTotal?: number;
    prevActual: number;
    variance: number;
    utilizationPct: number;
    momPct: number | null;
  }>;
  fundingSourceSummary?: Array<{
    id: string;
    name: string;
    sourceType: FundingSourceType;
    inflow: number;
    outflow: number;
    netFlow: number;
    txCount: number;
  }>;
  accountCashflow: Array<{
    id: string;
    name: string;
    accountType: AccountType;
    bankName?: string | null;
    accountNumber: string | null;
    openingBalance: number;
    openingConversionNote?: string | null;
    inflow: number;
    outflow: number;
    transferIn: number;
    transferOut: number;
    closingBalance: number;
  }>;
  monthlyTrend: Array<{
    period: string;
    expense: number;
    income: number;
    net: number;
  }>;
  topExpenses: TopExpenseItem[];
}

export interface Transaction {
  id: string;
  groupId: string;
  txDate: string;
  type: TransactionType;
  expenseKind?: ExpenseKind;
  description: string;
  categoryId: string | null;
  categoryName?: string | null;
  programId?: string | null;
  programName?: string | null;
  fundingSourceId?: string | null;
  fundingSourceName?: string | null;
  accountId?: string | null;
  accountName?: string | null;
  transferAccountId?: string | null;
  transferAccountName?: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  currency?: CurrencyCode;
  exchangeRate?: number;
  originalUnitPrice?: number | null;
  originalTotalPrice?: number | null;
  conversionNote?: string | null;
  dataStatus: DataStatus;
  approvalStatus?: ApprovalStatus;
  approvedBy?: string | null;
  approvedAt?: string | null;
  approvalNote?: string | null;
  verificationNote: string | null;
  verifiedBy: string | null;
  receiptPath: string | null;
  attachmentCount?: number;
  createdBy: string;
  creatorName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnalyticsKpis {
  totalExpense: number;
  totalIncome: number;
  totalTransfer?: number;
  totalCashBalance?: number;
  hideCashBalance?: boolean;
  budgetEffective: number;
  remainingBalance: number;
  remainingPercentage: number;
  totalTransactions: number;
  expenseCount?: number;
  incomeCount?: number;
  maxExpense?: number;
  avgExpense?: number;
  minExpense?: number;
  receiptCount?: number;
  receiptCoveragePct?: number;
  budgetUtilizationPct?: number;
  needsReviewCount: number;
  pendingApprovalCount?: number;
  pendingApprovalAmount?: number;
  reconciliationStatus: 'OK - Sama' | 'Selisih';
  sumFromLedger: number;
  sumFromCategoryBreakdown: number;
}

export interface CategoryBreakdownItem {
  id: string | null;
  name: string;
  count: number;
  total: number;
  allocation: number;
  percentage: number;
}

export interface TimelineItem {
  date: string;
  expense: number;
  income: number;
  count?: number;
  cumulativeExpense?: number;
  runningBalance?: number;
}

export interface TopExpenseItem {
  id: string;
  txDate: string;
  description: string;
  subGroupName?: string | null;
  categoryName: string;
  programName?: string | null;
  fundingSourceName?: string | null;
  totalPrice: number;
  currency?: CurrencyCode;
  exchangeRate?: number;
  originalTotalPrice?: number | null;
  conversionNote?: string | null;
  dataStatus: DataStatus;
}

export interface ProgramBreakdownItem {
  id: string | null;
  name: string;
  description?: string | null;
  budgetAllocation: number;
  isActive: number;
  count: number;
  expenseTotal: number;
  settlementTotal: number;
  netSpent: number;
  remainingBudget: number;
  utilizationPct: number;
  percentage: number;
}

export interface FundingSourceBreakdownItem {
  id: string | null;
  name: string;
  sourceType: FundingSourceType;
  count: number;
  incomeTotal: number;
  expenseTotal: number;
  netFlow: number;
}

export interface SubGroupBreakdownItem {
  id: string;
  name: string;
  slug: string;
  budgetLimit: number;
  totalAllocatedProgramBudget: number;
  totalExpense: number;
  remainingBudget: number;
  txCount: number;
  utilizationPct: number;
  percentage: number;
}

export interface AnalyticsReport {
  groupType?: GroupType;
  parentId?: string | null;
  currency?: CurrencyCode;
  kpis: AnalyticsKpis;
  accountBalances?: CashAccount[];
  categoryBreakdown: CategoryBreakdownItem[];
  programBreakdown?: ProgramBreakdownItem[];
  fundingSourceBreakdown?: FundingSourceBreakdownItem[];
  subGroupBreakdown?: SubGroupBreakdownItem[];
  timeline: TimelineItem[];
  topExpenses: TopExpenseItem[];
}

export interface AuditLogItem {
  id: string;
  groupId: string | null;
  actorId: string;
  actorName: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValues: string | null;
  newValues: string | null;
  ipAddress: string | null;
  createdAt: string;
}
