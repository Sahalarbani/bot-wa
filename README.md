# Bot WhatsApp Karang Taruna

Bot WhatsApp berbasis Baileys untuk kebutuhan administrasi, agenda, dan informasi grup karang taruna.

## Setup

1. Install dependency:

```bash
npm install
```

2. Buat file `.env`:

```bash
cp .env.example .env
```

3. Jalankan bot:

```bash
npm run dev
```

Buka dashboard login:

```txt
http://localhost:3000
```

Login bisa memakai QR atau pairing code nomor WhatsApp.

## Command

 - `/menu`
 - `/ping`
 - `/id`
 - `/agenda`
 - `/absensi`
 - `/pengumuman`
 - `/anggota`
 - `/kas`

 `/id` berguna untuk mengambil ID grup, lalu masukkan ke `ALLOWED_GROUP_IDS` jika bot ingin dibatasi hanya untuk grup tertentu.

 ## Agenda

`/agenda` dipakai di grup.

- `/agenda list`
- `/agenda tambah 2026-06-15 19:30 | Rapat koordinasi | Balai RW | Bahas kerja bakti`
- `/agenda hapus 1`

`/agenda tambah` dan `/agenda hapus` dibatasi untuk nomor yang ada di `OWNER_NUMBERS`.

 ## Absensi

 `/absensi` dipakai di grup, terkait dengan agenda yang sudah dibuat.

 - `/absensi list 1` — lihat absensi agenda #1
 - `/absensi hadir 1` — tandai hadir
 - `/absensi izin 1 Ada acara keluarga` — tandai izin + alasan
 - `/absensi tidak 1` — tandai tidak hadir

 Setiap anggota bisa mencatat absensinya sendiri. Status bisa diperbarui dengan mengirim ulang command.

 ## Pengumuman

 `/pengumuman` dipakai di grup.

 - `/pengumuman list`
 - `/pengumuman tambah Judul | Isi pengumuman`
 - `/pengumuman hapus 1`

 `/pengumuman tambah` dan `/pengumuman hapus` dibatasi untuk owner bot.

 ## Anggota

 `/anggota` dipakai di grup untuk menyimpan data anggota karang taruna.

 - `/anggota list`
 - `/anggota tambah Budi Santoso | 081234567890 | Ketua`
 - `/anggota hapus 1`

 `/anggota tambah` dan `/anggota hapus` dibatasi untuk owner bot.

 ## Kas

 `/kas` dipakai di grup untuk mencatat pemasukan dan pengeluaran kas.

 - `/kas saldo` — lihat saldo kas
 - `/kas list` — riwayat transaksi
 - `/kas masuk 50000 | Iuran bulanan Budi`
 - `/kas keluar 25000 | Beli air minum rapat`
 - `/kas hapus 1`

 `/kas masuk`, `/kas keluar`, dan `/kas hapus` dibatasi untuk owner bot.
