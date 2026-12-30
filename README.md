# Koharu こはる

[Studio suara](https://koharu-voice-nine.vercel.app) · [Unduh ZIP](https://github.com/alfitopasaribu-ux/koharu/archive/refs/heads/main.zip)

Koharu bisa diajak ngobrol lewat browser atau menemani satu pemilik di kanal suara Discord. Coba bilang “Aku baru pulang”, lalu “今日はどうだった？” di giliran berikutnya. Koharu bisa mengikuti bahasa Indonesia atau Jepang setiap giliran. Di web, terjemahan dapat diaktifkan di Pengaturan. Kamu bisa menyela saat Koharu bicara.

Di studio, pilih **JP** atau **ID** untuk mendengar lima sapaan dalam tiap bahasa. Demo hanya memutar contoh rekaman. Mengetik pertanyaan bebas atau mengetuk mikrofon di mode demo membuka pilihan untuk menghubungkan AI. Mode AI memerlukan kunci Groq. Warna suara jawaban AI bergantung pada mesin suara yang tersedia.

## Suara Indonesia di HP

Buka [Koharu dengan pilihan Indonesia](https://koharu-voice-nine.vercel.app/?lang=id#nina). Tekan **Dengarkan Nina** untuk memutar contoh lima detik, lalu **Aktifkan Nina** bila cocok. Unduhan pertama sekitar 100 MB. Gunakan Wi-Fi dan tunggu **Nina aktif**. Tutup panel lalu tekan **Aktifkan AI** untuk mengetik atau mikrofon untuk memulai obrolan. Koneksi Groq tetap diperlukan untuk menghasilkan jawaban. Kamu bisa kembali ke suara perangkat kapan saja dengan mengetuk **Nina** di atas obrolan.

- **Indonesia** mengunci mikrofon, jawaban dan pembacaan dalam bahasa Indonesia. **日本語** memilih Jepang. **Otomatis** mengikuti bahasa tiap giliran. Tombol **ID** dan **JP** di foto juga mengatur obrolan. Pengaturan ini berlaku di tab aktif. Memilih bahasa saat Koharu bicara akan menghentikan suara lama.
- **Nina** menggunakan [ArboTTS Nina v3](https://huggingface.co/arbo-team/arbotts-nina-v3) dan ONNX Runtime Web di perangkat. Modul eSpeak NG terpisah mengubah teks menjadi fonem. Tidak ada layanan sintesis eksternal untuk Nina. Ketika memori, koneksi, atau kemampuan browser tidak memadai, gunakan suara perangkat. Bahasa Jepang tetap menggunakan suara perangkat atau VOICEVOX lokal. Lihat [lisensi dan sumber](public/speech-notices.txt).
- **Pengaturan → Sertakan terjemahan di jawaban baru** menambahkan bahasa kedua ke teks. Suara hanya membaca bahasa utama. Minta “buat versi panjang” untuk mengembangkan jawaban. Permintaan Groq yang gagal diformat atau menghasilkan pengulangan bisa dicoba ulang otomatis satu kali dalam bahasa utama. Hal ini memakai kuota Groq tambahan. Jika gagal lagi, tekan **Coba lagi** untuk pesan tertulis.

## Ngobrol dari HP

1. Buka [Koharu Voice](https://koharu-voice-nine.vercel.app/#voice) di Chrome pada HP pribadi. Dari halaman utama kamu juga bisa menekan mikrofon di bagian **Obrolan**.
2. Cabut kunci yang pernah dibagikan dan buat [kunci Groq](https://console.groq.com/keys) khusus Koharu. Periksa alamat situs, lalu masukkan kunci hanya di kolom **Kunci Groq pribadi** dan pilih **Hubungkan Groq**. Jangan menempelkan kunci di kolom obrolan, tangkapan layar atau repositori.
3. Saat muncul **AI aktif**, tekan **Mulai bicara** dan izinkan mikrofon. Pakai headset. Ucapkan satu kalimat, lalu beri jeda sekitar satu detik. Mikrofon tetap aktif untuk giliran berikutnya. Kamu bisa menyela. Suara dinamis bisa terdengar berbeda dari contoh rekaman sapaan.
4. Tekan **Akhiri** untuk menutup mikrofon. Berpindah tab atau mencapai 15 menit juga menghentikan panggilan. Tekan mikrofon lagi di tab yang sama untuk melanjutkan dengan riwayat sebelumnya. Setiap potongan suara maksimal 20 detik.
5. Pilih **Pengaturan → Putuskan Groq dan hapus sesi** ketika selesai. Memuat ulang atau menutup halaman juga mengakhiri sesi pribadi.

Secara default, tab mengirim kunci, potongan suara dan konteks percakapan langsung ke Groq. Sesi ini memakai kuota milikmu dan menyimpan riwayat hanya di memori tab, tanpa Neon. Koharu tidak menulis kunci ke penyimpanan browser. Bila koneksi langsung gagal, kamu bisa memilih **Lewat server Koharu jika koneksi langsung gagal** sebelum menekan **Hubungkan Groq**. Dengan pilihan ini server Koharu di Vercel menerima dan meneruskan kunci serta isi permintaan ke Groq selama sesi tersebut. Aplikasi tidak menyimpan kunci itu di server.

## Menyambung topik

Dalam mode AI, setiap giliran di sesi yang sama tetap bisa dicari selama sesi berjalan. Koharu memilih dialog terbaru, topik lama yang cocok, dan koreksi yang relevan. Saat kamu mengajak melanjutkan obrolan, Koharu juga mencari cerita atau keputusan yang belum selesai. Cerita dalam bahasa Indonesia bisa dilanjutkan dalam bahasa Jepang dan sebaliknya. Pencarian memakai kata kunci dan label dari model sehingga bisa melewatkan detail.

Coba ceritakan “Sidang skripsiku Kamis”, lalu ralat menjadi “Jadinya Jumat”. Setelah membahas hal lain, tanyakan “卒論の発表はいつ？” atau “Sidangku jadi hari apa?”. Gunakan nama atau petunjuk topik bila ada beberapa cerita serupa. Riwayat yang dikirim ke model dibatasi berdasarkan panjang dan relevansi. Daftar pesan yang terlihat di web bisa lebih pendek dari ingatan tab.

Tanpa Neon, menutup sesi atau memuat ulang tab menghapus ingatan lokal. Menjalankan ulang **/dengar** di sesi Discord yang sama mempertahankan topik. Gunakan **/ingat** untuk membaca kembali ingatan Neon dan mulai menyimpan giliran baru selama sesi ini. Di sesi berikutnya aktifkan kembali **/ingat**. Di web, pilihan ini hanya tersedia untuk pemilik yang telah mengatur server dengan Neon. Web dan Discord memakai ruang ingatan terpisah.

Untuk memperbarui versi 2.0, ekstrak versi baru di folder terpisah dan isi konfigurasi di sana. Untuk database pribadi yang belum diperbarui, jalankan ulang `db/schema.sql` sebagai pemilik database agar kolom pencarian tersedia. Jika memakai Koharu tanpa Neon, langkah database tidak diperlukan.

## Coba dulu di Windows

1. Ekstrak ZIP ke folder baru dan pasang [Node.js](https://nodejs.org/) 24.17 atau lebih baru.
2. Untuk mencoba percakapan AI tanpa Discord, klik dua kali **Studio.cmd**. Masukkan [kunci Groq](https://console.groq.com/keys) khusus Koharu di terminal. Ketikan disembunyikan. Buka [studio lokal](http://127.0.0.1:3100). Biarkan terminal menyala.
3. Klik mikrofon, baca pemberitahuan dan beri izin. Ucapkan satu kalimat, lalu beri jeda sekitar 0,8 detik. Kamu bisa langsung menjawab lagi. Gunakan headset agar balasan tidak ikut tertangkap.
4. Tekan **Akhiri** untuk mematikan mikrofon. Studio juga mengakhiri panggilan jika tab disembunyikan atau setelah 15 menit. Gunakan browser modern yang mendukung AudioWorklet dan suara sistem Indonesia serta Jepang.

Untuk instalasi Windows, kunci disimpan di file lokal `.env` yang diabaikan Git. Jangan membagikannya. Cabut dan ganti kunci yang pernah terpapar.

## Aktifkan Discord

1. Buat aplikasi khusus Koharu di [Discord Developer Portal](https://discord.com/developers/applications). Di menu **Bot**, ambil token **bot** untuk aplikasi ini. Token akun pengguna tidak diperlukan. Koharu menggunakan intent standar Guilds dan GuildVoiceStates.
2. Aktifkan **Developer Mode** di Discord lewat User Settings → Advanced. Salin **Copy Server ID** dari menu server dan **Copy User ID** dari menu profil sendiri.
3. Klik dua kali **Koharu.cmd**. Masukkan token bot di terminal. Buka tautan undangan yang muncul dan pilih servermu. Cukup izinkan View Channel, Connect dan Speak. Kembali ke terminal dan masukkan kedua ID sesuai label. Gunakan Enter untuk mempertahankan kunci Groq jika sudah disimpan. Neon dan Azure opsional.
4. Setelah “Koharu siap”, masuk ke kanal suara privat yang kosong. Ketik **/masuk**, lalu **/dengar** satu kali. Berbicaralah secara bergantian. Bot berhenti mendengarkan setelah 14 menit agar indikator dan teks privat Discord tidak kedaluwarsa. Ketik **/dengar** lagi untuk melanjutkan.
5. Biarkan proses bot dan koneksi internet aktif. Untuk menjalankan sepanjang waktu, gunakan komputer atau server yang selalu menyala. Vercel melayani web dan API, sedangkan proses Discord menjaga koneksi suaranya sendiri.

| Perintah | Fungsi |
| --- | --- |
| /masuk | Bergabung dan menyapa tanpa memproses mikrofon. |
| /dengar | Memulai sesi suara dan mengirim ucapan pemilik ke Groq. |
| /diam | Mematikan pendengaran dan menghentikan suara. |
| /bahasa | Mengikuti setiap giliran atau mengunci Indonesia maupun Jepang. |
| /sapa | Memutar salah satu dari lima sapaan sesuai bahasa yang dipilih atau bahasa terakhir. |
| /ngobrol | Membalas teks dengan suara dan terjemahan. Tanpa Groq, memakai demo. |
| /gaya | Memilih intonasi otomatis, manis, ceria, atau teman tidur. |
| /ingat | Mengaktifkan ingatan Neon untuk sesi ini jika sudah diatur. |
| /privat | Mematikan Neon, mikrofon dan ingatan sesi tanpa menghapus teks lama di Neon. |
| /lupakan | Menghapus ingatan Discord, mematikan penyimpanan dan mikrofon. |
| /keluar | Menutup sesi dan membuang memori sementara. |

## Suara dan privasi

- Sepuluh rekaman sintetis orisinal menggunakan satu profil Koharu. Untuk jawaban baru, Groq Whisper mentranskripsikan ucapan dan model percakapan Groq menyusun jawaban dwibahasa. Bahasa yang terbaca bisa keliru pada kata pendek, romaji, atau kalimat campuran. Gunakan **/bahasa** atau pengaturan studio bila perlu.
- Untuk bahasa Jepang yang lebih ekspresif, jalankan [VOICEVOX](https://voicevox.hiroshiba.jp/) dengan suara **VOICEVOX:雨晴はう** di laptop yang sama. Ikuti [ketentuan VOICEVOX](https://voicevox.hiroshiba.jp/term/) dan [ketentuan Amehare Hau](https://amehau.com/rules/amehare-hau-rule). Pertahankan kredit jika membagikan keluarannya.
- Untuk suara Indonesia neural di Discord, pilih Azure Speech saat pengaturan lalu masukkan region dan kunci Azure Speech milikmu. Ini opsional dan bisa dikenai biaya. Teks jawaban dikirim ke Azure bila aktif. Bot memakai Gadis untuk Indonesia dan Nanami untuk Jepang saat VOICEVOX tidak tersedia.
- Tanpa layanan suara lain, Discord otomatis memakai [eSpeak NG lokal](https://github.com/echogarden-project/espeak-ng-emscripten) untuk kedua bahasa. Bunyinya lebih mekanis. Studio web bisa memakai Nina untuk Indonesia, suara perangkat untuk kedua bahasa dan VOICEVOX lokal untuk Jepang. Penyedia suara browser bisa memproses teks atau ucapan.
- Bot menerima suara hanya dari ID pemilik selama **/dengar**. Bot keluar ketika peserta lain bergabung, pemilik pergi, atau setelah 15 menit tanpa aktivitas. [Penerimaan audio Discord](https://discordjs.dev/docs/packages/voice/main) bergantung pada dukungan platform. Discord mengirim dan menerima paket Opus. Bot mengirim potongan WAV mono 16 kHz ke Groq, maksimal 20 detik per giliran. Aplikasi tidak menulis rekaman percakapan ke disk.
- Percakapan tetap berada dalam memori sesi secara default. Jika diaktifkan, Neon menyimpan teks baru, jawaban (awal dan akhir untuk jawaban di atas 450 karakter) dan kata kunci topik per ruang, tanpa batas jumlah giliran yang ditetapkan aplikasi. Pesan yang lebih lama dari tujuh hari tidak dibaca dan dibersihkan pada penulisan berikutnya. Gunakan **/lupakan** untuk Discord dan **Hapus ingatan Neon** di web untuk segera menghapus masing-masing riwayat. Mengatur ulang tampilan web hanya membersihkan tab. Matikan pilihan Neon jika ingin berhenti memakai data tersimpan. Instruksi penyimpanan yang sudah dikirim ke server dapat tetap diproses saat suara disela.

## Pengaturan lanjutan

Di PowerShell atau terminal Linux dan macOS, jalankan dari folder proyek.

```sh
npm ci --ignore-scripts
npm ci --prefix bot --ignore-scripts
npm run setup
npm run check
npm test
npm run bot
```

Untuk suara Nina di studio lokal, jalankan `npm run voice:id` setelah `npm ci` di folder utama. Skrip mengunduh model publik dan memeriksa SHA-256 model serta konfigurasinya. Build Vercel menjalankannya otomatis.

Untuk studio saja, jalankan `npm ci --ignore-scripts`, `node scripts/setup.js --web`, dan `npm start`. Jangan buka port 3100 atau 50021 ke internet. Perbarui kredensial dengan `npm run setup` dan mulai ulang. Untuk menghapus nilai lama, edit `.env` langsung di komputer sendiri. Di server tanpa interaksi, gunakan variabel lingkungan sesuai `.env.example`. Jangan menyalin kredensial ke source code.

Jika perintah tidak muncul, cek keanggotaan bot di server dan cakupan undangan bot serta applications.commands. Jika balasan berupa teks saja, periksa keluaran `npm run check`, pilihan suara dan izin Speak. Gunakan `VOICEVOX_ENABLED=true` agar diagnostik menguji VOICEVOX. Setel ke `false` untuk melewatinya. Tes otomatis memakai simulasi Discord, Groq, Azure dan VOICEVOX serta pengodean audio lokal. Uji panggilan nyata tetap perlu dilakukan setelah bot terhubung.

## Vercel dan Neon

Untuk API web privat, isi **GROQ_API_KEY** dan **KOHARU_ACCESS** di Vercel sebagai Sensitive untuk Production. Gunakan kode pribadi acak tersendiri minimal 16 karakter. Deploy ulang dan masukkan kode pribadi di Pengaturan studio. Siapa pun yang mengetahui kode bisa memakai kuota dan ingatan web yang sama. Pengunjung tanpa kode bisa mencoba demo atau memakai kunci Groq sendiri di tab pribadi. Jangan menyimpan token Discord di web.

Untuk instalasi baru, jalankan `db/schema.sql` di database PostgreSQL kosong khusus Koharu dan berikan akses aplikasi ke skema koharu, tabel memory dan sequence untuk ID. Simpan URL koneksi Neon dengan TLS untuk role aplikasi sebagai **DATABASE_URL** hanya pada layanan yang memerlukan ingatan. Web dan Discord memiliki ruang ingatan terpisah. Pemeriksaan build menguji izin tabel tanpa mencetak alamat koneksi.
