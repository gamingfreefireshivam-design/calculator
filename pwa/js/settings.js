// Settings & Security Screen: Change PIN, Duress PIN, Biometrics, Auto-lock, Region, Theme, Backups, Storage, About, Delete All

import {
  getUser,
  saveUser,
  getSettings,
  saveSettings,
  getStorageStatus,
  clearAllStores,
  getDuressSession,
  requestPersistentStorage
} from './db.js';
import {
  changePinWithCurrent,
  createDuressCredentials,
  createBiometricSlot,
  unlockWithPin,
  lockVaultSession
} from './crypto.js';
import {
  openEncryptedBackupModal,
  triggerEncryptedRestoreFlow,
  exportJsonBackup,
  importJsonBackup
} from './backup.js';
import { isBiometricSupported, triggerBiometricPrompt } from './onboarding.js';
import {
  el,
  clear,
  icon,
  showModal,
  closeModal,
  confirmDialog,
  showToast,
  setSoundEnabled
} from './ui.js';

const REGIONS = [
  { code: 'US', label: 'United States (911)', number: '911' },
  { code: 'CA', label: 'Canada (911)', number: '911' },
  { code: 'UK', label: 'United Kingdom (999)', number: '999' },
  { code: 'EU', label: 'Europe (112)', number: '112' },
  { code: 'AU', label: 'Australia (000)', number: '000' }
];

export async function renderSettings(container, { onRestartApp } = {}) {
  clear(container);
  const page = el('div', { className: 'page-container', style: 'max-width: 720px;' });
  container.appendChild(page);

  const [user, settings, storage] = await Promise.all([
    getUser(),
    getSettings(),
    getStorageStatus()
  ]);
  const isDuress = getDuressSession();

  page.appendChild(
    el('div', { style: 'margin-bottom: 18px;' }, [
      el('span', { className: 'eyebrow-gold', text: 'Vault Preferences' }),
      el('h1', { className: 'page-title', text: 'Settings & Security' })
    ])
  );

  // 1. Security Card
  const secCard = el('section', { className: 'vault-card', style: 'margin-bottom: 16px;' }, [
    el('h2', { style: 'font-size:1.05rem; margin-bottom:12px;', text: 'Security & Access' })
  ]);

  const openChangePinModal = () => {
    const curIn = el('input', { type: 'password', inputMode: 'numeric', maxLength: 6, className: 'input', placeholder: 'Current 6-digit PIN' });
    const newIn = el('input', { type: 'password', inputMode: 'numeric', maxLength: 6, className: 'input', placeholder: 'New 6-digit PIN' });
    const confIn = el('input', { type: 'password', inputMode: 'numeric', maxLength: 6, className: 'input', placeholder: 'Confirm new PIN' });

    showModal({
      title: 'Change Master PIN',
      content: [
        el('div', { className: 'field-group' }, [el('label', { className: 'field-label', text: 'Current PIN' }), curIn]),
        el('div', { className: 'field-group' }, [el('label', { className: 'field-label', text: 'New 6-Digit PIN' }), newIn]),
        el('div', { className: 'field-group' }, [el('label', { className: 'field-label', text: 'Confirm New PIN' }), confIn])
      ],
      actions: [
        { label: 'Cancel', className: 'btn-secondary', onClick: () => closeModal() },
        {
          label: 'Update PIN',
          className: 'btn-primary',
          onClick: async () => {
            if (!/^\d{6}$/.test(newIn.value.trim())) {
              showToast('New PIN must be 6 digits', true);
              return;
            }
            if (newIn.value.trim() !== confIn.value.trim()) {
              showToast('New PINs do not match', true);
              return;
            }
            try {
              if (isDuress) {
                showToast('Current PIN is incorrect', true);
                return;
              }
              const updated = await changePinWithCurrent(curIn.value.trim(), newIn.value.trim(), user);
              await saveUser(updated);
              closeModal();
              showToast('PIN updated');
            } catch (err) {
              showToast(err.message || 'Could not update PIN', true);
            }
          }
        }
      ]
    });
  };

  const openDuressModal = () => {
    const masterIn = el('input', { type: 'password', inputMode: 'numeric', maxLength: 6, className: 'input', placeholder: 'Confirm your real Master PIN' });
    const duressIn = el('input', { type: 'password', inputMode: 'numeric', maxLength: 6, className: 'input', placeholder: 'Different 6-digit Duress PIN' });

    showModal({
      title: 'Configure Duress PIN',
      content: [
        el('p', {
          style: 'color: var(--text-secondary); font-size: 0.9rem; margin-bottom: 12px;',
          text: 'Entering this alternate PIN on the Lock Screen opens an isolated decoy vault. Your real records remain hidden and untouched.'
        }),
        el('div', { className: 'field-group' }, [el('label', { className: 'field-label', text: 'Your Real Master PIN' }), masterIn]),
        el('div', { className: 'field-group' }, [el('label', { className: 'field-label', text: 'Duress 6-Digit PIN' }), duressIn])
      ],
      actions: [
        { label: 'Cancel', className: 'btn-secondary', onClick: () => closeModal() },
        {
          label: 'Save Duress PIN',
          className: 'btn-gold',
          onClick: async () => {
            const mp = masterIn.value.trim();
            const dp = duressIn.value.trim();
            if (!/^\d{6}$/.test(dp)) {
              showToast('Duress PIN must be 6 digits', true);
              return;
            }
            if (mp === dp) {
              showToast('Duress PIN must differ from your Master PIN', true);
              return;
            }
            const ok = !isDuress && (await unlockWithPin(mp, user));
            if (!ok) {
              showToast('Master PIN is incorrect', true);
              return;
            }
            const creds = await createDuressCredentials(dp);
            await saveUser({ ...user, ...creds });
            closeModal();
            showToast('Duress PIN configured');
            renderSettings(container, { onRestartApp });
          }
        }
      ]
    });
  };

  secCard.appendChild(
    el('div', { style: 'display:flex; gap:10px; flex-wrap:wrap; margin-bottom: 14px;' }, [
      el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: openChangePinModal }, [
        icon('lock', 16),
        'Change PIN'
      ]),
      !isDuress
        ? el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: openDuressModal }, [
            icon('shield', 16),
            user?.duressPinHash ? 'Update Duress PIN' : 'Set Duress PIN'
          ])
        : null
    ].filter(Boolean))
  );

  // Biometrics Toggle
  if (isBiometricSupported() && !isDuress) {
    const bioSwitch = el('button', {
      type: 'button',
      role: 'switch',
      className: 'switch',
      'aria-checked': String(Boolean(settings.biometricsEnabled)),
      'aria-label': 'Toggle biometric unlock'
    });
    bioSwitch.addEventListener('click', async () => {
      const next = !settings.biometricsEnabled;
      if (next) {
        const res = await triggerBiometricPrompt('Enable Biometric Unlock');
        if (!res.success && window.LifeProofNative?.isBiometricAvailable?.()) {
          showToast(res.message || 'Biometric verification cancelled', true);
          return;
        }
        const bioSlot = await createBiometricSlot();
        await saveUser({ ...user, bioSlot });
      }
      await saveSettings({ biometricsEnabled: next });
      bioSwitch.setAttribute('aria-checked', String(next));
      showToast(next ? 'Biometric unlock enabled' : 'Biometric unlock disabled');
    });
    secCard.appendChild(
      el('div', { className: 'toggle-row' }, [
        el('div', {}, [
          el('div', { style: 'font-weight:600;', text: 'Biometric Unlock' }),
          el('div', { style: 'font-size:0.84rem; color:var(--text-muted);', text: 'Use fingerprint or face unlock where supported' })
        ]),
        bioSwitch
      ])
    );
  }

  // Auto-Lock Timer
  const lockSelect = el(
    'select',
    { className: 'select', style: 'max-width: 170px;', 'aria-label': 'Auto-lock timer' },
    [1, 5, 15, 30].map((m) =>
      el('option', {
        value: String(m),
        selected: Number(settings.autoLockMinutes) === m,
        text: `${m} minute${m > 1 ? 's' : ''}`
      })
    )
  );
  lockSelect.addEventListener('change', async () => {
    await saveSettings({ autoLockMinutes: Number(lockSelect.value) });
    showToast(`Auto-lock set to ${lockSelect.value} min`);
  });
  secCard.appendChild(
    el('div', { className: 'toggle-row' }, [
      el('div', {}, [
        el('div', { style: 'font-weight:600;', text: 'Auto-Lock Inactivity Timer' }),
        el('div', { style: 'font-size:0.84rem; color:var(--text-muted);', text: 'Locks vault automatically when idle' })
      ]),
      lockSelect
    ])
  );
  page.appendChild(secCard);

  // 2. Preferences Card (Region, Theme, Sounds)
  const prefCard = el('section', { className: 'vault-card', style: 'margin-bottom: 16px;' }, [
    el('h2', { style: 'font-size:1.05rem; margin-bottom:12px;', text: 'Region & Appearance' })
  ]);

  const regionSelect = el(
    'select',
    { className: 'select', style: 'max-width: 220px;', 'aria-label': 'Emergency region' },
    REGIONS.map((r) =>
      el('option', {
        value: r.code,
        selected: settings.region === r.code,
        text: r.label
      })
    )
  );
  regionSelect.addEventListener('change', async () => {
    const found = REGIONS.find((r) => r.code === regionSelect.value) || REGIONS[0];
    await saveSettings({ region: found.code, emergencyNumber: found.number });
    showToast(`Emergency number set to ${found.number}`);
  });

  prefCard.appendChild(
    el('div', { className: 'toggle-row' }, [
      el('div', {}, [
        el('div', { style: 'font-weight:600;', text: 'Region & Emergency Number' }),
        el('div', { style: 'font-size:0.84rem; color:var(--text-muted);', text: 'Used in Emergency Mode and Lock Screen' })
      ]),
      regionSelect
    ])
  );

  const themeSwitch = el('button', {
    type: 'button',
    role: 'switch',
    className: 'switch',
    'aria-checked': String(settings.theme === 'light'),
    'aria-label': 'Toggle light theme'
  });
  themeSwitch.addEventListener('click', async () => {
    const next = settings.theme === 'light' ? 'dark' : 'light';
    settings.theme = next;
    document.documentElement.setAttribute('data-theme', next);
    await saveSettings({ theme: next });
    themeSwitch.setAttribute('aria-checked', String(next === 'light'));
  });
  prefCard.appendChild(
    el('div', { className: 'toggle-row' }, [
      el('div', {}, [
        el('div', { style: 'font-weight:600;', text: 'Light Appearance' }),
        el('div', { style: 'font-size:0.84rem; color:var(--text-muted);', text: 'Default is Luxury Dark Charcoal' })
      ]),
      themeSwitch
    ])
  );

  const soundSwitch = el('button', {
    type: 'button',
    role: 'switch',
    className: 'switch',
    'aria-checked': String(Boolean(settings.soundEffects)),
    'aria-label': 'Toggle soft chime feedback'
  });
  soundSwitch.addEventListener('click', async () => {
    const next = !settings.soundEffects;
    settings.soundEffects = next;
    setSoundEnabled(next);
    await saveSettings({ soundEffects: next });
    soundSwitch.setAttribute('aria-checked', String(next));
  });
  prefCard.appendChild(
    el('div', { className: 'toggle-row' }, [
      el('div', {}, [
        el('div', { style: 'font-weight:600;', text: 'Soft Audio Feedback' }),
        el('div', { style: 'font-size:0.84rem; color:var(--text-muted);', text: 'Subtle keypad & unlock tones (off by default)' })
      ]),
      soundSwitch
    ])
  );
  page.appendChild(prefCard);

  // 3. Backups & Local Storage
  const backupCard = el('section', { className: 'vault-card', style: 'margin-bottom: 16px;' }, [
    el('h2', { style: 'font-size:1.05rem; margin-bottom:6px;', text: 'Encrypted Backups & Data' }),
    el('p', {
      style: 'color: var(--text-secondary); font-size:0.88rem; margin-bottom:14px;',
      text: `Persistent Storage: ${storage.persisted ? 'Granted' : 'Standard'} • Used: ${Math.max(1, Math.round((storage.usageBytes || 0) / 1024))} KB`
    }),
    el('div', { style: 'display:flex; gap:10px; flex-wrap:wrap;' }, [
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-gold btn-sm',
          onClick: () => openEncryptedBackupModal(() => renderSettings(container, { onRestartApp }))
        },
        [icon('download', 16), 'Export Encrypted (.lifeproof)']
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => triggerEncryptedRestoreFlow(() => renderSettings(container, { onRestartApp }))
        },
        [icon('upload', 16), 'Restore Encrypted Backup']
      ),
      el(
        'button',
        { type: 'button', className: 'btn btn-secondary btn-sm', onClick: exportJsonBackup },
        'Export JSON'
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => importJsonBackup(() => renderSettings(container, { onRestartApp }))
        },
        'Import JSON'
      ),
      !storage.persisted
        ? el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: async () => {
                const granted = await requestPersistentStorage();
                showToast(granted ? 'Persistent storage enabled' : 'Browser retained standard storage policy');
                renderSettings(container, { onRestartApp });
              }
            },
            'Request Persistent Storage'
          )
        : null
    ].filter(Boolean))
  ]);
  page.appendChild(backupCard);

  // 4. About & Privacy (Paid / Unlocked state, NO "free" wording, NO checkout)
  page.appendChild(
    el('section', { className: 'vault-card vault-card-gold', style: 'margin-bottom: 16px;' }, [
      el('div', { className: 'section-header', style: 'margin-bottom:8px;' }, [
        el('h2', { style: 'font-size:1.05rem;', text: 'About LifeProof' }),
        el('span', { className: 'badge badge-gold', text: 'Purchased / Unlocked' })
      ]),
      el('p', {
        style: 'font-weight:600; margin-bottom:6px;',
        text: 'Your data never leaves this device.'
      }),
      el('p', {
        style: 'color: var(--text-secondary); font-size:0.9rem; margin-bottom:10px;',
        text: 'One-time Google Play edition ($19.99). Every vault feature is unlocked from launch. No ads. No subscription. No analytics or tracking.'
      }),
      el('p', {
        style: 'color: var(--text-muted); font-size:0.84rem;',
        text: 'Language: English • Offline Architecture: IndexedDB + Web Crypto API (PBKDF2 & AES-256-GCM).'
      })
    ])
  );

  // 5. Danger Zone: Delete All Data (Double Confirmation)
  page.appendChild(
    el('section', { className: 'vault-card vault-card-red' }, [
      el('h2', { style: 'font-size:1.05rem; margin-bottom:6px;', text: 'Erase Local Vault' }),
      el('p', {
        style: 'color: var(--text-secondary); font-size:0.88rem; margin-bottom:14px;',
        text: 'Permanently delete your Emergency Card, documents, PIN, and all local IndexedDB records from this device.'
      }),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-danger',
          onClick: async () => {
            const first = await confirmDialog({
              title: 'Delete Everything?',
              message: 'This will permanently erase all emergency cards, documents, and encryption keys on this device.',
              confirmLabel: 'Continue',
              danger: true
            });
            if (!first) return;
            const second = await confirmDialog({
              title: 'Final Confirmation',
              message: 'This action cannot be undone unless you saved an encrypted backup.',
              confirmLabel: 'Erase Vault Permanently',
              danger: true,
              requireWord: 'DELETE'
            });
            if (!second) return;
            lockVaultSession();
            await clearAllStores();
            showToast('All local vault data erased');
            onRestartApp?.();
          }
        },
        [icon('trash', 18), 'Delete All Data']
      )
    ])
  );
}
