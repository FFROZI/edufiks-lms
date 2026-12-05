# edufiks-lms
Learning Management System EduFiks berbasis Node.js dan Express
# EduFiks LMS

EduFiks adalah aplikasi Learning Management System (LMS) berbasis web untuk mengelola kursus, materi pembelajaran, pendaftaran siswa, dan progres belajar.

## Fitur

### Autentikasi
- Registrasi akun siswa
- Login dan logout
- Pembatasan akses berdasarkan role admin dan siswa
- Password disimpan dalam bentuk hash bcrypt

### Dashboard siswa
- Melihat daftar kursus tersedia
- Mendaftar ke kursus
- Melihat kursus yang diikuti
- Melihat progres penyelesaian setiap kursus

### Progres belajar
- Menandai materi sebagai selesai
- Membatalkan status selesai
- Melihat persentase penyelesaian kursus
- Menampilkan badge Kursus Selesai jika semua materi telah diselesaikan
- Mendukung kursus yang belum memiliki materi

### Admin
- Dashboard administrator
- Mengelola kursus
- Menambahkan, mengubah, dan menghapus materi
- Mengunggah materi dalam bentuk PDF atau tautan YouTube
- Melihat daftar kursus beserta jumlah materi

### Materi pembelajaran
- Materi teks
- Materi PDF
- Materi video YouTube
- Pengaksesan PDF dibatasi hanya untuk siswa yang terdaftar pada kursus tersebut

### Halaman lainnya
- Informasi promo les privat
- Navigasi responsif dengan profil pengguna
- Tampilan avatar bulat dan kartu menu

## Teknologi

- Node.js
- Express.js
- EJS
- SQLite melalui `better-sqlite3`
- bcrypt
- express-session
- Multer untuk pengunggahan file
- HTML dan CSS

## Persyaratan

- Node.js versi 22
- npm
- Git

## Instalasi dan menjalankan secara lokal

Clone repository:

```bash
git clone https://github.com/USERNAME/NAMA-REPO.git
cd NAMA-REPO
