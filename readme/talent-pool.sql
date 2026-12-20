-- ============================================================================
-- NS TRADE — Talent Pool schema
-- Dipakai oleh: career.nst-vip.id (halaman publik) + career.nst-vip.id/admin
--
-- TIDAK PERLU dijalankan manual: functions/api/_talent.js membaca file ini dan
-- membuat tabelnya otomatis saat pertama kali dipakai. Aturan file ini:
--   * setiap perintah diakhiri titik koma di ujung baris
--   * talent_apply_log harus tetap menjadi tabel terakhir (penanda "sudah siap")
-- ============================================================================

CREATE TABLE IF NOT EXISTS jobs (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  type        TEXT,                       -- badge: Freelance / Technology / dst.
  location    TEXT,                       -- contoh: Remote
  summary     TEXT,                       -- 1-3 kalimat yang tampil di kartu
  tags        TEXT,                       -- JSON array, contoh: ["REMOTE","FLEKSIBEL"]
  is_open     INTEGER NOT NULL DEFAULT 1, -- 1 = tampil di website
  sort        INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS candidates (
  id            TEXT PRIMARY KEY,
  job_id        TEXT,                     -- NULL = talent pool (future roles)
  role_label    TEXT,                     -- judul posisi saat melamar (disimpan permanen)
  name          TEXT NOT NULL,
  contact       TEXT NOT NULL,            -- email atau WhatsApp
  pitch         TEXT,                     -- cerita singkat / kenapa cocok
  checklist     TEXT,                     -- JSON: {"risk":true,"edu":true,"process":true}
  portfolio_url TEXT,
  resume_name   TEXT,
  resume_type   TEXT,
  resume_size   INTEGER,
  status        TEXT NOT NULL DEFAULT 'new', -- new|shortlist|interview|hired|rejected
  tags          TEXT,                     -- JSON array
  note          TEXT,                     -- catatan internal admin
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

-- File lamaran, dipecah karena satu baris D1 maksimal 2 MB.
CREATE TABLE IF NOT EXISTS candidate_file_chunks (
  candidate_id TEXT    NOT NULL,
  seq          INTEGER NOT NULL,
  data         TEXT    NOT NULL,          -- base64
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (candidate_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_candidates_created ON candidates (created_at);
CREATE INDEX IF NOT EXISTS idx_candidates_status  ON candidates (status);
CREATE INDEX IF NOT EXISTS idx_candidates_job     ON candidates (job_id);
CREATE INDEX IF NOT EXISTS idx_jobs_open          ON jobs (is_open, sort);

-- ---------------------------------------------------------------------------
-- Seed: lowongan yang saat ini sudah tampil di halaman career.
-- ID tetap supaya aman dijalankan ulang dan link lamaran tidak berubah.
-- ---------------------------------------------------------------------------
INSERT OR IGNORE INTO jobs (id, title, type, location, summary, tags, is_open, sort, created_at, updated_at) VALUES
('video-clipper', 'Video Clipper', 'Freelance', 'Remote',
 'Ubah konten live trade dan edukasi NS TRADE menjadi video pendek yang menarik untuk media sosial. Kerja fleksibel, dari mana saja, kapan saja - output Anda langsung dilihat ratusan ribu audiens.',
 '["REMOTE 100%","FLEKSIBEL","TANPA JAM KERJA","INCOME PER VIDEO","WORKING ENGLISH"]',
 1, 1, 1735689600000, 1735689600000),

('funded-trader', 'Funded Trader', 'Berbasis Performa', 'Remote',
 'Trader profesional dengan portofolio trading under NS TRADE minimal 3 bulan, lolos presentasi strategi, dan manajemen risiko yang jelas - berkesempatan mendapatkan modal dari NS TRADE.',
 '["PORTOFOLIO MIN. 3 BULAN","PRESENTASI STRATEGI","RISK MANAGEMENT JELAS","WORKING ENGLISH"]',
 1, 2, 1735689600000, 1735689600000),

('trading-analyst', 'Trading Analyst', 'Trading Team', 'Remote',
 'Bergabung dengan tim trading NS TRADE: menyusun analisa naratif Daily/H4/H1 untuk komunitas, mendampingi sesi live trade, dan menjaga budaya jurnal & dokumentasi. Cocok untuk trader aktif yang kuat di struktur market dan manajemen risiko - dan ingin naik level bersama Core Team.',
 '["AKTIF TRADING MIN. 1 TAHUN","PAHAM STRUKTUR MARKET","RISK MANAGEMENT","STANDBY JAM SESI LIVE","WORKING ENGLISH"]',
 1, 3, 1735689600000, 1735689600000),

('programmer-ai', 'Programmer - AI Integration', 'Technology', 'Remote',
 'Bangun dan rawat otak digital ekosistem NS TRADE: pipeline otomasi n8n, integrasi LLM API untuk market intelligence & chatbot multi-platform, webhook, dan tools internal. Kode Anda dipakai puluhan ribu member setiap hari.',
 '["JAVASCRIPT / PYTHON","REST API & WEBHOOK","n8n / AUTOMATION","LLM API INTEGRATION","REMOTE","WORKING ENGLISH"]',
 1, 4, 1735689600000, 1735689600000),

('cx-specialist', 'Customer Experience Specialist', 'Customer Experience', 'Remote',
 'Jadi garda terdepan pengalaman 50.000+ member: merespons pertanyaan komunitas, mengawal onboarding member VIP, dan mengubah feedback member menjadi perbaikan produk. Empati Anda adalah wajah NS TRADE.',
 '["KOMUNIKASI EMPATIK","RESPONS CEPAT & RAPI","FAMILIAR CRM / MANYCHAT (PLUS)","PAHAM DUNIA TRADING (PLUS)","WORKING ENGLISH"]',
 1, 5, 1735689600000, 1735689600000),

('talent-acquisition', 'Talent Acquisition - People & Culture', 'People & Culture', 'Remote',
 'Bukan HR yang menunggu CV masuk. Anda memburu talenta terbaik secara aktif - sourcing, screening, dan menjaga pipeline interview tetap berjalan - sekaligus membangun employer brand NS TRADE sebagai tempat bertumbuh para talenta.',
 '["ACTIVE SOURCING","SCREENING & INTERVIEW","EMPLOYER BRANDING","PIPELINE MANAGEMENT","WORKING ENGLISH"]',
 1, 6, 1735689600000, 1735689600000);

-- Pembatas spam. Hanya menyimpan sidik IP (bukan IP asli), dihapus setelah 1 hari.
CREATE TABLE IF NOT EXISTS talent_apply_log (
  ip_hash TEXT    NOT NULL,
  ts      INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_apply_log ON talent_apply_log (ip_hash, ts);
