// Encrypted Backup (.lifeproof) & JSON Export/Import

import {
  getPrimaryEmergencyCard,
  savePrimaryEmergencyCard,
  getAllDocuments,
  getDocumentAttachment,
  saveDocument,
  getSettings,
  saveSettings,
  logActivity
} from './db.js';
import { encryptBackupPayload, decryptBackupPayload } from './crypto.js';
import {
  el,
  showModal,
  closeModal,
  showToast,
  exportDownloadFile,
  uint8ToBase64,
  base64ToUint8,
  confirmDialog
} from './ui.js';

export function openEncryptedBackupModal(onComplete = null) {
  const passInput = el('input', {
    type: 'password',
    className: 'input',
    placeholder: 'Minimum 6 characters',
    autocomplete: 'new-password'
  });
  const confirmInput = el('input', {
    type: 'password',
    className: 'input',
    placeholder: 'Re-enter passphrase',
    autocomplete: 'new-password'
  });

  const body = el('div', {}, [
    el('p', {
      style: 'color: var(--text-secondary); margin-bottom: 14px; font-size: 0.94rem;',
      text: 'Your backup file is encrypted on this device with AES-256-GCM before saving. Store it safely alongside your recovery phrase.'
    }),
    el('div', { className: 'field-group' }, [
      el('label', { className: 'field-label', text: 'Backup passphrase' }),
      passInput
    ]),
    el('div', { className: 'field-group' }, [
      el('label', { className: 'field-label', text: 'Confirm passphrase' }),
      confirmInput
    ])
  ]);

  showModal({
    title: 'Export Encrypted Backup',
    content: body,
    actions: [
      { label: 'Cancel', className: 'btn-secondary', onClick: () => closeModal() },
      {
        label: 'Encrypt & Save',
        className: 'btn-gold',
        onClick: async () => {
          const pass = passInput.value;
          if (!pass || pass.length < 6) {
            showToast('Passphrase must be at least 6 characters', true);
            return;
          }
          if (pass !== confirmInput.value) {
            showToast('Passphrases do not match', true);
            return;
          }
          try {
            const card = await getPrimaryEmergencyCard();
            const docs = await getAllDocuments();
            const fullDocs = [];
            for (const d of docs) {
              let attachmentB64 = null;
              if (d.hasAttachment) {
                const bytes = await getDocumentAttachment(d.id);
                if (bytes) attachmentB64 = uint8ToBase64(bytes);
              }
              fullDocs.push({ ...d, attachmentB64 });
            }
            const settings = await getSettings();
            const envelope = await encryptBackupPayload(
              {
                schemaVersion: 1,
                exportedAt: new Date().toISOString(),
                card,
                documents: fullDocs,
                preferences: {
                  region: settings.region,
                  emergencyNumber: settings.emergencyNumber,
                  publicEmergencyFields: settings.publicEmergencyFields
                }
              },
              pass
            );
            const stamp = new Date().toISOString().slice(0, 10);
            await exportDownloadFile(
              `LifeProof-Backup-${stamp}.lifeproof`,
              'application/json',
              JSON.stringify(envelope, null, 2)
            );
            await saveSettings({ lastBackupAt: new Date().toISOString() });
            await logActivity('Exported encrypted backup', 'backup');
            closeModal();
            showToast('Encrypted backup saved');
            onComplete?.();
          } catch (err) {
            showToast(err.message || 'Backup export failed', true);
          }
        }
      }
    ]
  });
}

export function triggerEncryptedRestoreFlow(onComplete = null) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.lifeproof,.json,application/json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const envelope = JSON.parse(text);
      if (envelope.format !== 'lifeproof-encrypted-backup') {
        showToast('Please select a valid .lifeproof encrypted backup file', true);
        return;
      }

      const passInput = el('input', {
        type: 'password',
        className: 'input',
        placeholder: 'Enter backup passphrase'
      });

      showModal({
        title: 'Restore Encrypted Backup',
        content: [
          el('p', {
            style: 'color: var(--text-secondary); margin-bottom: 14px; font-size: 0.94rem;',
            text: `File: ${file.name}. Enter the passphrase used when this backup was created.`
          }),
          el('div', { className: 'field-group' }, [
            el('label', { className: 'field-label', text: 'Backup passphrase' }),
            passInput
          ])
        ],
        actions: [
          { label: 'Cancel', className: 'btn-secondary', onClick: () => closeModal() },
          {
            label: 'Decrypt & Restore',
            className: 'btn-primary',
            onClick: async () => {
              try {
                const payload = await decryptBackupPayload(envelope, passInput.value);
                if (payload.card) {
                  await savePrimaryEmergencyCard(payload.card);
                }
                if (Array.isArray(payload.documents)) {
                  for (const doc of payload.documents) {
                    const bytes = doc.attachmentB64 ? base64ToUint8(doc.attachmentB64) : null;
                    const { attachmentB64, ...meta } = doc;
                    await saveDocument(meta, bytes);
                  }
                }
                if (payload.preferences) {
                  await saveSettings(payload.preferences);
                }
                await saveSettings({ lastBackupAt: new Date().toISOString() });
                await logActivity('Restored encrypted backup', 'backup');
                closeModal();
                showToast('Vault restored from encrypted backup');
                onComplete?.();
              } catch {
                showToast('Incorrect passphrase or corrupted backup file', true);
              }
            }
          }
        ]
      });
    } catch {
      showToast('Could not read backup file', true);
    }
  };
  input.click();
}

export async function exportJsonBackup() {
  const ok = await confirmDialog({
    title: 'Export Unencrypted JSON?',
    message:
      'JSON backups are readable as plain text by anyone who opens the file. Prefer Encrypted Backup (.lifeproof) whenever possible.',
    confirmLabel: 'Export JSON'
  });
  if (!ok) return;

  const card = await getPrimaryEmergencyCard();
  const docs = await getAllDocuments();
  const settings = await getSettings();
  const payload = {
    format: 'lifeproof-plain-json',
    version: 1,
    exportedAt: new Date().toISOString(),
    card,
    documents: docs,
    preferences: {
      region: settings.region,
      emergencyNumber: settings.emergencyNumber
    }
  };
  const stamp = new Date().toISOString().slice(0, 10);
  await exportDownloadFile(
    `LifeProof-Data-${stamp}.json`,
    'application/json',
    JSON.stringify(payload, null, 2)
  );
  await saveSettings({ lastBackupAt: new Date().toISOString() });
}

export function importJsonBackup(onComplete = null) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || (!data.card && !Array.isArray(data.documents))) {
        showToast('Invalid JSON backup structure', true);
        return;
      }
      if (data.card) await savePrimaryEmergencyCard(data.card);
      if (Array.isArray(data.documents)) {
        for (const d of data.documents) {
          await saveDocument(d, null);
        }
      }
      showToast('JSON data imported');
      onComplete?.();
    } catch {
      showToast('Unable to parse JSON file', true);
    }
  };
  input.click();
}
