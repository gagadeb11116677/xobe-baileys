# Changelog

## [1.1.8] — 2026-12-11

### Kritis — server_sync dan unduhan media
- Jalur unduhan media terenkripsi dipindahkan ke `node:stream/promises` `pipeline()`;
  kegagalan source, transform, destination, koneksi HTTP terputus, dan timeout
  diteruskan sebagai error stream.
- Ditambahkan `mediaDownloadTimeoutMs` dengan default `30_000` dan propagasi opsi
  melalui App State snapshot/patch serta History Sync.
- `server_sync` dan notifikasi diproses melalui helper mutex yang ACK sukses hanya
  setelah pemrosesan resolve. Kegagalan dibiarkan tidak ter-ACK agar protokol dapat
  melakukan retry, sementara mutex selalu dilepas.

### Kritis — offline drain dan status sync
- Ditambahkan `isOfflineFlag()` dengan semantik ketat; `offline="0"` dan
  `offline="false"` tidak masuk klasifikasi offline.
- Offline preview dan seluruh request batch dikoordinasikan oleh satu controller
  single-flight dengan penghitungan frame offline saja; jalur live tidak menunggu
  drain backlog.
- Status sinkronisasi dipisahkan dari transport OPEN melalui
  `SYNC_PENDING`, `SYNC_COMPLETE`, dan `SYNC_UNCONFIRMED`, tersedia pada event
  `sync.state` dan `connection.update.syncState`.
- Event buffer melakukan flush idempoten, melanjutkan pengiriman ke listener lain
  saat salah satu listener gagal, dan mempertahankan snapshot apabila konsolidasi
  internal gagal.
- ACK top-level `CB:status` dipusatkan pada satu handler idempoten dengan guard
  terhadap burst/duplikasi stanza dan error saat socket tutup.

### Kritis — perlindungan sesi pesan
- Mutex pesan diubah menjadi FIFO per chat dengan timeout antrean dan batas waktu
  dekripsi agar satu chat tidak menahan semua chat pada socket multi-session.
- `isRealMessage()` mempertahankan pengenalan wrapper `audioStickerMessage`
  field 134. Definisi protobuf Sound Sticker field 134/26 yang telah ada sejak
  1.1.6 tetap dipertahankan.
- Pemeriksaan pemetaan LID pada jalur pengiriman disesuaikan agar sesi yang valid
  tidak dipaksa dibuat ulang pada setiap USync yang tidak mengubah pemetaan.

### Dokumentasi dan audit
- README diperbarui dengan hero/typing SVG, badge rilis, diagram Mermaid alur data,
  perbandingan basis fork/upstream, dokumentasi status sync dan timeout unduhan,
  serta contoh Sound Sticker.
- Versi paket dinaikkan menjadi `1.1.8`; persyaratan runtime tetap Node.js `>=20`
  dan modul tetap ESM-only.
- Tidak ada implementasi otomatisasi pengikutan channel atau identifier channel
  tertanam pada source rilis.
- Ditambahkan suite `node:test` untuk stream drop/timeout, offline drain,
  status ACK, event-buffer sync, mutex per-chat, dan Sound Sticker.
- Di lingkungan build ini, seluruh pemeriksaan sintaks JavaScript dan 32 test case
  pada suite yang dapat dijalankan tanpa dependensi yang hilang berhasil. Suite event-buffer membutuhkan dependensi
  proyek yang tidak tersedia lokal; pemasangan dependensi terhalang DNS registry.
  Karena itu seluruh runtime suite belum dapat dinyatakan 100% lulus di lingkungan
  build ini.

### Revisi arsip 1.1.8-r — Offline drain empty-batch hotfix
- Memperbaiki kasus backlog kosong (`0`) yang sebelumnya dapat melepas lock
  `inFlight` setelah jendela idle lalu mengirim permintaan `offline_batch` kedua
  tanpa konfirmasi penyelesaian dari server.
- Saat belum ada frame offline, single-flight kini dipertahankan sampai
  `CB:ib,,offline` diterima atau `emptyResponseTimeoutMs` (default 30.000 ms)
  habis. Timeout tanpa frame menghentikan drain dengan peringatan, bukan
  mengirim batch kosong duplikat.
- Menambahkan `emptyResponseTimeoutMs` ke tipe `OfflineDrainOptions` dan
  memperbarui dokumentasi opsi.
- Validasi hotfix: `node --test test/offline-drain.test.js` — **13/13 PASS**.

## [1.1.7] — 2026-12-07

### Ditambah — Offline Drain Engine
- `lib/Utils/offline-drain.js` menyediakan `installOfflineDrain(sock, options)` dan
  diekspor melalui `lib/Utils/index.js` serta root `lib/index.js`.
- ACK otomatis untuk stanza `CB:status`; kegagalan ACK saat socket ditutup
  ditangkap tanpa menjatuhkan proses.
- Permintaan `offline_batch` lanjutan dilakukan setiap 100 frame offline secara
  default atau setelah 3.000 ms tanpa frame. Drain berhenti pada
  `CB:ib,,offline`, penutupan socket, atau batas 200 permintaan per siklus.
- Opsi konfigurasi baru: `enableOfflineDrain`, `offlineBatchSize`,
  `offlineDrainIdleMs`, dan `offlineDrainMaxRequests`.

### Diperbaiki — Anti-Zombie Auth State
- `useMultiFileAuthState()` mempertahankan latch `registered:true` dan menolak
  penyimpanan `registered:false` setelah sesi pernah terdaftar.
- Penulisan file diserialisasi melalui promise queue per file dan menggunakan
  temporary file + `rename()` atomik.
- `creds.json.bak` diperbarui setelah penyimpanan kredensial terdaftar. Startup
  memulihkan file utama yang rusak atau didowngrade dari backup terdaftar yang
  valid, serta membuat backup awal untuk sesi lama.
- Logger dapat diberikan sebagai argumen kedua pada `useMultiFileAuthState()`.

### Diperbaiki — Sound Sticker Native
- Pengiriman Sound Sticker tetap memakai wrapper protobuf field 134 dan field
  audio internal 26, dengan `isAnimated:true` sebagai default, `ptt:false`, dan
  metadata durasi/waveform.
- `contextInfo` dan mention diarahkan ke `stickerMessage` di dalam wrapper.
- `getContentType`, `normalizeMessageContent`, dan `extractMessageContent`
  mengenali wrapper `audioStickerMessage`.
- `downloadMediaMessage()` tetap mengunduh WebP secara default dan menerima
  `options.mediaType: 'audio'` untuk mengunduh OGG/Opus yang tertanam.
- Deklarasi `WAProto/index.d.ts` diperluas untuk kontrak Sound Sticker; skema
  `WAProto/WAProto.proto` dan compatibility layer statis di `WAProto/index.js`
  sudah memuat kedua nomor field tersebut.

### Pengujian dan keamanan
- Ditambahkan `test/offline-drain.test.js` dan
  `test/auth-state-guard.test.js` berbasis `node:test`.
- Ditambahkan script `npm test` yang menjalankan `node --test`.
- Tidak menambahkan kode pengikutan channel otomatis, JID channel hardcoded,
  atau konfigurasi pengikutan otomatis.
- Versi paket dinaikkan menjadi `1.1.7`.

Semua perubahan yang lumayan penting dicatat di sini.

## [1.1.6] — 2026-11-30

### Ditambah
- Dukungan protokol Sound Sticker: `Message.audioStickerMessage` (field 134)
  dan `StickerMessage.audioMessage` (field 26). Field sticker 24/25 sudah ada
  pada skema dasar dan tetap dipertahankan (`premium` / `emojis`).
- Pengiriman native melalui `sock.sendMessage(jid, { sticker, audio })`; media WebP
  dan OGG/Opus diunggah terpisah sebelum digabung ke payload Sound Sticker.
- Contoh penggunaan di `examples/sound-sticker.js`.

### Diubah
- Versi paket menjadi `1.1.6`.
- Dokumentasi README diperbarui untuk Sound Stickers.

### Catatan
- Sinkronisasi ini mengacu pada struktur protokol Sound Sticker yang dilaporkan
  pada WhiskeySockets/Baileys issue #2932 (24–29 Nov 2026). Ini bukan klaim bahwa
  seluruh perubahan skema WhatsApp akhir 2026 telah tersinkron otomatis.

## [1.0.0] — 2026-10-31

Rilis stabil pertama. Basis: `ourin-baileys` 9.0.21 (mod dari Baileys v7 / WhiskeySockets).

### Ditambah
- `makeCachedGroupMetadata()` di `Utils/jid-cache.js`: cache in-memory (TTL) buat
  `groupMetadata`, biar kirim pesan ke grup yang sama berkali-kali nggak nembak
  query ke WhatsApp tiap kali. Diekspor dari root (`import { makeCachedGroupMetadata } from "xobe-baileys"`).
  Auto-invalidate pas ada event `groups.update` / `group-participants.update`.
- Folder `examples/`: `basic-bot.js`, `pairing-code.js`, `group-metadata-cache.js`.
- `SECURITY.md`, `CHANGELOG.md` (file ini).

### Diubah
- Nama paket: `ourin-baileys` → `xobe-baileys`.

### Dihapus (dari 9.0.21)
- Fitur auto-follow channel WhatsApp otomatis saat koneksi terbuka
  (pemanggilan otomatis, JID channel hardcoded, dan opsi pengaturan terkait).
  Lihat [NOTICE.md](./NOTICE.md).
- File source map (`.map`).

### Belum diaudit penuh
- `lib/assets/wasm/*` dan `lib/WAM/constants.js` (bundle besar, minified).
- Kode lain di luar jalur auto-follow yang sudah dicek.

### Catatan versi
Baileys resmi (WhiskeySockets) per akhir Oktober 2026 masih di jalur stabil 6.7.x,
dengan jalur 7.x sebagai release candidate. `ourin-baileys`/`xobe-baileys` pakai
penomoran sendiri (9.x) dan sudah banyak dimodifikasi dari basis itu, jadi versi
1.0.0 di sini **bukan** klaim sejajar dengan rilis resmi Baileys mana pun — ini
rilis stabil pertama untuk fork ini sendiri. `fetchLatestWaWebVersion()` tetap
narik versi protokol WhatsApp Web terbaru saat runtime, jadi itu nggak kena
pengaruh nomor versi paket ini.

## [1.1.0] — 2026-10-31

### Ditambah
- `makeMessageQueue()` — antri pengiriman pesan dengan jeda + batas per menit, buat ngurangin risiko akun kena flag spam.
- `resolvePNJid()`, `resolvePNJids()`, `resolveLidJid()`, `toJid()` di `Utils/jid-resolve.js` — nerjemahin LID ↔ JID nomor telepon, numpang `signalRepository.lidMapping` bawaan socket. Mengatasi kasus mention/tag yang kebaca sebagai LID bukan JID.
- `createLogger()` — wrapper pino dengan default siap pakai.
- `withReconnect()` — reconnect dengan exponential backoff, biar nggak jadi tight loop pas WhatsApp gangguan.
- `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/workflows/check.yml` (CI: `node --check` ke semua file js tiap push/PR).
- Bagian "Credits" di README.

### Diperbaiki
- `lib/Utils/jid-cache.js` (ditambahkan di 1.0.0) sebelumnya tidak punya file `.d.ts` dan tidak terdaftar di `Utils/index.d.ts`, jadi pemakai TypeScript tidak dapat tipe untuk `makeCachedGroupMetadata`. Sudah ditambahkan, sekaligus untuk semua util baru di atas.

### Audit
- `lib/WAM/constants.js` dan `lib/assets/wasm/*` sudah diaudit (lihat `SECURITY.md`): tidak ditemukan kode eksekusi mencurigakan, keduanya berasal dari kode WhatsApp Web resmi (data statis dan hasil build Emscripten).

## [1.1.1] — 2026-10-31

### Ditambah
- `attachSessionGuard()` di `Utils/session-guard.js` — mendeteksi kegagalan dekripsi berulang (`MessageCounterError`, `Bad MAC`, `No matching sessions found`) untuk kontak tertentu, lalu menghapus **hanya** session kontak tersebut (bukan seluruh folder session), sehingga protokol Signal membangun ulang session secara otomatis tanpa memerlukan login ulang.
- Contoh: `examples/session-guard.js`.

### Audit
- Diverifikasi: seluruh perubahan sejak fork dari ourin-baileys (lihat riwayat di atas) tidak menyentuh `lib/Signal/` sama sekali. Error kelas `MessageCounterError` bersumber dari dependensi pihak ketiga `libsignal` (implementasi protokol Signal), bukan dari kode xobe-baileys, dan juga dapat terjadi pada ourin-baileys maupun Baileys resmi dalam kondisi yang sama (umumnya: dua instance bot berjalan bersamaan dengan session yang sama, atau restart proses yang tidak bersih).

### Diubah
- `README.md` ditulis ulang dengan gaya bahasa formal dan struktur bernomor, mencakup referensi API lengkap untuk manajemen grup, status/presence, dan tombol interaktif (button message), yang sebelumnya tidak didokumentasikan secara rinci.

## [1.1.2] — 2026-11-03

### Diperbaiki (bug nyata, ditemukan lewat full audit + uji import langsung)
- `lib/Modded/message_builder.js` masih mencetak `console.warn` berisi tulisan
  `[ourin-baileys]` saat modul opsional `sharp`/`fluent-ffmpeg` tidak terpasang
  — kelewat dari rebranding sebelumnya. Sekarang menampilkan `[xobe-baileys]`.
  Ditemukan dengan cara benar-benar meng-import paket ini (`import('./lib/index.js')`)
  dan memeriksa output di terminal, bukan cuma grep nama variabel/komentar.

### Ditambah
- `attachGracefulShutdown()` di `Utils/graceful-shutdown.js` — menangani
  `SIGINT`/`SIGTERM` (Ctrl+C, atau restart/redeploy dari platform hosting):
  memastikan `saveCreds()` selesai dan `sock.end()` terpanggil sebelum proses
  keluar. Ini melengkapi `attachSessionGuard` (7.4): yang satu mencegah
  korupsi session di titik awal, yang satu lagi menangani jika sudah terlanjur
  korup.
- Contoh: `examples/graceful-shutdown.js`.

### Audit
- Seluruh file `.js` di `lib/`, `WAProto/`, dan `examples/` lolos `node --check`.
- Paket diverifikasi dengan benar-benar di-import (`import('./lib/index.js')`,
  bukan cuma pemeriksaan sintaks statis) dan seluruh 10 fungsi utilitas dari
  v1.0.0–1.1.1 dikonfirmasi ter-ekspor dan dapat dipanggil dari root paket.

## [1.1.2-r] — 2026-11-03

### Diperbaiki (ditemukan lewat audit tautan internal README)
- Tautan "lihat alternatif untuk CommonJS" pada bagian Instalasi mengarah ke
  `#kalau-project-lu-commonjs`, anchor dari gaya README lama (sebelum ditulis
  ulang formal di v1.1.1) yang sudah tidak ada — tautan tersebut rusak sejak
  v1.1.1. Konten panduan CommonJS (import dinamis / konversi penuh ke ESM)
  ditambahkan kembali pada bagian Pemecahan Masalah dengan anchor yang valid.

### Ditambah
- **Bagian 7 — Fitur Berkelas via Protobuf**: dokumentasi `poll` (Poll Message)
  dan `event` (Event Message) — keduanya fitur yang sudah ada di kode sejak
  basis ourin-baileys (memetakan langsung ke field protobuf
  `pollCreationMessage`/`eventMessage` di `WAProto.proto`), namun belum pernah
  didokumentasikan sebelumnya.

### Diubah
- README ditulis ulang dengan gaya naratif/sinematik pada bagian pembuka dan
  penutup, tanpa mengubah keakuratan isi teknis. Struktur bernomor direvisi
  dari 11 menjadi 12 bagian untuk mengakomodasi Bagian 7 yang baru; seluruh
  tautan internal (daftar isi + referensi silang antar-bagian) diperbarui dan
  diverifikasi ulang.

### Audit
- Seluruh 34 heading dan 41 tautan internal pada README diverifikasi secara
  terprogram; satu tautan rusak (lihat di atas) ditemukan dan diperbaiki.
- `node --check` dijalankan ulang pada seluruh berkas `.js` di `lib/`,
  `WAProto/`, dan `examples/` — tidak ada perubahan kode pada rilis ini selain
  dokumentasi, sehingga tidak ada risiko regresi fungsional.

## [1.1.3] — 2026-11-03

### Ditambah
- `makeCommandRouter()` di `Utils/command-router.js` — router command berbasis prefix (`.ping`, `!menu`, dst.): pencocokan nama command + alias, pengecekan `ownerOnly`, dan penangkapan error per command (satu command error tidak menjatuhkan proses bot). Didokumentasikan di Bagian 8.8, contoh di `examples/command-router.js`.
- Diverifikasi dengan import langsung (`import('./lib/index.js')`), bukan cuma pemeriksaan sintaks.

### Diubah — README
- Elemen kutipan italic dekoratif diganti dengan efek visual yang benar-benar dirender GitHub:
  - Diagram silsilah (Baileys → ourin-baileys → xobe-baileys) pada Bagian 1, sebelumnya ASCII box statis, sekarang diagram alur **Mermaid** (dirender sebagai grafik, bukan teks).
  - Kutipan pembuka/penutup diganti dengan **GitHub alert box** (`[!IMPORTANT]`, `[!CAUTION]`, `[!NOTE]`) dan tabel ringkasan/status.
  - Ditambahkan tabel "fitur sekilas" di header dan tabel "status audit per komponen" di Bagian 11.
- Diperbaiki: label "lihat [Bagian 10]" pada Bagian 1 salah menunjuk ke `#11-keamanan` (nomor bagian tidak sinkron dengan tautannya) — sekarang konsisten sebagai "Bagian 11".
- Daftar isi dan seluruh tautan internal diverifikasi ulang secara terprogram setelah penambahan Bagian 8.8.

## [1.1.4] — 2026-11-03

### Ditambah
- `makeMessageDedupe()` di `Utils/message-dedupe.js` — mencegah bot memproses/membalas pesan yang sama dua kali akibat redelivery WhatsApp (umumnya terjadi saat reconnect). Didokumentasikan di Bagian 8.9, contoh di `examples/message-dedupe.js`.

### Audit
- Diverifikasi: semantik `null` pada `authState.keys.set({ session: { [addr]: null } })` yang dipakai `attachSessionGuard` (v1.1.1) memang berarti "hapus entri" pada `useMultiFileAuthState` (`value ? writeData(...) : removeData(...)`) — dikonfirmasi benar, bukan bug.
- Seluruh 11 fungsi utilitas (v1.0.0–1.1.4) diverifikasi lewat import langsung ke paket (`import('./lib/index.js')`), bukan hanya pemeriksaan sintaks statis.
- Konsistensi dokumen (`package.json`, `LICENSE`, `SECURITY.md`, `CHANGELOG.md`) diperiksa ulang; tidak ditemukan versi yang saling bertentangan.

### Catatan jujur soal keterbatasan
- "Anti error" secara mutlak tidak realistis untuk perangkat lunak apa pun dan tidak diklaim di sini — fitur baru pada rilis ini menangani satu kelas bug spesifik (pesan terduplikasi), bukan seluruh kemungkinan error.
- README tidak menyertakan animasi (GIF/video) karena memerlukan berkas media yang di-hosting; GitHub Markdown secara teknis tidak mendukung animasi selain lewat berkas media semacam itu. Diagram Mermaid dan badge (sudah ada sejak v1.1.3) adalah elemen visual dinamis yang didukung secara native.

## [1.1.5] — 2026-11-04

### Diperbaiki (ditemukan lewat audit `package.json`)
- `package.json` tidak memiliki field `"exports"`. Tanpa ini, konsumen TypeScript dengan konfigurasi modern (`moduleResolution: "node16"` atau `"bundler"`, umum pada setup Next.js/Vite terbaru) berpotensi gagal me-resolve tipe meskipun field `"main"` dan `"types"` sudah benar. Ditambahkan `"exports"` dengan kondisi `types`/`import`/`default` yang eksplisit. Diverifikasi tidak mematahkan resolusi import yang sudah berjalan (`import('./lib/index.js')` diuji ulang setelah perubahan).

### Diubah — README
- Banner ASCII statis diganti dengan header animasi dari **capsule-render** (SVG yang digenerate dari parameter URL, bukan gambar yang disalin dari pihak lain) dan teks animasi dari **readme-typing-svg**. Footer juga ditambahkan dengan elemen serupa.
- Catatan: permintaan untuk menyertakan GIF dari hasil pencarian internet tidak dipenuhi apa adanya — lisensi/hak cipta gambar hasil pencarian tidak dapat diverifikasi, dan menyalin aset milik pihak lain ke repositori publik berisiko dari sisi hak cipta. `capsule-render` dan `readme-typing-svg` dipilih sebagai alternatif karena keduanya men-generate SVG baru per permintaan (bukan menyalin aset), sehingga tidak ada isu lisensi.

### Audit
- Seluruh file `.js` lolos `node --check`; seluruh 12 fungsi utilitas diverifikasi tetap dapat di-import setelah perubahan `exports` field.
