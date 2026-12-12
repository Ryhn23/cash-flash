import { v4 as uuidv4 } from 'uuid';
import { db, initDb } from './index.js';
import {
  users,
  financialGroups,
  groupMembers,
  groupCategories,
  groupPrograms,
  fundingSources,
  groupUnits,
  cashAccounts,
  transactions,
  appSettings,
} from './schema.js';
import { hashPassword } from '../utils/security.js';
import { recalculateGroupAnomalies } from '../services/anomaly.js';
import { recordAuditLog } from '../services/audit.js';

export async function runSeed() {
  console.log('--- Initializing database schema ---');
  initDb();

  console.log('--- Seeding Users ---');

  // Check if admin already exists
  const existingAdmin = db.select().from(users).all();
  if (existingAdmin.length > 0) {
    console.log('Database already contains users. Checking if BELANJA SAFIR exists...');
    const existingGroup = db.select().from(financialGroups).all();
    if (existingGroup.length > 0) {
      console.log('BELANJA SAFIR already seeded.');
      return;
    }
  }

  // 1. SUPER_ADMIN
  const superAdminId = uuidv4();
  const superAdminHash = await hashPassword('AdminPassword123!');
  db.insert(users)
    .values({
      id: superAdminId,
      name: 'Administrator Utama',
      email: 'admin@nextcash.io',
      passwordHash: superAdminHash,
      systemRole: 'SUPER_ADMIN',
      isActive: 1,
    })
    .run();
  console.log('Seeded SUPER_ADMIN: admin@nextcash.io / AdminPassword123!');

  // 2. Sample User 1: Bendahara Utama (GROUP_MANAGER)
  const bendaharaId = uuidv4();
  const bendaharaHash = await hashPassword('SafirPassword123!');
  db.insert(users)
    .values({
      id: bendaharaId,
      name: 'Fathir Bendahara',
      email: 'bendahara@safir.org',
      passwordHash: bendaharaHash,
      systemRole: 'USER',
      isActive: 1,
    })
    .run();
  console.log('Seeded USER (GROUP_MANAGER): bendahara@safir.org / SafirPassword123!');

  // 3. Sample User 2: Staf Pencatat (EDITOR)
  const stafId = uuidv4();
  const stafHash = await hashPassword('SafirPassword123!');
  db.insert(users)
    .values({
      id: stafId,
      name: 'Ahmad Staf Pencatat',
      email: 'staf@safir.org',
      passwordHash: stafHash,
      systemRole: 'USER',
      isActive: 1,
    })
    .run();
  console.log('Seeded USER (EDITOR): staf@safir.org / SafirPassword123!');

  // 3b. Sample User 3: Auditor Pengamat (VIEWER)
  const auditorId = uuidv4();
  const auditorHash = await hashPassword('SafirPassword123!');
  db.insert(users)
    .values({
      id: auditorId,
      name: 'Dewi Auditor',
      email: 'auditor@safir.org',
      passwordHash: auditorHash,
      systemRole: 'USER',
      isActive: 1,
    })
    .run();
  console.log('Seeded USER (VIEWER): auditor@safir.org / SafirPassword123!');

  // 4. Main Financial Group: "KAS UTAMA SAFIR"
  console.log('--- Seeding Main Group: KAS UTAMA SAFIR & Sub-Group: BELANJA SAFIR ---');
  const mainGroupId = uuidv4();
  db.insert(financialGroups)
    .values({
      id: mainGroupId,
      name: 'KAS UTAMA SAFIR',
      slug: 'kas-utama-safir',
      description: 'Grup keuangan utama (rekening kas pusat & penerimaan dana)',
      groupType: 'MAIN',
      parentId: null,
      budgetLimit: 75000000, // Rp 75.000.000
      createdBy: superAdminId,
    })
    .run();

  // Assign Main Group Managers (inherit access to all Sub-Groups)
  db.insert(groupMembers)
    .values({
      id: uuidv4(),
      groupId: mainGroupId,
      userId: superAdminId,
      groupRole: 'GROUP_MANAGER',
    })
    .run();

  db.insert(groupMembers)
    .values({
      id: uuidv4(),
      groupId: mainGroupId,
      userId: bendaharaId,
      groupRole: 'GROUP_MANAGER',
    })
    .run();

  // 4b. Sub-Group: "BELANJA SAFIR"
  const safirGroupId = uuidv4();
  db.insert(financialGroups)
    .values({
      id: safirGroupId,
      name: 'BELANJA SAFIR',
      slug: 'belanja-safir',
      description: 'Pembukuan & Manajemen Belanja Operasional Kontingen Safir',
      groupType: 'SUB',
      parentId: mainGroupId,
      budgetLimit: 75000000, // Rp 75.000.000
      createdBy: superAdminId,
    })
    .run();

  // Assign Sub-Group-only Members (Staf & Auditor cannot see Main Group balance)
  db.insert(groupMembers)
    .values({
      id: uuidv4(),
      groupId: safirGroupId,
      userId: stafId,
      groupRole: 'EDITOR',
    })
    .run();

  db.insert(groupMembers)
    .values({
      id: uuidv4(),
      groupId: safirGroupId,
      userId: auditorId,
      groupRole: 'VIEWER',
    })
    .run();

  // Default Categories (classification labels only; budget allocation now lives on Programs)
  const categoryNames = [
    'Tempat Tinggal',
    'Kantor',
    'Perlengkapan',
    'Elektronik',
    'Listrik',
    'Transportasi',
    'Tiket',
    'Coffee Break',
    'Snack',
    'Lainnya',
  ];

  const catMap = new Map<string, string>();
  for (const name of categoryNames) {
    const catId = uuidv4();
    db.insert(groupCategories)
      .values({
        id: catId,
        groupId: safirGroupId,
        name,
        type: 'EXPENSE',
        budgetAllocation: 0,
      })
      .run();
    catMap.set(name, catId);
  }

  // Default Programs & Pagu Anggaran
  const programDefs = [
    { name: 'Operasional & Penginapan', description: 'Penginapan kontingen, listrik, dan kebutuhan kantor', budget: 35000000 },
    { name: 'Transportasi & Tiket', description: 'Armada lokal, BBM, dan tiket perjalanan tim', budget: 20000000 },
    { name: 'Konsumsi & Perlengkapan', description: 'Snack rapat, coffee break, dan perlengkapan lapangan', budget: 20000000 },
  ];
  const progMap = new Map<string, string>();
  for (const p of programDefs) {
    const progId = uuidv4();
    db.insert(groupPrograms)
      .values({
        id: progId,
        groupId: safirGroupId,
        name: p.name,
        description: p.description,
        budgetAllocation: p.budget,
        isActive: 1,
      })
      .run();
    progMap.set(p.name, progId);
  }

  // Default Funding Sources (Sumber Dana) live on Main Group
  const fundingDefs = [
    { name: 'Yayasan Pusat', sourceType: 'FOUNDATION' as const, description: 'Alokasi dana operasional dari yayasan pusat' },
    { name: 'Donatur Individu', sourceType: 'DONOR' as const, description: 'Sumbangan langsung dari donatur perorangan' },
    { name: 'Kas Internal', sourceType: 'INTERNAL' as const, description: 'Dana kas internal grup' },
  ];
  const fundMap = new Map<string, string>();
  for (const f of fundingDefs) {
    const fundId = uuidv4();
    db.insert(fundingSources)
      .values({
        id: fundId,
        groupId: mainGroupId,
        name: f.name,
        sourceType: f.sourceType,
        description: f.description,
      })
      .run();
    fundMap.set(f.name, fundId);
  }

  // Units (for both Main and Sub-Group)
  const units = ['Unit', 'Paket', 'Pcs', 'Lusin', 'Liter', 'Kg', 'Rim', 'Kotak', 'Hari', 'Tiket'];
  for (const u of units) {
    db.insert(groupUnits)
      .values({
        id: uuidv4(),
        groupId: safirGroupId,
        name: u,
      })
      .run();
    db.insert(groupUnits)
      .values({
        id: uuidv4(),
        groupId: mainGroupId,
        name: u,
      })
      .run();
  }

  // Cash Accounts live on Main Group
  const kasUtamaId = uuidv4();
  const bcaId = uuidv4();
  db.insert(cashAccounts)
    .values([
      {
        id: kasUtamaId,
        groupId: mainGroupId,
        name: 'Kas Utama',
        accountType: 'CASH',
        initialBalance: 25000000,
        isDefault: 1,
      },
      {
        id: bcaId,
        groupId: mainGroupId,
        name: 'Rekening Operasional BCA',
        accountType: 'BANK',
        accountNumber: '8820-1142',
        initialBalance: 50000000,
        isDefault: 0,
      },
    ])
    .run();

  // Transactions (Including duplicate test cases: Token Listrik & Kipas Kamar)
  const initialTransactions = [
    {
      txDate: '2026-10-15',
      type: 'EXPENSE' as const,
      description: 'Sewa Penginapan Safir 5 Hari',
      category: 'Tempat Tinggal',
      quantity: 1,
      unit: 'Paket',
      unitPrice: 18500000,
      totalPrice: 18500000,
      creator: stafId,
      note: 'Kontrak sewa penginapan kontingen 5 kamar',
    },
    {
      txDate: '2026-10-16',
      type: 'EXPENSE' as const,
      description: 'ATK dan Kertas HVS Kantor',
      category: 'Kantor',
      quantity: 5,
      unit: 'Rim',
      unitPrice: 65000,
      totalPrice: 325000,
      creator: stafId,
      note: 'HVS PaperOne A4 80gr',
    },
    // DUPLICATE PAIR 1: Token Listrik
    {
      txDate: '2026-10-18',
      type: 'EXPENSE' as const,
      description: 'Token Listrik Mess Utama',
      category: 'Listrik',
      quantity: 1,
      unit: 'Unit',
      unitPrice: 500000,
      totalPrice: 500000,
      creator: stafId,
      note: 'Token PLN No. Meter 1425890012',
    },
    {
      txDate: '2026-10-18',
      type: 'EXPENSE' as const,
      description: 'Token Listrik Mess Utama',
      category: 'Listrik',
      quantity: 1,
      unit: 'Unit',
      unitPrice: 500000,
      totalPrice: 500000,
      creator: bendaharaId,
      note: 'Token PLN No. Meter 1425890012 (Baris duplikat terdeteksi otomatis)',
    },
    // DUPLICATE PAIR 2: Kipas Kamar
    {
      txDate: '2026-10-20',
      type: 'EXPENSE' as const,
      description: 'Kipas Kamar Stand Fan Miyako',
      category: 'Elektronik',
      quantity: 2,
      unit: 'Unit',
      unitPrice: 275000,
      totalPrice: 550000,
      creator: stafId,
      note: 'Kipas angin berdiri untuk ruang medis',
    },
    {
      txDate: '2026-10-20',
      type: 'EXPENSE' as const,
      description: 'Kipas Kamar Stand Fan Miyako',
      category: 'Elektronik',
      quantity: 2,
      unit: 'Unit',
      unitPrice: 275000,
      totalPrice: 550000,
      creator: stafId,
      note: 'Pembelian kedua untuk ruang istirahat',
    },
    {
      txDate: '2026-10-21',
      type: 'EXPENSE' as const,
      description: 'Konsumsi Snack Rapat Koordinasi',
      category: 'Snack',
      quantity: 45,
      unit: 'Kotak',
      unitPrice: 15000,
      totalPrice: 675000,
      creator: stafId,
      note: 'Kue basah + air mineral botol',
    },
    {
      txDate: '2026-10-22',
      type: 'EXPENSE' as const,
      description: 'Sewa Minibus Elf Antar Jemput',
      category: 'Transportasi',
      quantity: 3,
      unit: 'Hari',
      unitPrice: 1200000,
      totalPrice: 3600000,
      creator: stafId,
      note: 'Armada transportasi lokal supir + bbm',
    },
    {
      txDate: '2026-10-23',
      type: 'EXPENSE' as const,
      description: 'Coffee Break Peserta Evaluasi',
      category: 'Coffee Break',
      quantity: 50,
      unit: 'Paket',
      unitPrice: 25000,
      totalPrice: 1250000,
      creator: stafId,
      note: 'Kopi, teh, snack box sore',
    },
    {
      txDate: '2026-10-24',
      type: 'EXPENSE' as const,
      description: 'Tiket Kereta Eksekutif Tim Advance',
      category: 'Tiket',
      quantity: 4,
      unit: 'Tiket',
      unitPrice: 450000,
      totalPrice: 1800000,
      creator: stafId,
      note: 'KA Argo Parahyangan Jakarta-Bandung PP',
    },
    // Uncategorized row demonstration
    {
      txDate: '2026-10-25',
      type: 'EXPENSE' as const,
      description: 'Pengeluaran Darurat Medis & Obat Lapangan',
      category: null,
      quantity: 1,
      unit: 'Paket',
      unitPrice: 485000,
      totalPrice: 485000,
      creator: stafId,
      note: 'Belum dikategorikan oleh staf penginput',
    },
    // Income row
    {
      txDate: '2026-10-14',
      type: 'INCOME' as const,
      description: 'Penerimaan Alokasi Dana Termin I Safir',
      category: 'Lainnya',
      quantity: 1,
      unit: 'Paket',
      unitPrice: 75000000,
      totalPrice: 75000000,
      creator: bendaharaId,
      note: 'Transfer rekening kas operasional panitia',
    },
  ];

  for (const t of initialTransactions) {
    const accountId = t.totalPrice >= 1500000 ? bcaId : kasUtamaId;
    const programName =
      t.category === 'Transportasi' || t.category === 'Tiket'
        ? 'Transportasi & Tiket'
        : t.category === 'Snack' || t.category === 'Coffee Break' || t.category === null
          ? 'Konsumsi & Perlengkapan'
          : 'Operasional & Penginapan';
    const fundingName = t.type === 'INCOME' ? 'Yayasan Pusat' : 'Yayasan Pusat';
    db.insert(transactions)
      .values({
        id: uuidv4(),
        groupId: t.type === 'INCOME' ? mainGroupId : safirGroupId,
        txDate: t.txDate,
        type: t.type,
        description: t.description,
        categoryId: t.type === 'INCOME' ? null : (t.category ? catMap.get(t.category) || null : null),
        programId: t.type === 'EXPENSE' ? progMap.get(programName) || null : null,
        fundingSourceId: fundMap.get(fundingName) || null,
        accountId,
        quantity: t.quantity,
        unit: t.unit,
        unitPrice: t.unitPrice,
        totalPrice: t.totalPrice,
        dataStatus: 'OK',
        approvalStatus: 'APPROVED',
        verificationNote: t.note,
        createdBy: t.creator,
        updatedBy: t.creator,
      })
      .run();
  }

  // Recalculate group anomalies
  recalculateGroupAnomalies(safirGroupId);
  recalculateGroupAnomalies(mainGroupId);

  db.insert(appSettings)
    .values({ key: 'hierarchy_migrated_v1', value: '1' })
    .onConflictDoNothing()
    .run();

  // Initial audit log
  recordAuditLog({
    groupId: safirGroupId,
    actorId: superAdminId,
    action: 'SEED_INITIAL_DATA',
    entityType: 'GROUP',
    entityId: safirGroupId,
    newValues: { message: 'Inisialisasi grup BELANJA SAFIR dan transaksi awal' },
  });

  console.log('--- Seeding completed successfully! ---');
}

// Execute if run directly
if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    });
}
