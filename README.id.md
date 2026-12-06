<p align="center">
  <img src="docs/media/kantor-mark.svg" width="88" height="88" alt="">
</p>

<h1 align="center">Kantor</h1>

<p align="center"><b>Tim Claude Code-mu, di kantor yang kamu desain sendiri.</b></p>

<p align="center">
  <a href="https://beemsky.github.io/kantor/">Demo</a> ·
  <a href="#pasang">Pasang</a> ·
  <a href="docs/THEMES.md">Bikin tema</a> ·
  <a href="README.md">English</a>
</p>

<p align="center">
  <img src="docs/media/kantor.gif" width="800" alt="Kantor: agen Claude Code berjalan ke ruang rapat di kantor 3D">
</p>

Setiap agen di sesi Claude Code-mu jadi karakter di kantor 3D yang dindingnya dipotong setengah. Orchestrator jalan ke meja anggota tim untuk membagi tugas, developer mengetik di mejanya, researcher membaca di perpustakaan, perintah terminal jalan di ruang server, dan agen yang sudah selesai ngopi di lounge.

Kamu nggak cuma menonton, kamu yang menjalankan kantornya. Kirim prompt ke sesi yang sedang jalan, rekrut subagen cukup dengan mendeskripsikannya, pasang satu tim sekaligus, dan ubah kantornya jadi tempat apa pun yang bisa kamu jelaskan: gudang kurir, markas militer, stasiun luar angkasa.

## Pasang

Kantor adalah plugin Claude Code, dan repo ini sekaligus marketplace-nya. Di sesi Claude Code:

```
/plugin marketplace add beemsky/kantor
/plugin install kantor@kantor
```

Mulai sesi baru, lalu buka **http://127.0.0.1:7777** (atau jalankan `/kantor:buka`, nanti Claude kasih link-nya). Plugin menyalakan bridge kecil di latar belakang pada sesi pertama, dan setiap sesi setelahnya muncul di kantor.

Butuh Claude Code dan Node 18.17 atau lebih baru di PATH. Mengirim prompt ke sesi yang sudah jalan memakai fitur mod Claude Code; di versi yang belum punya mod, prompt dari kantor akan membuka sesi baru.

## Kenapa Kantor

| | |
|---|---|
| **Kantor yang kamu desain** | Jelaskan tempatnya dalam satu kalimat ("gudang kurir", "toko roti", "anjungan kapal"). Claude merancang peta, ruangan, perabot, dan warnanya. Kantor memastikan setiap meja bisa dicapai, lalu kamu lihat dulu sebelum disimpan. Setiap tema punya musik latarnya sendiri. |
| **Rumah boneka 3D** | Dinding dipotong setengah, jadi semua ruangan kelihatan. Pindah ruangan, putar, zoom, atau ganti ke tampilan pixel 2D. Git worktree jadi kantor cabang di samping gedung utama, lengkap dengan agen yang kerja di sana. |
| **Jalankan tim dari kantor** | Kirim prompt dengan tingkat izin (boleh edit, rencanakan dulu, atau otomatis), baca semua balasan dan laporan subagen di panel percakapan, rekrut subagen berdasarkan skill yang sudah kamu punya, atau pasang team kit ke proyek. |
| **Setup-mu tetap utuh** | `.claude/agents` milik proyek langsung jadi karakternya. Setting, izin, dan hook proyek tidak diubah. Tim bawaan baru dipasang kalau kamu minta. |
| **Tetap di komputermu** | Bridge hanya mendengarkan di 127.0.0.1, aksi kontrol butuh token lokal, dan halamannya tidak memuat font atau skrip dari luar. |

## Perintah

| Perintah | |
|---|---|
| `/kantor:buka` | Nyalakan kantor kalau belum jalan dan dapatkan link-nya |
| `/kantor:rekrut <deskripsi>` | Rekrut subagen |
| `/kantor:tema <tempat>` | Rancang dan simpan tema |
| `/kantor:tim [bawaan \| folder]` | Pasang tim bawaan atau team kit ke proyek ini |

Di kantor ada juga tombol **Iseng**: rapat, baris, hormat, absen, joget, ngopi, bubar. Bisa juga diketik di kolom perintah: `!baris`, `!kumpul di lounge`, `!joget`, `!bubar`.

Upgrade dari Agent Office (0.2.x)? Folder `~/.agent-office` pindah sendiri ke `~/.kantor`, dan variabel lama `AGENT_OFFICE_*` tetap jalan.

Detail cara kerja, keamanan, variabel lingkungan, dan pengembangan ada di [README bahasa Inggris](README.md).

## Lisensi

MIT © beemsky. Kantor adalah proyek komunitas dan tidak berafiliasi dengan Anthropic.
