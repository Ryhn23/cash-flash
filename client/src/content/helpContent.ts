export type HelpLang = 'id' | 'en';
export type HelpTargetTab = 'dashboard' | 'ledger' | 'documents' | 'reports' | 'settings' | 'admin';

export interface WorkflowStepItem {
  step: string;
  title: string;
  summary: string;
  targetTab: HelpTargetTab;
}

export interface RoleMatrixRow {
  role: string;
  scope: string;
  recordTx: boolean;
  approveLock: boolean;
  manageVault: boolean;
  manageSettings: boolean;
  manageUsers: boolean;
}

export interface FeatureGuideItem {
  id: string;
  icon: string;
  title: string;
  summary: string;
  targetTab: HelpTargetTab;
  steps: string[];
  tip: string;
}

export interface UseCaseItem {
  id: string;
  title: string;
  actor: string;
  scenario: string;
  steps: string[];
  outcome: string;
  targetTab: HelpTargetTab;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface HelpContentBundle {
  workflowTitle: string;
  workflowSteps: WorkflowStepItem[];
  roleHeaders: {
    role: string;
    scope: string;
    recordTx: string;
    approveLock: string;
    manageVault: string;
    manageSettings: string;
    manageUsers: string;
  };
  roleMatrix: RoleMatrixRow[];
  features: FeatureGuideItem[];
  useCases: UseCaseItem[];
  faqs: FaqItem[];
}

const idBundle: HelpContentBundle = {
  workflowTitle: 'ALUR KERJA STANDAR',
  workflowSteps: [
    {
      step: '01',
      title: 'Siapkan Rekening & Kategori',
      summary: 'Buat rekening kas/bank, atur anggaran kategori, dan undang anggota tim di Pengaturan.',
      targetTab: 'settings',
    },
    {
      step: '02',
      title: 'Unggah Struk ke Arsip Dokumen',
      summary: 'Simpan foto struk/invoice lebih dulu agar setiap transaksi punya bukti terarsip rapi.',
      targetTab: 'documents',
    },
    {
      step: '03',
      title: 'Catat & Setujui Transaksi',
      summary: 'Input kas masuk/keluar atau transfer, kaitkan lampiran, dan selesaikan persetujuan.',
      targetTab: 'ledger',
    },
    {
      step: '04',
      title: 'Pantau, Kunci & Ekspor Laporan',
      summary: 'Cek Ringkasan real-time, kunci periode tutup buku, lalu ekspor Excel atau PDF.',
      targetTab: 'reports',
    },
  ],
  roleHeaders: {
    role: 'Peran',
    scope: 'Cakupan Akses',
    recordTx: 'Catat & Edit',
    approveLock: 'Setujui & Kunci',
    manageVault: 'Arsip Dokumen',
    manageSettings: 'Pengaturan Grup',
    manageUsers: 'Admin Sistem',
  },
  roleMatrix: [
    {
      role: 'Viewer',
      scope: 'Pemantau / Auditor baca-saja',
      recordTx: false,
      approveLock: false,
      manageVault: false,
      manageSettings: false,
      manageUsers: false,
    },
    {
      role: 'Editor (Staf)',
      scope: 'Operasional pencatatan harian',
      recordTx: true,
      approveLock: false,
      manageVault: true,
      manageSettings: false,
      manageUsers: false,
    },
    {
      role: 'Group Manager (Bendahara)',
      scope: 'Pengelola penuh satu grup kas',
      recordTx: true,
      approveLock: true,
      manageVault: true,
      manageSettings: true,
      manageUsers: false,
    },
    {
      role: 'Super Admin',
      scope: 'Seluruh grup, pengguna, & audit',
      recordTx: true,
      approveLock: true,
      manageVault: true,
      manageSettings: true,
      manageUsers: true,
    },
  ],
  features: [
    {
      id: 'dashboard',
      icon: 'fa-solid fa-chart-line',
      title: 'Ringkasan Keuangan (Dashboard)',
      summary: 'Pantau total kas bersih, tren pemasukan vs pengeluaran, komposisi kategori, dan daftar transaksi perlu perhatian.',
      targetTab: 'dashboard',
      steps: [
        'Pilih grup kerja aktif di dropdown header atas.',
        'Periksa kartu saldo bersih, arus kas bulan berjalan, dan sisa anggaran.',
        'Gunakan grafik tren dan proporsi kategori untuk mendeteksi lonjakan biaya.',
      ],
      tip: 'Klik langsung kartu atau tautan transaksi untuk menindaklanjuti item yang belum lengkap.',
    },
    {
      id: 'ledger',
      icon: 'fa-solid fa-table-list',
      title: 'Buku Kas & Transaksi',
      summary: 'Catat pemasukan, pengeluaran, pencarian filter multi-kolom, deteksi transaksi ganda, dan ekspor CSV.',
      targetTab: 'ledger',
      steps: [
        'Klik Tambah Transaksi untuk mencatat kas masuk/keluar beserta rekening, kategori, jumlah, dan harga satuan.',
        'Gunakan filter pencarian, tipe, kategori, rekening, atau status di bilah atas tabel.',
        'Jika muncul status Indikasi Ganda pada 2 transaksi mirip, klik Bukan Ganda bila memang transaksi berbeda.',
      ],
      tip: 'Gunakan fitur Impor Cerdas (OCR) saat membuat transaksi untuk membaca nominal & tanggal dari foto invoice.',
    },
    {
      id: 'transfer',
      icon: 'fa-solid fa-right-left',
      title: 'Transfer Antar Rekening',
      summary: 'Pindahkan saldo antar rekening internal (misalnya Bank ke Kas Tunai) tanpa mengacaukan total pemasukan/pengeluaran.',
      targetTab: 'ledger',
      steps: [
        'Buka menu Transaksi lalu klik tombol Transfer Rekening.',
        'Pilih rekening sumber, rekening tujuan, nominal, dan catatan keperluan.',
        'Simpan untuk mencatat mutasi berpasangan secara otomatis.',
      ],
      tip: 'Mutasi transfer tampil terpisah pada laporan rekening sehingga arus kas operasional tetap akurat.',
    },
    {
      id: 'documents',
      icon: 'fa-solid fa-folder-open',
      title: 'Arsip Dokumen & Multi-Lampiran',
      summary: 'Gudang terpusat untuk menyimpan foto struk/faktur berlabel nama, mencari berdasarkan tautan, dan mengekspor daftar ke Excel.',
      targetTab: 'documents',
      steps: [
        'Buka menu Dokumen lalu klik Unggah Dokumen, isi nama label yang jelas (mis. Struk PLN Okt), lalu pilih file gambar/PDF.',
        'Gunakan filter Semua / Terkait / Belum Terkait untuk mengecek struk yang belum dipasangkan ke transaksi.',
        'Pada baris transaksi di Buku Kas, klik ikon Bukti untuk melampirkan file baru atau memilih dari Arsip Dokumen.',
      ],
      tip: 'Satu transaksi dapat memiliki beberapa lampiran sekaligus (mis. faktur + bukti transfer).',
    },
    {
      id: 'approvals',
      icon: 'fa-solid fa-circle-check',
      title: 'Persetujuan & Penguncian Periode',
      summary: 'Kontrol internal untuk meninjau transaksi menunggu persetujuan dan mengunci pembukuan bulanan.',
      targetTab: 'reports',
      steps: [
        'Bendahara/Admin meninjau transaksi berstatus Menunggu Persetujuan dan memilih Setujui atau Tolak.',
        'Setelah rekonsiliasi akhir bulan selesai, buka menu Laporan dan pilih bulan terkait.',
        'Klik Kunci Periode agar transaksi pada bulan tersebut tidak dapat diubah atau dihapus.',
      ],
      tip: 'Buka kunci periode hanya dilakukan oleh Group Manager/Super Admin jika ada koreksi audit resmi.',
    },
    {
      id: 'reports',
      icon: 'fa-solid fa-file-invoice-dollar',
      title: 'Laporan Bulanan & Ekspor Excel/PDF',
      summary: 'Rekap saldo per rekening, realisasi vs anggaran per kategori, tren 6 bulan, dan daftar pengeluaran terbesar.',
      targetTab: 'reports',
      steps: [
        'Pilih bulan laporan menggunakan pemilih periode di pojok kiri atas.',
        'Periksa tabel Saldo per Rekening dan Realisasi vs Anggaran.',
        'Klik Unduh Excel (.xlsx) untuk olah data lanjutan atau Cetak / PDF untuk arsip formal.',
      ],
      tip: 'Daftar Pengeluaran Terbesar sudah dilengkapi paginasi otomatis agar tetap ringkas.',
    },
    {
      id: 'settings',
      icon: 'fa-solid fa-sliders',
      title: 'Rekening, Kategori & Anggaran',
      summary: 'Kelola daftar rekening kas/bank, kategori pengeluaran, batas anggaran bulanan, dan aturan persetujuan grup.',
      targetTab: 'settings',
      steps: [
        'Tambahkan rekening baru lengkap dengan tipe (Kas Tunai / Bank / E-Wallet) dan saldo awal.',
        'Atur kategori dan nilai anggaran agar serapan biaya terpantau di Ringkasan & Laporan.',
        'Kelola anggota grup serta peran akses masing-masing.',
      ],
      tip: 'Pastikan setiap pengeluaran rutin memiliki kategori khusus agar laporan realisasi mudah dibaca.',
    },
    {
      id: 'admin',
      icon: 'fa-solid fa-shield-halved',
      title: 'Administrasi Sistem & Log Aktivitas',
      summary: 'Manajemen grup lintas tim, akun pengguna global, serta riwayat jejak audit seluruh perubahan.',
      targetTab: 'admin',
      steps: [
        'Gunakan menu Admin (khusus Super Admin) untuk menambah pengguna baru atau membuat grup kas baru.',
        'Klik tombol Log di bagian bawah sidebar kapan saja untuk melihat riwayat aktivitas terbaru dalam bahasa yang ringkas.',
      ],
      tip: 'Semua aksi kritis seperti persetujuan, penguncian periode, dan penghapusan tercatat otomatis di Log.',
    },
  ],
  useCases: [
    {
      id: 'uc-petty-cash',
      title: '1. Pengajuan & Pertanggungjawaban Kas Kecil Operasional',
      actor: 'Staf Lapangan (Editor) + Bendahara (Group Manager)',
      scenario: 'Staf membeli perlengkapan kantor dan membayar listrik, lalu menyerahkan bukti agar tercatat rapi.',
      steps: [
        'Staf membuka menu Dokumen dan mengunggah foto struk dengan nama jelas (mis. "Struk Kertas A4 - Toko Jaya").',
        'Staf membuka menu Transaksi, mencatat pengeluaran pada rekening Kas Tunai, lalu menautkan dokumen dari Arsip.',
        'Bendahara memeriksa antrean persetujuan, menyetujui transaksi, dan mengecek dampaknya di Ringkasan.',
      ],
      outcome: 'Setiap rupiah pengeluaran memiliki bukti foto terarsip dan jejak persetujuan yang jelas.',
      targetTab: 'documents',
    },
    {
      id: 'uc-topup-cash',
      title: '2. Pengisian Saldo Kas Tunai dari Rekening Bank',
      actor: 'Bendahara (Group Manager)',
      scenario: 'Menarik Rp 5.000.000 dari Bank BCA Operasional untuk mengisi Kas Tunai tanpa terhitung sebagai pengeluaran baru.',
      steps: [
        'Buka menu Transaksi dan klik Transfer Rekening.',
        'Pilih Rekening Sumber: Bank BCA Operasional, Tujuan: Kas Tunai, Nominal: 5000000.',
        'Simpan mutasi dan verifikasi saldo akhir kedua rekening di menu Laporan.',
      ],
      outcome: 'Total kas grup tetap seimbang, sedangkan saldo masing-masing rekening langsung akurat.',
      targetTab: 'ledger',
    },
    {
      id: 'uc-ocr-invoice',
      title: '3. Input Cepat Faktur Pembelian dengan Impor Cerdas',
      actor: 'Staf Administrasi (Editor)',
      scenario: 'Menerima faktur cetak dari vendor dan ingin mengisi form transaksi tanpa mengetik ulang semua angka.',
      steps: [
        'Pada menu Transaksi, buka modal Tambah Transaksi dan pilih tab/opsi Impor Cerdas.',
        'Unggah foto faktur berformat jelas dan tunggu hasil ekstraksi otomatis.',
        'Periksa kembali nama barang, jumlah, harga satuan, dan tanggal sebelum menyimpan.',
      ],
      outcome: 'Waktu pencatatan berkurang drastis sekaligus tetap melalui verifikasi manual sebelum disimpan.',
      targetTab: 'ledger',
    },
    {
      id: 'uc-month-end',
      title: '4. Tutup Buku Bulanan & Pelaporan Manajemen',
      actor: 'Bendahara / Super Admin',
      scenario: 'Akhir bulan tiba; seluruh transaksi harus dikunci agar tidak berubah dan dilaporkan ke pimpinan.',
      steps: [
        'Pastikan seluruh item "Perlu Diperiksa" di Ringkasan dan Buku Kas sudah diselesaikan.',
        'Buka menu Laporan, pilih bulan terkait, lalu klik Kunci Periode.',
        'Klik Unduh Excel (.xlsx) untuk arsip spreadsheet dan Cetak / PDF untuk lampiran rapat.',
      ],
      outcome: 'Data historis aman dari perubahan tidak sengaja dan laporan siap dibagikan dalam format standar.',
      targetTab: 'reports',
    },
    {
      id: 'uc-audit-docs',
      title: '5. Audit Kelengkapan Bukti Transaksi Sebelum Pemeriksaan',
      actor: 'Auditor / Viewer / Bendahara',
      scenario: 'Memastikan tidak ada transaksi pengeluaran bernilai besar yang belum memiliki lampiran struk.',
      steps: [
        'Buka menu Transaksi dan filter status Belum Lengkap atau cek kolom Bukti.',
        'Buka menu Dokumen dan filter Belum Terkait untuk melihat struk yang sudah diunggah tetapi belum dipasangkan.',
        'Pasangkan dokumen yang sesuai melalui modal Bukti di baris transaksi terkait.',
      ],
      outcome: 'Seluruh transaksi dan arsip dokumen tersinkronisasi 100% sebelum audit dilakukan.',
      targetTab: 'documents',
    },
  ],
  faqs: [
    {
      id: 'faq-1',
      question: 'Apa bedanya mengunggah file di menu Dokumen vs langsung di modal Bukti transaksi?',
      answer: 'Keduanya menyimpan file ke Arsip Dokumen yang sama. Mengunggah lewat menu Dokumen cocok saat Anda ingin menyimpan banyak struk dulu secara batch lalu menautkannya belakangan, sedangkan lewat modal Bukti langsung menautkan file ke transaksi tersebut.',
    },
    {
      id: 'faq-2',
      question: 'Mengapa transaksi ditandai "Indikasi Ganda"?',
      answer: 'Sistem mendeteksi transaksi lain pada tanggal dan nominal yang identik/mirip untuk mencegah pencatatan dobel. Jika memang dua transaksi berbeda yang sah, klik tombol konfirmasi Bukan Ganda pada baris transaksi.',
    },
    {
      id: 'faq-3',
      question: 'Apakah transaksi yang sudah dikunci (Kunci Periode) masih bisa diedit?',
      answer: 'Tidak. Selama periode berstatus Terkunci, seluruh penambahan, pengeditan, dan penghapusan pada bulan tersebut diblokir demi integritas pembukuan. Hanya Group Manager atau Super Admin yang dapat membuka kunci jika diperlukan koreksi.',
    },
    {
      id: 'faq-4',
      question: 'Mengapa Transfer Antar Rekening tidak menambah total Pengeluaran di Laporan?',
      answer: 'Karena dana hanya berpindah tempat di dalam grup yang sama (misalnya dari Bank ke Kas Tunai). Total kekayaan kas grup tidak berkurang, sehingga tidak dihitung sebagai biaya operasional.',
    },
    {
      id: 'faq-5',
      question: 'Bagaimana cara mengganti bahasa tampilan antara Indonesia dan Inggris?',
      answer: 'Klik tombol pilihan bahasa ID / EN di pojok kanan atas header. Seluruh label menu, tabel, laporan, dan halaman Bantuan akan langsung mengikuti bahasa yang dipilih.',
    },
    {
      id: 'faq-6',
      question: 'Format file apa saja yang didukung di Arsip Dokumen dan Ekspor?',
      answer: 'Unggahan Arsip Dokumen mendukung gambar (JPG, PNG, WEBP) dan PDF. Untuk ekspor, Buku Kas mendukung CSV, Arsip Dokumen mendukung Excel (.xlsx), dan Laporan mendukung Excel (.xlsx) serta Cetak/PDF.',
    },
  ],
};

const enBundle: HelpContentBundle = {
  workflowTitle: 'STANDARD WORKFLOW',
  workflowSteps: [
    {
      step: '01',
      title: 'Configure Accounts & Categories',
      summary: 'Set up cash/bank accounts, category budgets, and team member roles in Settings.',
      targetTab: 'settings',
    },
    {
      step: '02',
      title: 'Upload Receipts to Document Vault',
      summary: 'Store named receipt/invoice scans first so every expense has an organized audit trail.',
      targetTab: 'documents',
    },
    {
      step: '03',
      title: 'Record & Approve Transactions',
      summary: 'Log inflows, outflows, or transfers, link supporting documents, and complete approvals.',
      targetTab: 'ledger',
    },
    {
      step: '04',
      title: 'Review, Lock & Export Reports',
      summary: 'Monitor Overview metrics, lock closed accounting periods, and export Excel or PDF.',
      targetTab: 'reports',
    },
  ],
  roleHeaders: {
    role: 'Role',
    scope: 'Access Scope',
    recordTx: 'Record & Edit',
    approveLock: 'Approve & Lock',
    manageVault: 'Document Vault',
    manageSettings: 'Group Settings',
    manageUsers: 'System Admin',
  },
  roleMatrix: [
    {
      role: 'Viewer',
      scope: 'Read-only observer / auditor',
      recordTx: false,
      approveLock: false,
      manageVault: false,
      manageSettings: false,
      manageUsers: false,
    },
    {
      role: 'Editor (Staff)',
      scope: 'Day-to-day operational entry',
      recordTx: true,
      approveLock: false,
      manageVault: true,
      manageSettings: false,
      manageUsers: false,
    },
    {
      role: 'Group Manager (Treasurer)',
      scope: 'Full control within a cash group',
      recordTx: true,
      approveLock: true,
      manageVault: true,
      manageSettings: true,
      manageUsers: false,
    },
    {
      role: 'Super Admin',
      scope: 'All groups, global users & audit',
      recordTx: true,
      approveLock: true,
      manageVault: true,
      manageSettings: true,
      manageUsers: true,
    },
  ],
  features: [
    {
      id: 'dashboard',
      icon: 'fa-solid fa-chart-line',
      title: 'Financial Overview (Dashboard)',
      summary: 'Track net cash balance, inflow vs outflow trends, category breakdown, and items needing attention.',
      targetTab: 'dashboard',
      steps: [
        'Select your active cash group from the top header switcher.',
        'Review net cash balance, current month cash flow, and remaining budget cards.',
        'Use trend and category charts to spot spending spikes early.',
      ],
      tip: 'Click directly on attention items to jump straight to incomplete or pending entries.',
    },
    {
      id: 'ledger',
      icon: 'fa-solid fa-table-list',
      title: 'Cash Ledger & Transactions',
      summary: 'Record inflows and outflows, filter across columns, resolve duplicate flags, and export CSV.',
      targetTab: 'ledger',
      steps: [
        'Click Add Transaction to log cash inflow/outflow with account, category, quantity, and unit price.',
        'Use search, type, category, account, and status filters in the toolbar.',
        'If two similar entries show Duplicate Suspected, click Not Duplicate when both are legitimate.',
      ],
      tip: 'Use Smart Import (OCR) inside the transaction modal to pre-fill amounts and dates from invoice photos.',
    },
    {
      id: 'transfer',
      icon: 'fa-solid fa-right-left',
      title: 'Internal Account Transfers',
      summary: 'Move funds between internal accounts (e.g., Bank to Petty Cash) without inflating expenses.',
      targetTab: 'ledger',
      steps: [
        'Open Transactions and click Account Transfer.',
        'Select source account, destination account, amount, and memo.',
        'Save to record paired debit/credit ledger movements automatically.',
      ],
      tip: 'Transfers appear in their own column on Account Balances so operational P&L remains accurate.',
    },
    {
      id: 'documents',
      icon: 'fa-solid fa-folder-open',
      title: 'Document Vault & Multi-Attachments',
      summary: 'Centralized repository for named receipts/invoices, link-status filtering, and Excel export.',
      targetTab: 'documents',
      steps: [
        'Open Documents, click Upload Document, enter a clear label (e.g., Oct Power Bill), and attach image/PDF.',
        'Filter by All / Linked / Unlinked to find receipts not yet attached to a transaction.',
        'From any Ledger row, click the Receipt icon to upload a new file or pick an existing file from the Vault.',
      ],
      tip: 'A single transaction can hold multiple attachments (e.g., vendor invoice + bank transfer slip).',
    },
    {
      id: 'approvals',
      icon: 'fa-solid fa-circle-check',
      title: 'Approvals & Period Locking',
      summary: 'Internal control workflow for reviewing pending entries and locking reconciled monthly books.',
      targetTab: 'reports',
      steps: [
        'Treasurers/Admins review Pending Approval items and choose Approve or Reject.',
        'Once month-end reconciliation finishes, open Reports and select the closing month.',
        'Click Lock Period to prevent edits or deletions on finalized transactions.',
      ],
      tip: 'Only Group Managers or Super Admins can unlock a closed period for formal audit adjustments.',
    },
    {
      id: 'reports',
      icon: 'fa-solid fa-file-invoice-dollar',
      title: 'Monthly Reports & Excel/PDF Export',
      summary: 'Account balance breakdown, budget vs actuals by category, 6-month trend, and paginated top expenses.',
      targetTab: 'reports',
      steps: [
        'Pick the target month using the period selector in the top-left bar.',
        'Review Account Balances and Budget vs Actuals tables.',
        'Click Download Excel (.xlsx) for spreadsheet analysis or Print / PDF for formal filing.',
      ],
      tip: 'Top Expenses is automatically paginated so long monthly lists stay compact.',
    },
    {
      id: 'settings',
      icon: 'fa-solid fa-sliders',
      title: 'Accounts, Categories & Budgets',
      summary: 'Manage cash/bank accounts, expense categories, monthly budgets, and group approval rules.',
      targetTab: 'settings',
      steps: [
        'Add accounts with their type (Cash / Bank / E-Wallet) and opening balance.',
        'Assign budgets per category so utilization rates update across Overview and Reports.',
        'Manage group members and their assigned permission roles.',
      ],
      tip: 'Keep categories specific to recurring expense types for clearer variance reporting.',
    },
    {
      id: 'admin',
      icon: 'fa-solid fa-shield-halved',
      title: 'System Admin & Activity Log',
      summary: 'Cross-group administration, global user management, and human-readable audit trails.',
      targetTab: 'admin',
      steps: [
        'Super Admins use the Admin view to provision new users or create additional cash groups.',
        'Click Log in the bottom sidebar anytime to inspect recent changes in plain language.',
      ],
      tip: 'Critical actions such as approvals, period locks, and deletions are logged automatically.',
    },
  ],
  useCases: [
    {
      id: 'uc-petty-cash',
      title: '1. Petty Cash Expense Submission & Verification',
      actor: 'Field Staff (Editor) + Treasurer (Group Manager)',
      scenario: 'Staff buys office supplies and pays utilities, then submits receipts for clean bookkeeping.',
      steps: [
        'Staff opens Documents and uploads receipt photos with descriptive names (e.g., "A4 Paper - Jaya Store").',
        'Staff opens Transactions, logs the expense under Petty Cash, and links the receipt from the Document Vault.',
        'Treasurer reviews the approval queue, approves the entry, and checks Overview balances.',
      ],
      outcome: 'Every expense has an archived visual receipt and a verified approval trail.',
      targetTab: 'documents',
    },
    {
      id: 'uc-topup-cash',
      title: '2. Replenishing Petty Cash from Bank Account',
      actor: 'Treasurer (Group Manager)',
      scenario: 'Withdrawing Rp 5,000,000 from Operational Bank to Petty Cash without recording a false expense.',
      steps: [
        'Open Transactions and click Account Transfer.',
        'Select Source: Operational Bank, Destination: Petty Cash, Amount: 5000000.',
        'Save the transfer and verify both ending balances in Reports.',
      ],
      outcome: 'Total group liquidity stays unchanged while individual account balances update immediately.',
      targetTab: 'ledger',
    },
    {
      id: 'uc-ocr-invoice',
      title: '3. Fast Invoice Entry via Smart Import',
      actor: 'Operations Staff (Editor)',
      scenario: 'Recording a printed supplier invoice quickly without re-typing every line item manually.',
      steps: [
        'In Transactions, open Add Transaction and select the Smart Import option.',
        'Upload a clear photo of the structured invoice and wait for extraction.',
        'Verify item description, quantity, unit price, and date before saving.',
      ],
      outcome: 'Faster data entry while preserving human review before committing to the ledger.',
      targetTab: 'ledger',
    },
    {
      id: 'uc-month-end',
      title: '4. Month-End Closing & Management Reporting',
      actor: 'Treasurer / Super Admin',
      scenario: 'At month-end, finalized records must be locked against accidental edits and exported for leadership.',
      steps: [
        'Resolve all "Needs Attention" items shown in Overview and Ledger.',
        'Open Reports, select the closing month, and click Lock Period.',
        'Click Download Excel (.xlsx) for spreadsheets and Print / PDF for meeting packets.',
      ],
      outcome: 'Historical figures are protected and management reports are ready in standard formats.',
      targetTab: 'reports',
    },
    {
      id: 'uc-audit-docs',
      title: '5. Pre-Audit Receipt Completeness Check',
      actor: 'Auditor / Viewer / Treasurer',
      scenario: 'Confirming all material outflows have matching receipts before an external or internal audit.',
      steps: [
        'Open Transactions and filter by Incomplete or inspect the Receipt column.',
        'Open Documents and filter by Unlinked to find uploaded receipts awaiting pairing.',
        'Attach matching files via the Receipt modal on each transaction row.',
      ],
      outcome: 'Ledger entries and Document Vault files are 100% reconciled prior to audit.',
      targetTab: 'documents',
    },
  ],
  faqs: [
    {
      id: 'faq-1',
      question: 'What is the difference between uploading in Documents vs directly in a transaction Receipt modal?',
      answer: 'Both store files in the same Document Vault. Uploading in Documents is ideal for batch-archiving named receipts first and linking them later, while the Receipt modal links the file directly to that specific transaction.',
    },
    {
      id: 'faq-2',
      question: 'Why is a transaction flagged as "Duplicate Suspected"?',
      answer: 'The system detected another entry with the same date and identical/similar amount to prevent double-entry mistakes. If both transactions are genuinely separate, click Not Duplicate on the row.',
    },
    {
      id: 'faq-3',
      question: 'Can transactions in a locked period still be edited?',
      answer: 'No. While a period is Locked, creating, editing, or deleting transactions in that month is blocked to protect accounting integrity. Only a Group Manager or Super Admin can unlock it for formal corrections.',
    },
    {
      id: 'faq-4',
      question: 'Why do Internal Account Transfers not increase total Expenses in Reports?',
      answer: 'Because funds only move between accounts within the same group (e.g., Bank to Petty Cash). Total group cash does not decrease, so transfers are excluded from operational expenses.',
    },
    {
      id: 'faq-5',
      question: 'How do I switch the interface language between Indonesian and English?',
      answer: 'Click the ID / EN toggle in the top-right header. Navigation labels, tables, reports, and this Help page update immediately.',
    },
    {
      id: 'faq-6',
      question: 'Which file formats are supported for Document Vault uploads and exports?',
      answer: 'Document Vault uploads support images (JPG, PNG, WEBP) and PDFs. For exports, Ledger supports CSV, Document Vault supports Excel (.xlsx), and Reports support both Excel (.xlsx) and Print/PDF.',
    },
  ],
};

export const HELP_CONTENT: Record<HelpLang, HelpContentBundle> = {
  id: idBundle,
  en: enBundle,
};
