// IndexedDB Schema v1, Migrations, Encrypted Store Access, and Duress Isolation

import { encryptJson, decryptJson, encryptBytes, decryptBytes, isVaultUnlocked } from './crypto.js';

const DB_NAME = 'lifeproof_vault_db';
const DB_VERSION = 1;

const STORES = [
  'users',
  'profiles',
  'emergencyCards',
  'documents',
  'passwords',
  'emergencyPlans',
  'homePlans',
  'reminders',
  'activityLog',
  'messages',
  'drills',
  'checklistProgress',
  'settings',
  'decoyCards',
  'decoyDocuments'
];

let dbInstance = null;
let isDuressSession = false;

export function setDuressSession(flag) {
  isDuressSession = Boolean(flag);
}

export function getDuressSession() {
  return isDuressSession;
}

export function openDb() {
  if (dbInstance) return Promise.resolve(dbInstance);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
      }
    };
    req.onsuccess = () => {
      dbInstance = req.result;
      resolve(dbInstance);
    };
    req.onerror = () => reject(req.error);
  });
}

function runTx(storeName, mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

export function rawGet(storeName, id) {
  return runTx(storeName, 'readonly', (s) => s.get(id));
}

export function rawPut(storeName, value) {
  return runTx(storeName, 'readwrite', (s) => s.put(value));
}

export function rawGetAll(storeName) {
  return runTx(storeName, 'readonly', (s) => s.getAll());
}

export function rawDelete(storeName, id) {
  return runTx(storeName, 'readwrite', (s) => s.delete(id));
}

export async function clearAllStores() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    for (const s of STORES) {
      tx.objectStore(s).clear();
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Best-effort only
  }
  return false;
}

export async function getStorageStatus() {
  let persisted = false;
  let usageBytes = 0;
  let quotaBytes = 0;
  try {
    if (navigator.storage?.persisted) {
      persisted = await navigator.storage.persisted();
    }
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage || 0;
      quotaBytes = est.quota || 0;
    }
  } catch {
    // Ignore
  }
  return { persisted, usageBytes, quotaBytes };
}

// User & Settings Helpers
export async function getUser() {
  return rawGet('users', 'primary');
}

export async function saveUser(user) {
  return rawPut('users', { ...user, id: 'primary' });
}

export const DEFAULT_SETTINGS = {
  id: 'app_settings',
  region: 'US',
  emergencyNumber: '911',
  theme: 'dark',
  autoLockMinutes: 5,
  biometricsEnabled: false,
  soundEffects: false,
  lastBackupAt: null,
  onboardingCompleted: false,
  publicEmergencyFields: {
    fullName: true,
    bloodGroup: true,
    allergies: true,
    medications: true,
    primaryContact: true,
    medicalConditions: false,
    doctor: false
  }
};

export async function getSettings() {
  const saved = await rawGet('settings', 'app_settings');
  return {
    ...DEFAULT_SETTINGS,
    ...(saved || {}),
    publicEmergencyFields: {
      ...DEFAULT_SETTINGS.publicEmergencyFields,
      ...(saved?.publicEmergencyFields || {})
    }
  };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const next = { ...current, ...partial, id: 'app_settings' };
  await rawPut('settings', next);
  return next;
}

// Public Unencrypted Lock-Screen Emergency Snapshot (strictly user-chosen fields only)
export async function getPublicEmergencyInfo() {
  return (await rawGet('settings', 'public_emergency_info')) || null;
}

export async function syncPublicEmergencyInfo(card, settings) {
  if (!card) return;
  const fields = settings?.publicEmergencyFields || DEFAULT_SETTINGS.publicEmergencyFields;
  const contacts = Array.isArray(card.emergencyContacts) ? card.emergencyContacts : [];
  const primaryContact = contacts.find((c) => c.isPrimary) || contacts[0] || null;

  const snapshot = {
    id: 'public_emergency_info',
    updatedAt: new Date().toISOString(),
    fullName: fields.fullName ? card.fullName || '' : '',
    bloodGroup: fields.bloodGroup ? card.bloodGroup || '' : '',
    allergies: fields.allergies ? card.allergies || '' : '',
    medications: fields.medications ? card.medications || '' : '',
    medicalConditions: fields.medicalConditions ? card.medicalConditions || '' : '',
    doctorName: fields.doctor ? card.doctorName || '' : '',
    doctorPhone: fields.doctor ? card.doctorPhone || '' : '',
    primaryContact: fields.primaryContact && primaryContact ? primaryContact : null
  };
  await rawPut('settings', snapshot);
  return snapshot;
}

// Emergency Cards (encrypted at rest when unlocked; isolated decoy store under duress)
export async function getPrimaryEmergencyCard() {
  if (isDuressSession) {
    const decoy = await rawGet('decoyCards', 'primary_card');
    return (
      decoy || {
        id: 'primary_card',
        fullName: 'Vault User',
        bloodGroup: '',
        allergies: '',
        medicalConditions: '',
        medications: '',
        doctorName: '',
        doctorPhone: '',
        insuranceProvider: '',
        insuranceNumber: '',
        homeAddress: '',
        emergencyContacts: [],
        notes: ''
      }
    );
  }
  const record = await rawGet('emergencyCards', 'primary_card');
  if (!record) return null;
  if (record.encryptedPayload && isVaultUnlocked()) {
    return await decryptJson(record.encryptedPayload);
  }
  return record.plainFallback || null;
}

export async function savePrimaryEmergencyCard(card) {
  const now = new Date().toISOString();
  const fullCard = {
    ...card,
    id: 'primary_card',
    updatedAt: now,
    createdAt: card.createdAt || now
  };
  if (isDuressSession) {
    await rawPut('decoyCards', fullCard);
    return fullCard;
  }
  if (!isVaultUnlocked()) throw new Error('Vault is locked');
  const encryptedPayload = await encryptJson(fullCard);
  await rawPut('emergencyCards', {
    id: 'primary_card',
    encryptedPayload,
    updatedAt: now
  });
  const settings = await getSettings();
  await syncPublicEmergencyInfo(fullCard, settings);
  await logActivity('Updated Emergency Card', 'primary_card');
  return fullCard;
}

// Family Vault Documents (metadata + file blobs AES-GCM encrypted)
export async function getAllDocuments() {
  if (isDuressSession) {
    return (await rawGetAll('decoyDocuments')) || [];
  }
  if (!isVaultUnlocked()) return [];
  const rows = await rawGetAll('documents');
  const out = [];
  for (const row of rows) {
    try {
      const meta = row.encryptedMeta ? await decryptJson(row.encryptedMeta) : row;
      out.push({ ...meta, hasAttachment: Boolean(row.encryptedBlob) });
    } catch {
      // Skip unreadable record
    }
  }
  return out.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function getDocumentAttachment(docId) {
  if (isDuressSession) {
    const row = await rawGet('decoyDocuments', docId);
    return row?.fileBytes ? new Uint8Array(row.fileBytes) : null;
  }
  const row = await rawGet('documents', docId);
  if (!row?.encryptedBlob) return null;
  return decryptBytes(row.encryptedBlob);
}

export async function saveDocument(docMeta, fileUint8 = null) {
  const now = new Date().toISOString();
  const id = docMeta.id || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const cleanMeta = {
    id,
    title: docMeta.title || 'Untitled Document',
    category: docMeta.category || 'Other',
    description: docMeta.description || '',
    expiryDate: docMeta.expiryDate || '',
    tags: Array.isArray(docMeta.tags) ? docMeta.tags : [],
    fileName: docMeta.fileName || '',
    fileType: docMeta.fileType || '',
    fileSize: docMeta.fileSize || 0,
    createdAt: docMeta.createdAt || now,
    updatedAt: now
  };

  if (isDuressSession) {
    const existing = await rawGet('decoyDocuments', id);
    await rawPut('decoyDocuments', {
      ...cleanMeta,
      hasAttachment: Boolean(fileUint8 || existing?.fileBytes),
      fileBytes: fileUint8 ? Array.from(fileUint8) : existing?.fileBytes || null
    });
    return cleanMeta;
  }

  if (!isVaultUnlocked()) throw new Error('Vault is locked');
  const existing = await rawGet('documents', id);
  const encryptedMeta = await encryptJson(cleanMeta);
  const encryptedBlob = fileUint8
    ? await encryptBytes(fileUint8)
    : existing?.encryptedBlob || null;

  await rawPut('documents', {
    id,
    encryptedMeta,
    encryptedBlob,
    updatedAt: now
  });
  await logActivity(docMeta.id ? `Updated "${cleanMeta.title}"` : `Added "${cleanMeta.title}"`, id);
  return { ...cleanMeta, hasAttachment: Boolean(encryptedBlob) };
}

export async function deleteDocument(docId, title = 'Document') {
  if (isDuressSession) {
    await rawDelete('decoyDocuments', docId);
    return;
  }
  await rawDelete('documents', docId);
  await logActivity(`Deleted "${title}"`, docId);
}

// Activity Log
export async function logActivity(action, itemId = '') {
  if (isDuressSession) return;
  const entry = {
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    action,
    itemId,
    timestamp: new Date().toISOString()
  };
  await rawPut('activityLog', entry);
}

export async function getRecentActivity(limit = 6) {
  if (isDuressSession) return [];
  const all = await rawGetAll('activityLog');
  return all
    .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
    .slice(0, limit);
}
