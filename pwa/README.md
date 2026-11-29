# LifeProof — Family Emergency Vault (Stage 1)

**Core Promise:** *"If something happens to me, my family will know exactly what to do."*

LifeProof is an offline-first Progressive Web App and Android shell designed for families, parents, couples, homeowners, and travellers. All medical details, emergency contacts, documents, and backups stay strictly on the user's device using IndexedDB and the Web Crypto API (`PBKDF2-SHA256` + `AES-256-GCM`).

---

## Stage 1 Included Features

- **First-Launch Flow:** Animated Splash screen, 4-screen emotional onboarding, 6-digit PIN setup (with PBKDF2 key wrapping), 12-word recovery phrase with mandatory 3-word verification, and quick Emergency Card setup.
- **Lock Screen & Duress Protection:** 6-digit PIN keypad, optional biometric unlock (Android `BiometricPrompt` / WebAuthn), unencrypted user-selected **Emergency Info** sheet accessible without PIN, **Forgot PIN?** 12-word phrase recovery, and an isolated **Duress PIN** decoy vault.
- **Home Dashboard:** Time-aware greeting, high-contrast **Emergency Mode** launch button, animated **Readiness Ring** with deterministic **Gap Finder** and one-tap fixes, 30-day **Backup Reminder**, Quick Actions, Security Status, and Recent Activity.
- **Emergency Mode:** Huge accessible call buttons for local emergency services (`911` / `999` / `112` / `000` by region) and primary contact, critical medical facts, offline QR code, and step-by-step action guides.
- **Emergency Card:** Full medical & identity profile, local photo compression, multiple emergency contacts, offline ISO 18004 QR code, local PDF 1.4 export, high-DPI PNG card/wallpaper share, print-ready layout, and granular lock-screen visibility toggles.
- **Family Vault:** 10 document categories (`Identity`, `Medical`, `Insurance`, `Property`, `Finance`, `Legal`, `Vehicle`, `Travel`, `Business`, `Other`), AES-GCM encrypted file attachments in IndexedDB, search, filter, sort, preview, expiry badges, and confirmed deletion.
- **Encrypted Backup & Restore:** Portable `.lifeproof` AES-256-GCM encrypted backup export/restore plus JSON export/import.

---

## Local Web Run Instructions

Because ES6 modules (`type="module"`), Web Crypto (`crypto.subtle`), and Service Workers require a secure origin (`http://localhost` or `https://`), serve `/pwa` with any static server:

```bash
cd pwa
python3 -m http.server 8080
```

Then open `http://localhost:8080` in Chrome, Edge, or Safari.

---

## Offline Testing Instructions

1. **Chrome DevTools Offline Test:**
   - Open `http://localhost:8080`.
   - Open DevTools -> **Application** -> **Service Workers** and verify `service-worker.js` is **activated and running**.
   - Check **Application** -> **Cache Storage** -> `lifeproof-vault-v1.0.0` contains all HTML, CSS, JS, and icon assets.
   - Switch **Network** throttling to **Offline** (or check **Offline** in Application -> Service Workers) and reload the page. The full app boots and operates identically offline.
2. **Mobile Airplane Mode Test:**
   - Install to Home Screen from Chrome/Safari (`display: standalone`).
   - Open once while connected, then enable **Airplane Mode**.
   - Launch from the Home Screen icon — PIN unlock, Emergency Info, Emergency Card, QR generation, PDF export, and Family Vault all work with zero connectivity.

---

## Android APK / Google Play AAB Packaging

This repository already wraps `/pwa` inside an offline-first Android app (`app/src/main/java/com/example/MainActivity.kt`) with zero internet or broad storage permissions, native `BiometricPrompt`, `FileProvider` sharing, SAF file saving, and `PrintManager` printing.

To build the Android APK/AAB directly:
```bash
gradle :app:bundleRelease
```

Alternatively, if hosting the PWA on HTTPS and wrapping via **PWABuilder** or **Bubblewrap**:
1. Deploy `/pwa` to an HTTPS origin and verify `/.well-known/assetlinks.json` for Trusted Web Activity (TWA).
2. Run Bubblewrap:
   ```bash
   npx @bubblewrap/cli init --manifest https://your-domain.example/manifest.json
   npx @bubblewrap/cli build
   ```
3. Upload the generated `.aab` to Google Play Console as a paid one-time app.

---

## Known PWA Platform Limits (Handled Gracefully)

- **Lock Screen Rendering:** Web PWAs cannot draw over the OS lock screen; LifeProof provides a high-DPI PNG **Save / Wallpaper** export for the Emergency Card plus an in-app **Emergency Info** button on the vault lock screen.
- **Screenshots:** Web browsers cannot block OS screenshots; an app-switcher privacy curtain blurs content on `visibilitychange`.
- **Haptics & Notifications:** `navigator.vibrate` is supported on Android/Chrome only; background push reminders are unreliable across mobile OSes, so reminders and backup nudges also surface inside the app on open.
- **Storage Persistence:** Browsers can evict IndexedDB under extreme disk pressure; LifeProof requests `navigator.storage.persist()` and encourages periodic `.lifeproof` encrypted backups.
