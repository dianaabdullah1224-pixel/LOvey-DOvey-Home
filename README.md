# 🏡 Rumahku — app harian suami isteri

Static web app (tiada build step). Backend: Firebase Auth + Firestore.

## A. Setup Firebase (sekali sahaja)
1. https://console.firebase.google.com → **Add project**.
2. **Build → Authentication → Get started → Email/Password → Enable**.
3. Tab **Users → Add user**: cipta 2 akaun (emel + kata laluan suami & isteri).
4. **Authentication → Settings → User actions**: **matikan "Enable create (sign-up)"** supaya tiada orang lain boleh daftar.
5. **Build → Firestore Database → Create database** (production mode, region `asia-southeast1`).
6. **Firestore → Rules**: tampal isi `firestore.rules`, **tukar 2 emel** kepada emel anda → Publish.
7. **Project settings → Your apps → </> Web** → salin config ke `firebase-config.js`. Letak juga `KUALI_URL`.
8. **Authentication → Settings → Authorized domains**: tambah domain deploy anda (cth `namaanda.github.io`, `rumahku.pages.dev`).

Uji tempatan: `npx serve .` atau `python3 -m http.server` (buka http://localhost:8000).

## B. Deploy (pilih satu)

**GitHub Pages**
1. Push folder ini ke repo GitHub.
2. Repo → Settings → Pages → Source: *Deploy from a branch* → `main` / root.
3. URL: `https://namaanda.github.io/nama-repo/`

**Cloudflare Pages**
1. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git.
2. Framework: *None*, Build command: *(kosong)*, Output directory: `/`.

**Firebase Hosting**
```
npm i -g firebase-tools
firebase login
firebase init hosting firestore   # public dir: .   (jangan overwrite index.html & rules)
firebase deploy
```

## C. Nota penting
- **Keselamatan**: `apiKey` Firebase memang terdedah, itu normal. Yang melindungi data ialah `firestore.rules` + sign-up dimatikan.
- **Notifikasi**: berfungsi bila app dibuka / berjalan di latar (tab atau PWA "Add to Home Screen"). Untuk push sebenar bila app tertutup, perlu Firebase Cloud Messaging + Cloud Functions (pelan Blaze). Boleh ditambah kemudian.
- **Kuali**: sekarang disambung melalui pautan / iframe + simpan resepi kegemaran. Jika Kuali ada API, kita boleh tarik senarai resepi terus.
- **Pasang sebagai app**: buka di telefon → Share / menu → *Add to Home Screen*.
