# Talent Pool — Setup & Panduan

| Alamat | Untuk siapa | File |
|---|---|---|
| `https://career.nst-vip.id` | Publik: lowongan + form lamaran | `nstrade-career.html` |
| `https://career.nst-vip.id/admin` | Tim: kelola lowongan & kandidat | `talent-admin.html` |

Alamat lama (`www.nst-vip.id/nstrade-career` dan `/talent-admin`) otomatis diarahkan ke alamat baru.
Data disimpan di database D1 yang sudah ada (`nst-campaign-analytics`).

## Setup (sekali saja)

Semua dilakukan di dashboard Cloudflare: **Workers & Pages → `nst-idn`**.

1. **Subdomain — lakukan SEBELUM deploy.** Settings → Domains & Routes → Add → Custom domain → `career.nst-vip.id`.
   Kalau deploy dilakukan lebih dulu, link karier lama mengarah ke alamat yang belum ada.
2. **Kunci admin.** Settings → Variables and Secrets → Add, tipe **Secret**, nama `TALENT_ADMIN_KEY`,
   isi dengan 20+ karakter acak dan simpan di password manager.
3. **Deploy** kode terbaru.

Tabel database dan 6 lowongan awal dibuat otomatis saat halaman karier pertama kali dibuka.

### Notifikasi Telegram (opsional)

Isi dua **Secret** ini. Tanpa keduanya, lamaran tetap masuk, hanya tidak ada pemberitahuan.

- `TALENT_TELEGRAM_BOT_TOKEN`: token dari @BotFather
- `TALENT_TELEGRAM_CHAT_ID`: ID grup tim (bot harus menjadi anggota grup)

Pesan hanya berisi posisi dan link admin, tanpa nama atau kontak pelamar.

## Cara pakai admin

- **Tayang / Ditutup**: sembunyikan lowongan tanpa menghapusnya.
- **Hapus lowongan**: lamaran yang sudah masuk tetap tersimpan.
- **Status**: Baru → Shortlist → Interview → Diterima / Ditolak.
- **Catatan internal**: ketikan yang belum disimpan ditandai "Belum disimpan" dan tidak hilang saat
  pindah kandidat, tetapi hilang jika tab ditutup.
- **Hapus kandidat**: menghapus data dan resume secara permanen (misalnya saat pelamar memintanya).

## Aturan otomatis

- File maksimal **5 MB** (PDF, DOC, DOCX, PNG, JPG, WEBP).
- Maksimal **8 lamaran per jam** dari satu jaringan internet.
- Kontak + posisi yang sama dalam 24 jam tidak disimpan dua kali.
- Kandidat selain "Diterima" **dihapus otomatis setelah 12 bulan** (setiap hari, 03.00 WIB).
  Kalau `RETENTION_DAYS` di `_talent.js` diubah, ubah juga teks di form lamaran.
- Lamaran dicatat di Meta sebagai `SubmitApplication`, bukan `Lead`.

## Troubleshooting

- **Admin berkata "TALENT_ADMIN_KEY belum di-set"**: ulangi langkah 2.
- **Lamaran tidak masuk / notifikasi tidak datang**: lihat Workers & Pages → `nst-idn` → Logs, cari `[talent]`.
