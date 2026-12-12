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
      title: 'Siapkan Grup Utama, Sub-Grup & Master Data',
      summary: 'Di Grup Utama: atur Rekening Kas & Sumber Dana terpusat. Di Sub-Grup: atur daftar Program beserta Pagu Anggaran dan Kategori Transaksi di Pengaturan.',
      targetTab: 'settings',
    },
    {
      step: '02',
      title: 'Catat Dana Masuk Satu Pintu di Grup Utama',
      summary: 'Seluruh penerimaan kas (Dana Masuk) dan Transfer antar rekening dicatat di Grup Utama agar saldo kas terpusat dan terjaga.',
      targetTab: 'ledger',
    },
    {
      step: '03',
      title: 'Catat Pengeluaran Operasional di Sub-Grup',
      summary: 'Sub-Grup hanya mencatat Transaksi Keluar (Pagu Program, Kas Umum, Pelunasan Piutang) yang otomatis mengurangi saldo kas Grup Utama.',
      targetTab: 'documents',
    },
    {
      step: '04',
      title: 'Pantau Konsolidasi, Kunci & Ekspor Laporan',
      summary: 'Pantau Ringkasan Konsolidasi seluruh Sub-Grup di Grup Utama, tutup buku periode bulanan, lalu ekspor Excel (.xlsx) atau Cetak PDF.',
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
      scope: 'Operasional Sub-Grup (tanpa lihat saldo utama)',
      recordTx: true,
      approveLock: false,
      manageVault: true,
      manageSettings: false,
      manageUsers: false,
    },
    {
      role: 'Group Manager (Bendahara)',
      scope: 'Pengelola Grup Utama (+warisan Sub-Grup) atau Sub-Grup',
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
      summary: 'Grup Utama menampilkan saldo rekening kas terpusat & ringkasan konsolidasi seluruh Sub-Grup; Sub-Grup fokus pada realisasi pagu program tanpa menampilkan saldo utama.',
      targetTab: 'dashboard',
      steps: [
        'Pilih Grup Utama atau Sub-Grup aktif di dropdown header atas dan filter rentang waktu (Semua, 7H, 30H, 90H, Bulan Ini).',
        'Di Grup Utama, pantau strip Rekening Kas terpusat dan tabel Performa Sub-Grup; di Sub-Grup, fokus pantau tabel Program & Pagu.',
        'Gunakan grafik Per Program, Per Kategori, dan Arus Kas Harian untuk memantau serapan anggaran.',
      ],
      tip: 'Pengguna yang hanya ditugaskan ke Sub-Grup tidak dapat melihat saldo kas Grup Utama demi privasi saldo.',
    },
    {
      id: 'ledger',
      icon: 'fa-solid fa-table-list',
      title: 'Buku Kas & Skema Transaksi',
      summary: 'Alur dua tingkat: Grup Utama khusus Dana Masuk satu pintu & Transfer antar rekening; Sub-Grup khusus Pengeluaran (Pagu Program, Kas Umum, Pelunasan Piutang).',
      targetTab: 'ledger',
      steps: [
        'Di Grup Utama, catat Transaksi Masuk (dana/bantuan dari luar grup dengan Sumber Dana & Rekening tujuan) dan Transfer antar rekening.',
        'Di Sub-Grup, catat Transaksi Keluar (Pagu Program, Kas Umum, atau Pelunasan Piutang); setiap pengeluaran Sub-Grup otomatis mengurangi saldo rekening Grup Utama.',
        'Gunakan filter Program, Sumber Dana, Kategori, Rekening, atau kelompokkan baris berdasarkan Program/Kategori/Bulan.',
      ],
      tip: 'Gunakan Impor Cerdas (OCR) untuk membaca nominal & tanggal dari foto struk, atau unggah Excel massal lewat template grup.',
    },
    {
      id: 'programs-pagu',
      icon: 'fa-solid fa-diagram-project',
      title: 'Program, Pagu Anggaran & Pelunasan Piutang',
      summary: 'Pagu anggaran dikelola pada level Program, sehingga pengeluaran dapat melebihi pagu (minus/piutang) dan dilunasi kembali dari kas grup.',
      targetTab: 'settings',
      steps: [
        'Buka Pengaturan Grup > tab Program untuk membuat program kerja beserta nominal Pagu Anggaran.',
        'Setiap Transaksi Keluar bertipe Pagu Program otomatis mengurangi Sisa Pagu program tersebut.',
        'Jika Sisa Pagu menjadi minus, buat Transaksi Keluar baru dengan alokasi Pelunasan Piutang dan pilih program terkait; saldo kas berkurang dan sisa pagu pulih.',
      ],
      tip: 'Kategori Transaksi kini murni berfungsi sebagai klasifikasi jenis biaya, tanpa pagu per kategori.',
    },
    {
      id: 'funding-currency',
      icon: 'fa-solid fa-coins',
      title: 'Sumber Dana, Bank & Multi-Mata Uang',
      summary: 'Rekening Kas dan Sumber Dana dikelola terpusat di Grup Utama dan otomatis dibagikan ke seluruh Sub-Grup di bawahnya, lengkap dengan kurs manual.',
      targetTab: 'settings',
      steps: [
        'Kelola Rekening Kas dan Sumber Dana di Pengaturan Grup Utama; seluruh Sub-Grup di bawahnya otomatis menggunakan daftar tersebut.',
        'Tambahkan rekening kas sebagai master data (nama rekening, bank tersimpan otomatis, nomor rekening, dan mata uang); pencatatan dana masuk dilakukan di menu Transaksi Grup Utama.',
        'Saat bertransaksi dengan mata uang asing, pilih mata uang dan masukkan kurs manual; sistem menyimpan nominal asal, kurs, dan catatan konversinya.',
      ],
      tip: 'Pengguna Sub-Grup tetap dapat memilih rekening dan sumber dana saat mencatat pengeluaran, namun nominal saldo utama tidak ditampilkan.',
    },
    {
      id: 'transfer',
      icon: 'fa-solid fa-right-left',
      title: 'Transfer Antar Rekening',
      summary: 'Pindahkan saldo antar rekening internal (misalnya Bank ke Kas Tunai) tanpa mengacaukan total pemasukan, pengeluaran, atau pagu program.',
      targetTab: 'ledger',
      steps: [
        'Buka menu Transaksi lalu klik Tambah Transaksi > Transfer.',
        'Pilih Rekening Asal, Rekening Tujuan, Nominal (mendukung mata uang asing & kurs manual), dan keterangan.',
        'Simpan untuk mencatat mutasi berpasangan secara otomatis.',
      ],
      tip: 'Mutasi transfer tampil terpisah di Laporan Saldo Rekening sehingga arus kas operasional tetap bersih.',
    },
    {
      id: 'documents',
      icon: 'fa-solid fa-folder-open',
      title: 'Arsip Dokumen & Multi-Lampiran',
      summary: 'Gudang terpusat untuk menyimpan foto struk/faktur berlabel nama, memfilter status kaitan, dan mengekspor daftar dokumen ke Excel.',
      targetTab: 'documents',
      steps: [
        'Buka menu Dokumen lalu klik Unggah Dokumen, beri nama label yang jelas, lalu unggah file gambar (JPG, PNG, WEBP) atau PDF.',
        'Gunakan filter Semua / Terkait / Belum Terkait untuk mengecek struk yang belum dipasangkan ke transaksi.',
        'Dari baris transaksi di Buku Kas, klik ikon Bukti untuk mengunggah lampiran baru atau memilih dari Arsip Dokumen.',
      ],
      tip: 'Satu transaksi dapat memiliki beberapa lampiran sekaligus (mis. faktur pembelian + bukti transfer).',
    },
    {
      id: 'reports',
      icon: 'fa-solid fa-file-invoice-dollar',
      title: 'Laporan Bulanan, Tutup Buku & Ekspor',
      summary: 'Rekap Saldo per Rekening, Realisasi vs Pagu Program, Ringkasan per Sumber Dana, tren 6 bulan, serta penguncian periode.',
      targetTab: 'reports',
      steps: [
        'Pilih bulan laporan di menu Laporan untuk memeriksa arus kas rekening, serapan pagu program, dan sumber dana.',
        'Bendahara/Admin dapat meninjau transaksi Menunggu Persetujuan dan mengunci periode di Pengaturan > Tutup Buku.',
        'Klik Unduh Excel (.xlsx) untuk workbook 4-sheet atau Cetak / PDF untuk arsip formal.',
      ],
      tip: 'Setelah periode ditutup buku, transaksi pada bulan tersebut tidak dapat diubah atau dihapus.',
    },
    {
      id: 'admin',
      icon: 'fa-solid fa-shield-halved',
      title: 'Administrasi Sistem & Log Aktivitas',
      summary: 'Manajemen grup keuangan, akun pengguna global (Super Admin), serta riwayat jejak audit dalam bahasa yang mudah dipahami.',
      targetTab: 'admin',
      steps: [
        'Gunakan menu Admin (khusus Super Admin) untuk menambah pengguna baru (kata sandi min. 8 karakter dengan huruf besar, huruf kecil, dan angka) atau membuat grup baru.',
        'Buka tab Pengaturan Web di menu Admin untuk mengatur nama organisasi/yayasan opsional serta tampilan latar halaman masuk.',
        'Klik Log di bagian bawah sidebar kapan saja untuk melihat riwayat aktivitas grup beserta rincian perubahan.',
      ],
      tip: 'Super Admin tidak dapat menonaktifkan atau menghapus akunnya sendiri demi mencegah kesalahan operasional.',
    },
  ],
  useCases: [
    {
      id: 'uc-petty-cash',
      title: '1. Pengajuan & Pertanggungjawaban Kas Kecil Operasional',
      actor: 'Staf Lapangan (Editor) + Bendahara (Group Manager)',
      scenario: 'Staf membeli perlengkapan untuk program tertentu dan menyerahkan bukti agar tercatat rapi.',
      steps: [
        'Staf membuka menu Dokumen dan mengunggah foto struk dengan nama jelas (mis. "Struk Kertas A4 - Toko Jaya").',
        'Staf membuka menu Transaksi, klik Tambah Transaksi > Keluar > alokasi Pagu Program, pilih Program, Kategori, Sumber Dana, dan Rekening Kas Tunai, lalu tautkan bukti dari Arsip.',
        'Bendahara memeriksa antrean persetujuan, menyetujui transaksi, dan memantau sisa pagu di Ringkasan.',
      ],
      outcome: 'Pengeluaran mengurangi saldo kas sekaligus mengurangi sisa pagu program dengan bukti foto terarsip.',
      targetTab: 'documents',
    },
    {
      id: 'uc-pagu-settlement',
      title: '2. Pelunasan Piutang Pagu Minus dari Kas Grup',
      actor: 'Bendahara (Group Manager)',
      scenario: 'Program memiliki pagu Rp 75.000.000, tetapi total belanja mencapai Rp 82.000.000 sehingga sisa pagu minus Rp 7.000.000 (piutang pagu).',
      steps: [
        'Buka menu Transaksi dan klik Tambah Transaksi > Keluar.',
        'Pada Alokasi Pengeluaran, pilih Pelunasan Piutang, lalu pilih program yang minus dan klik tombol "Isi sesuai defisit (Rp 7.000.000)".',
        'Pilih Rekening Kas yang digunakan untuk melunasi, lalu simpan transaksi.',
      ],
      outcome: 'Saldo rekening kas grup berkurang Rp 7.000.000 dan Sisa Pagu program kembali menjadi Rp 0 tanpa mencampur transaksi masuk eksternal.',
      targetTab: 'ledger',
    },
    {
      id: 'uc-external-income',
      title: '3. Penerimaan Dana Donatur Mata Uang Asing & Bantuan Barang',
      actor: 'Bendahara / Staf (Editor)',
      scenario: 'Grup ber-mata uang IDR menerima donasi USD 1.000 dari yayasan mitra atau bantuan barang dari donatur luar.',
      steps: [
        'Buka menu Transaksi lalu klik Tambah Transaksi > Masuk.',
        'Pilih Sumber Dana (mis. Yayasan Mitra), Rekening tujuan, lalu pilih mode Nominal Uang (untuk dana tunai) atau Rincian Item (untuk bantuan barang).',
        'Untuk USD 1.000, pilih mata uang USD dan isi kurs manual (mis. 16.000) agar tersimpan setara Rp 16.000.000 beserta catatan konversinya.',
      ],
      outcome: 'Saldo kas bertambah murni dari dana eksternal lengkap dengan sumber dana dan catatan kurs, tanpa mengubah pagu program.',
      targetTab: 'ledger',
    },
    {
      id: 'uc-topup-cash',
      title: '4. Pengisian Saldo Kas Tunai dari Rekening Bank',
      actor: 'Bendahara (Group Manager)',
      scenario: 'Menarik Rp 5.000.000 dari Bank Operasional ke Kas Tunai tanpa terhitung sebagai pengeluaran baru.',
      steps: [
        'Buka menu Transaksi lalu klik Tambah Transaksi > Transfer.',
        'Pilih Dari Rekening: Bank Operasional, Ke Rekening: Kas Tunai, Nominal: 5000000.',
        'Simpan mutasi dan verifikasi saldo akhir kedua rekening di Ringkasan atau Laporan.',
      ],
      outcome: 'Total kas grup tetap seimbang, sedangkan saldo masing-masing rekening langsung akurat.',
      targetTab: 'ledger',
    },
    {
      id: 'uc-month-end',
      title: '5. Tutup Buku Bulanan & Pelaporan Manajemen',
      actor: 'Bendahara / Super Admin',
      scenario: 'Akhir bulan tiba; seluruh transaksi harus dikunci agar tidak berubah dan dilaporkan ke pimpinan.',
      steps: [
        'Pastikan seluruh item "Perlu Diperiksa" dan "Menunggu Persetujuan" di Buku Kas sudah diselesaikan.',
        'Buka Pengaturan Grup > Tutup Buku, pilih bulan terkait, lalu klik Tutup Buku.',
        'Buka menu Laporan, klik Unduh Excel (.xlsx) untuk arsip spreadsheet atau Cetak / PDF untuk lampiran rapat.',
      ],
      outcome: 'Data historis aman dari perubahan dan laporan lengkap (Saldo Rekening, Realisasi Pagu Program, Sumber Dana) siap dibagikan.',
      targetTab: 'reports',
    },
  ],
  faqs: [
    {
      id: 'faq-1',
      question: 'Mengapa Pelunasan Piutang Pagu dicatat sebagai Transaksi Keluar, bukan Transaksi Masuk?',
      answer: 'Karena dana pelunasan diambil dari rekening kas grup keuangan sendiri (bukan uang baru dari luar). Dengan mencatatnya sebagai Transaksi Keluar bertipe Pelunasan Piutang, saldo rekening kas berkurang secara akurat sekaligus menutup minus pagu program tersebut.',
    },
    {
      id: 'faq-2',
      question: 'Apa fungsi Transaksi Masuk sekarang?',
      answer: 'Transaksi Masuk murni mencatat aliran dana atau bantuan barang dari luar grup ke dalam kas grup (misalnya donasi, hibah, atau tambahan modal dari Sumber Dana), sehingga tidak memengaruhi hitungan pagu program.',
    },
    {
      id: 'faq-3',
      question: 'Apa perbedaan Program, Kategori Transaksi, dan Sumber Dana?',
      answer: 'Program adalah kegiatan/proyek yang memiliki Pagu Anggaran. Kategori Transaksi adalah label jenis biaya/pemasukan (mis. Konsumsi, Transportasi, Listrik) tanpa pagu. Sumber Dana adalah asal dana tersebut (mis. Donatur, Yayasan Mitra, Kas Internal).',
    },
    {
      id: 'faq-4',
      question: 'Bagaimana cara mencatat transaksi mata uang asing di grup Rupiah?',
      answer: 'Pilih mata uang asing pada form transaksi atau saldo awal rekening, lalu isi Kurs Konversi Manual (mis. 1 USD = 16.000 IDR). Sistem otomatis menghitung nilai setara Rupiah dan menyimpan catatan konversinya.',
    },
    {
      id: 'faq-5',
      question: 'Mengapa transaksi ditandai "Indikasi Ganda"?',
      answer: 'Sistem mendeteksi transaksi lain pada tanggal dan nominal yang identik/mirip untuk mencegah pencatatan dobel. Jika memang dua transaksi berbeda yang sah, klik tombol Bukan Ganda pada baris transaksi.',
    },
    {
      id: 'faq-6',
      question: 'Bagaimana cara mengganti bahasa tampilan antara Indonesia dan Inggris?',
      answer: 'Klik tombol pilihan bahasa ID / EN di pojok kanan atas header. Seluruh label menu, tabel, laporan, dan halaman Bantuan akan langsung mengikuti bahasa yang dipilih.',
    },
    {
      id: 'faq-7',
      question: 'Apa perbedaan Grup Utama dan Sub-Grup?',
      answer: 'Grup Utama bertindak sebagai kas bendahara pusat yang menerima seluruh Dana Masuk (satu pintu), melakukan Transfer antar rekening, dan menampilkan Ringkasan Konsolidasi. Sub-Grup adalah unit operasional yang hanya mencatat Pengeluaran dan otomatis memotong saldo Grup Utama.',
    },
    {
      id: 'faq-8',
      question: 'Apakah pengguna Sub-Grup bisa melihat saldo kas Grup Utama?',
      answer: 'Tidak. Pengguna yang hanya ditugaskan ke Sub-Grup tidak memiliki akses ke Grup Utama dan tidak melihat nominal saldo rekening kas utama—mereka hanya fokus pada transaksi pengeluaran dan sisa Pagu Program di Sub-Grupnya.',
    },
  ],
};

const enBundle: HelpContentBundle = {
  workflowTitle: 'STANDARD WORKFLOW',
  workflowSteps: [
    {
      step: '01',
      title: 'Set Up Main Group, Sub-Groups & Master Data',
      summary: 'On the Main Group: configure shared Cash Accounts and Funding Sources. On Sub-Groups: configure Programs with Budget Caps and Categories in Settings.',
      targetTab: 'settings',
    },
    {
      step: '02',
      title: 'Record Single-Door Income on Main Group',
      summary: 'All Cash Inflows (Income) and internal Account Transfers are recorded in the Main Group to keep treasury balances centralized.',
      targetTab: 'ledger',
    },
    {
      step: '03',
      title: 'Record Operational Expenses in Sub-Groups',
      summary: 'Sub-Groups record Expenses only (Program Budget, General Cash, Deficit Settlement) which automatically deduct the Main Group cash balance.',
      targetTab: 'documents',
    },
    {
      step: '04',
      title: 'Review Consolidation, Lock & Export Reports',
      summary: 'Monitor consolidated Sub-Group spending on the Main Group, close monthly periods, and export Excel or PDF.',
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
      scope: 'Sub-Group operations (main balance hidden)',
      recordTx: true,
      approveLock: false,
      manageVault: true,
      manageSettings: false,
      manageUsers: false,
    },
    {
      role: 'Group Manager (Treasurer)',
      scope: 'Main Group (+inherited Sub-Groups) or single Sub-Group',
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
      summary: 'Main Group displays centralized cash account balances and consolidated Sub-Group performance; Sub-Groups focus on Program budget caps with Main balances hidden.',
      targetTab: 'dashboard',
      steps: [
        'Select your Main Group or Sub-Group from the top header switcher and choose a period filter.',
        'On the Main Group, review centralized Cash Accounts and the Sub-Group Performance breakdown; on a Sub-Group, review Programs & Budgets.',
        'Use By Program, By Category, and Daily Cash Flow charts to spot variance early.',
      ],
      tip: 'Users assigned only to a Sub-Group cannot see Main Group cash balances for balance privacy.',
    },
    {
      id: 'ledger',
      icon: 'fa-solid fa-table-list',
      title: 'Cash Ledger & Transaction Flows',
      summary: 'Two-tier flow: Main Group handles single-door Income & internal Transfers; Sub-Groups handle Expenses (Program Budget, General Cash, Deficit Settlement).',
      targetTab: 'ledger',
      steps: [
        'On the Main Group, record Income (external inflows with Funding Source & target Account) and internal Account Transfers.',
        'On a Sub-Group, record Expenses (Program Budget, General Cash, or Deficit Settlement); every Sub-Group expense automatically deducts the Main Group balance.',
        'Filter or group rows by Program, Funding Source, Category, Account, or Month.',
      ],
      tip: 'Use Smart Import (OCR) to extract amounts and dates from invoice photos, or import Excel files via the group template.',
    },
    {
      id: 'programs-pagu',
      icon: 'fa-solid fa-diagram-project',
      title: 'Programs, Budget Caps & Deficit Settlement',
      summary: 'Budget caps live on Programs, allowing overspent programs (negative caps) to be settled cleanly from group cash.',
      targetTab: 'settings',
      steps: [
        'Open Group Settings > Programs to create programs and assign their Budget Caps.',
        'Regular Program Budget expenses reduce the program remaining cap.',
        'When a program goes negative, record an Expense with Deficit Settlement targeting that program; cash decreases and the deficit clears.',
      ],
      tip: 'Transaction Categories strictly classify expense/income types without category-level caps.',
    },
    {
      id: 'funding-currency',
      icon: 'fa-solid fa-coins',
      title: 'Funding Sources, Banks & Multi-Currency',
      summary: 'Track funding origins (Donors, Foundations, Grants, Internal), reuse saved Bank names, and record foreign-currency conversions.',
      targetTab: 'settings',
      steps: [
        'Manage Funding Sources in Group Settings > Funding Sources and select them on inflows/outflows.',
        'Create cash accounts as master data (account name, reusable Bank name, account number, and currency); record all cash inflows exclusively in Transactions.',
        'For foreign-currency transactions, enter the manual exchange rate; original amounts and conversion notes are saved.',
      ],
      tip: 'Conversion notes automatically appear in ledger rows, monthly reports, and Excel exports.',
    },
    {
      id: 'transfer',
      icon: 'fa-solid fa-right-left',
      title: 'Internal Account Transfers',
      summary: 'Move funds between internal accounts (e.g., Bank to Petty Cash) without affecting expenses, income, or program caps.',
      targetTab: 'ledger',
      steps: [
        'Open Transactions and click Add Transaction > Transfer.',
        'Select Source Account, Destination Account, Amount (supports foreign currency), and memo.',
        'Save to record paired debit/credit ledger movements automatically.',
      ],
      tip: 'Transfers appear in their own column on Account Balances so operational reporting stays accurate.',
    },
    {
      id: 'documents',
      icon: 'fa-solid fa-folder-open',
      title: 'Document Vault & Multi-Attachments',
      summary: 'Centralized repository for named receipts/invoices, link-status filtering, and Excel export.',
      targetTab: 'documents',
      steps: [
        'Open Documents, click Upload Document, enter a clear label, and attach an image (JPG, PNG, WEBP) or PDF.',
        'Filter by All / Linked / Unlinked to find receipts not yet attached to a transaction.',
        'From any Ledger row, click the Receipt icon to upload a new file or pick an existing file from the Vault.',
      ],
      tip: 'A single transaction can hold multiple attachments (e.g., vendor invoice + bank transfer slip).',
    },
    {
      id: 'reports',
      icon: 'fa-solid fa-file-invoice-dollar',
      title: 'Monthly Reports, Period Lock & Export',
      summary: 'Account cashflow, Program Budget vs Actuals, Funding Source summary, 6-month trend, and period locking.',
      targetTab: 'reports',
      steps: [
        'Pick the target month in Reports to inspect account cashflow, program caps, and funding summaries.',
        'Managers/Admins can approve pending entries and lock closed months in Settings > Close Period.',
        'Click Download Excel (.xlsx) for a multi-sheet workbook or Print / PDF for formal filing.',
      ],
      tip: 'Once a period is locked, entries in that month cannot be added, edited, or deleted.',
    },
    {
      id: 'admin',
      icon: 'fa-solid fa-shield-halved',
      title: 'System Admin & Activity Log',
      summary: 'Cross-group administration, global user provisioning (Super Admin), and human-readable audit trails.',
      targetTab: 'admin',
      steps: [
        'Super Admins use Admin to create users (min. 8 chars with uppercase, lowercase, and a number) or create financial groups.',
        'Open the Web Settings tab in Admin to configure the optional organization/foundation name and login screen backdrop.',
        'Click Log in the bottom sidebar anytime to inspect recent changes in plain language.',
      ],
      tip: 'Super Admins cannot deactivate or delete their own account to prevent operational lockouts.',
    },
  ],
  useCases: [
    {
      id: 'uc-petty-cash',
      title: '1. Petty Cash Expense Submission & Verification',
      actor: 'Field Staff (Editor) + Treasurer (Group Manager)',
      scenario: 'Staff buys supplies for a specific program and submits receipts for clean bookkeeping.',
      steps: [
        'Staff opens Documents and uploads receipt photos with descriptive names (e.g., "A4 Paper - Jaya Store").',
        'Staff opens Transactions, clicks Add Transaction > Expense > Program Budget, selects Program, Category, Funding Source, and Petty Cash account, and links the receipt.',
        'Treasurer reviews the approval queue, approves the entry, and checks remaining program budget in Overview.',
      ],
      outcome: 'Both the cash account and program budget cap decrease with an archived visual receipt.',
      targetTab: 'documents',
    },
    {
      id: 'uc-pagu-settlement',
      title: '2. Settling a Negative Program Cap from Group Cash',
      actor: 'Treasurer (Group Manager)',
      scenario: 'A program has a Rp 75,000,000 budget cap, but expenses reached Rp 82,000,000 leaving a Rp 7,000,000 deficit.',
      steps: [
        'Open Transactions and click Add Transaction > Expense.',
        'Under Expense Allocation, select Deficit Settlement, pick the over-budget program, and click "Fill deficit (Rp 7,000,000)".',
        'Select the Cash Account funding the settlement and save.',
      ],
      outcome: 'The cash account decreases by Rp 7,000,000 and the program remaining cap resets cleanly to Rp 0.',
      targetTab: 'ledger',
    },
    {
      id: 'uc-external-income',
      title: '3. Recording Foreign-Currency Donations & Donated Goods',
      actor: 'Treasurer / Staff (Editor)',
      scenario: 'An IDR group receives a USD 1,000 external grant or donated goods from an outside donor.',
      steps: [
        'Open Transactions and click Add Transaction > Income.',
        'Select Funding Source, destination Account, and choose Cash Amount (for money) or Itemized (for donated goods).',
        'For USD 1,000, select USD and enter the manual rate (e.g., 16000) to store Rp 16,000,000 with its conversion note.',
      ],
      outcome: 'Group cash increases cleanly as external income with full donor and exchange-rate traceability, without altering program caps.',
      targetTab: 'ledger',
    },
    {
      id: 'uc-topup-cash',
      title: '4. Replenishing Petty Cash from Bank Account',
      actor: 'Treasurer (Group Manager)',
      scenario: 'Withdrawing Rp 5,000,000 from Operational Bank to Petty Cash without recording a false expense.',
      steps: [
        'Open Transactions and click Add Transaction > Transfer.',
        'Select From Account: Operational Bank, To Account: Petty Cash, Amount: 5000000.',
        'Save the transfer and verify both ending balances in Overview or Reports.',
      ],
      outcome: 'Total group liquidity stays unchanged while individual account balances update immediately.',
      targetTab: 'ledger',
    },
    {
      id: 'uc-month-end',
      title: '5. Month-End Closing & Management Reporting',
      actor: 'Treasurer / Super Admin',
      scenario: 'At month-end, finalized records must be locked against accidental edits and exported for leadership.',
      steps: [
        'Resolve all "Needs Attention" and "Pending Approval" items in Ledger.',
        'Open Group Settings > Close Period, pick the closing month, and click Close Period.',
        'Open Reports and click Download Excel (.xlsx) or Print / PDF for meeting packets.',
      ],
      outcome: 'Historical figures are protected and management reports are ready in standard formats.',
      targetTab: 'reports',
    },
  ],
  faqs: [
    {
      id: 'faq-1',
      question: 'Why is Program Deficit Settlement recorded as an Expense instead of Income?',
      answer: 'Because the settlement is paid from the group’s own cash account rather than external money. Recording it as a Deficit Settlement Expense deducts the cash account accurately while clearing the program deficit.',
    },
    {
      id: 'faq-2',
      question: 'What is Income used for now?',
      answer: 'Income strictly records external inflows entering the group from outside (such as donations, grants, or donated goods from a Funding Source), and never alters Program budget caps.',
    },
    {
      id: 'faq-3',
      question: 'What is the difference between Programs, Categories, and Funding Sources?',
      answer: 'Programs hold Budget Caps. Categories strictly classify transaction types (e.g., Supplies, Travel, Utilities) without caps. Funding Sources identify where funds originate (e.g., Donor, Partner Foundation, Internal Cash).',
    },
    {
      id: 'faq-4',
      question: 'How do I record foreign-currency transactions in an IDR group?',
      answer: 'Select the foreign currency in the transaction or account opening form and enter the Manual Exchange Rate (e.g., 1 USD = 16,000 IDR). The system computes the base-currency equivalent and stores a conversion note.',
    },
    {
      id: 'faq-5',
      question: 'Why is a transaction flagged as "Duplicate Suspected"?',
      answer: 'The system detected another entry with the same date and identical/similar amount to prevent double-entry mistakes. If both transactions are genuinely separate, click Not Duplicate on the row.',
    },
    {
      id: 'faq-6',
      question: 'How do I switch the interface language between Indonesian and English?',
      answer: 'Click the ID / EN toggle in the top-right header. Navigation labels, tables, reports, and this Help page update immediately.',
    },
    {
      id: 'faq-7',
      question: 'What is the difference between a Main Group and a Sub-Group?',
      answer: 'The Main Group acts as the central treasury that receives all single-door Income, performs internal Account Transfers, and shows consolidated summaries. Sub-Groups are operational units that record Expenses only and automatically deduct the Main Group cash balance.',
    },
    {
      id: 'faq-8',
      question: 'Can Sub-Group-only users see the Main Group cash balance?',
      answer: 'No. Users assigned only to a Sub-Group have no access to the Main Group and cannot view Main Group cash balances—they focus strictly on their Sub-Group expenses and Program budget caps.',
    },
  ],
};

export const HELP_CONTENT: Record<HelpLang, HelpContentBundle> = {
  id: idBundle,
  en: enBundle,
};
