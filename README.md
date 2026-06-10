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

`/id` berguna untuk mengambil ID grup, lalu masukkan ke `ALLOWED_GROUP_IDS` jika bot ingin dibatasi hanya untuk grup tertentu.

## Agenda

`/agenda` dipakai di grup.

- `/agenda list`
- `/agenda tambah 2026-06-15 19:30 | Rapat koordinasi | Balai RW | Bahas kerja bakti`
- `/agenda hapus 1`

`/agenda tambah` dan `/agenda hapus` dibatasi untuk nomor yang ada di `OWNER_NUMBERS`.
