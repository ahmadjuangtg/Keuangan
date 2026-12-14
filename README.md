# ArusKu — Aplikasi Keuangan Pribadi & Pembukuan Bisnis

Aplikasi Web Responsif untuk pencatatan keuangan pribadi dan pembukuan bisnis (*Multi-Workspace*) untuk 1 akun pemilik, siap dihubungkan ke **Supabase Cloud** serta **Bot Telegram + Gemini AI**.

## Cara Menjalankan Aplikasi

```bash
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000) di browser.

> **Mode Lokal Otomatis:** Jika file `.env.local` belum diisi kredensial Supabase, aplikasi otomatis berjalan dalam **Mode Lokal** (menyimpan data di `.data/db.json`) lengkap dengan Buku Pribadi & Buku Bisnis awal sehingga bisa langsung Anda coba.

## Cara Menghubungkan ke Cloud Supabase

1. Buat project gratis di [supabase.com](https://supabase.com).
2. Buka menu **SQL Editor -> New Query**, salin seluruh isi file `supabase/schema.sql`, lalu klik **Run**.
3. Duplikat file `.env.example` menjadi `.env.local`, kemudian isi:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `OWNER_EMAIL` *(opsional — isi dengan email Anda agar hanya 1 akun Anda saja yang diizinkan mendaftar/masuk)*.
4. Jalankan ulang `npm run dev`, buka `http://localhost:3000/login`, lalu daftarkan email pemilik Anda.
