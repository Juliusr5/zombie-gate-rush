# Zombie Gate Rush 🧟‍♂️🔫

Game web *gate-runner shooter* original: pasukanmu berlari di jembatan, menembak gerbang angka,
memecahkan gelembung senjata, membasmi zombie, lalu melawan bos di ujung jembatan.

## Cara main
- **Geser jari kiri/kanan** untuk memindahkan pasukan (di PC: tombol panah / A-D).
- Pasukan **menembak otomatis**.
- **Gerbang angka**: tembak untuk menaikkan angkanya (merah → biru), lalu lewati untuk menambah pasukan. Gerbang emas `x2` menggandakan pasukan.
- **Gelembung senjata**: tembak sampai pecah untuk upgrade senjata (SMG → Rifle → Minigun → Roket). Jangan ditabrak (-3 pasukan).
- **Zombie** yang menyentuh pasukan mengurangi 1 prajurit.
- **Bos**: kalahkan sebelum ia sampai ke pasukanmu.
- Koin dipakai di menu untuk upgrade permanen (pasukan awal & damage). Progres tersimpan otomatis.

## Pasang di iPhone
1. Buka `https://juliusr5.github.io/zombie-gate-rush/` di **Safari**.
2. Tap tombol **Share** → **Add to Home Screen**.
3. Buka dari ikon di Home Screen. Game berjalan fullscreen dan bisa dimainkan offline.

## Teknis
HTML5 Canvas + JavaScript murni, tanpa library. Service worker untuk offline, web manifest untuk ikon Home Screen.
Jalankan lokal: `python3 -m http.server` lalu buka `http://localhost:8000`.
