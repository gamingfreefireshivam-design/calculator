// Web Crypto API: PBKDF2-SHA256 Key Derivation, AES-GCM Encryption, Master Key Wrapping, and 12-Word Recovery Phrase

import { uint8ToBase64, base64ToUint8 } from './ui.js';

const PBKDF2_ITERATIONS = 210000;

// Curated 256-word unambiguous English recovery wordlist (offline, zero network)
export const WORDLIST = [
  'anchor', 'apple', 'apron', 'arch', 'arrow', 'atlas', 'atom', 'autumn',
  'badge', 'bamboo', 'bank', 'barrel', 'basin', 'beacon', 'beam', 'bear',
  'bench', 'berry', 'birch', 'blade', 'blanket', 'blaze', 'bloom', 'board',
  'boat', 'bolt', 'border', 'bottle', 'boulder', 'branch', 'brass', 'brave',
  'bread', 'breeze', 'brick', 'bridge', 'bright', 'brook', 'brush', 'bucket',
  'cabin', 'cable', 'cactus', 'calm', 'camel', 'camera', 'camp', 'canal',
  'candle', 'cannon', 'canoe', 'canvas', 'canyon', 'cape', 'carbon', 'card',
  'cargo', 'carpet', 'castle', 'cedar', 'cellar', 'center', 'chain', 'chair',
  'chalk', 'champ', 'chapter', 'chart', 'chase', 'cherry', 'chest', 'chief',
  'chime', 'circle', 'citadel', 'clay', 'clean', 'clear', 'cliff', 'climb',
  'clock', 'cloud', 'clover', 'coach', 'coast', 'cobalt', 'coffee', 'coin',
  'collar', 'column', 'comet', 'compass', 'copper', 'coral', 'core', 'corner',
  'cotton', 'courage', 'cover', 'cradle', 'craft', 'crane', 'creek', 'crest',
  'cricket', 'crown', 'crystal', 'cupboard', 'current', 'curtain', 'custom', 'cypress',
  'dagger', 'daisy', 'dance', 'dawn', 'deck', 'delta', 'desert', 'dial',
  'diamond', 'diary', 'diesel', 'diner', 'dock', 'dolphin', 'dome', 'door',
  'double', 'dove', 'dragon', 'drawer', 'drift', 'drill', 'drum', 'dune',
  'eagle', 'earth', 'east', 'echo', 'edge', 'effort', 'elbow', 'elder',
  'ember', 'emerald', 'empire', 'engine', 'entry', 'epoch', 'equal', 'escape',
  'estate', 'evening', 'ever', 'exact', 'fable', 'fabric', 'factor', 'falcon',
  'family', 'fathom', 'feather', 'fence', 'fern', 'ferry', 'fiber', 'field',
  'figure', 'filter', 'finger', 'fir', 'flame', 'flash', 'fleet', 'flint',
  'float', 'floor', 'flour', 'flower', 'flute', 'focus', 'fog', 'forest',
  'forge', 'fork', 'fort', 'fossil', 'fountain', 'frame', 'frost', 'fruit',
  'fuel', 'future', 'gable', 'galaxy', 'garden', 'garlic', 'garnet', 'gate',
  'gather', 'gauge', 'gazelle', 'gear', 'gem', 'gentle', 'geyser', 'giant',
  'ginger', 'glacier', 'glade', 'glass', 'gleam', 'glide', 'globe', 'glove',
  'glow', 'gold', 'grain', 'granite', 'grape', 'graph', 'gravel', 'gravity',
  'green', 'grid', 'griffin', 'groove', 'ground', 'grove', 'guard', 'guide',
  'guitar', 'gull', 'hammer', 'harbor', 'harp', 'harvest', 'haven', 'hawk',
  'hazel', 'health', 'hearth', 'heather', 'helmet', 'heron', 'hidden', 'hill',
  'hinge', 'hollow', 'home', 'honey', 'honor', 'hood', 'horizon', 'horn'
];

let activeMasterKey = null;

export function isVaultUnlocked() {
  return activeMasterKey !== null;
}

export function lockVaultSession() {
  activeMasterKey = null;
}

export function randomBytes(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

export function generateRecoveryPhrase() {
  const rand = new Uint32Array(12);
  crypto.getRandomValues(rand);
  const words = [];
  for (let i = 0; i < 12; i++) {
    words.push(WORDLIST[rand[i] % WORDLIST.length]);
  }
  return words;
}

export function normalizePhrase(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

async function importPbkdf2Key(secret) {
  const enc = new TextEncoder();
  return crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, [
    'deriveKey',
    'deriveBits'
  ]);
}

async function deriveAesKey(secret, saltBytes, usages = ['encrypt', 'decrypt']) {
  const baseKey = await importPbkdf2Key(secret);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export async function hashSecret(secret, saltBytes) {
  const baseKey = await importPbkdf2Key(secret);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    baseKey,
    256
  );
  return uint8ToBase64(new Uint8Array(bits));
}

async function wrapMasterKey(rawMasterBytes, wrappingKey) {
  const iv = randomBytes(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    wrappingKey,
    rawMasterBytes
  );
  return {
    iv: uint8ToBase64(iv),
    ciphertext: uint8ToBase64(new Uint8Array(ciphertext))
  };
}

async function unwrapMasterKey(wrappedObj, wrappingKey) {
  const iv = base64ToUint8(wrappedObj.iv);
  const data = base64ToUint8(wrappedObj.ciphertext);
  const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, wrappingKey, data);
  return new Uint8Array(raw);
}

async function importMasterKeyFromRaw(rawBytes) {
  return crypto.subtle.importKey('raw', rawBytes, { name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt'
  ]);
}

export async function createVaultKeySlots(pin, recoveryWords) {
  const rawMaster = randomBytes(32);
  const phrase = normalizePhrase(recoveryWords.join(' '));

  const pinSalt = randomBytes(16);
  const phraseSalt = randomBytes(16);
  const verifierSalt = randomBytes(16);

  const pinWrapKey = await deriveAesKey(pin, pinSalt);
  const phraseWrapKey = await deriveAesKey(phrase, phraseSalt);

  const wrappedByPin = await wrapMasterKey(rawMaster, pinWrapKey);
  const wrappedByPhrase = await wrapMasterKey(rawMaster, phraseWrapKey);

  const pinHash = await hashSecret(`pin:${pin}`, pinSalt);
  const phraseVerifier = await hashSecret(`phrase:${phrase}`, verifierSalt);

  activeMasterKey = await importMasterKeyFromRaw(rawMaster);
  rawMaster.fill(0);

  return {
    pinSalt: uint8ToBase64(pinSalt),
    pinHash,
    wrappedByPin,
    phraseSalt: uint8ToBase64(phraseSalt),
    wrappedByPhrase,
    verifierSalt: uint8ToBase64(verifierSalt),
    phraseVerifier
  };
}

export async function unlockWithPin(pin, userRecord) {
  if (!userRecord?.pinSalt || !userRecord?.wrappedByPin) return false;
  const pinSalt = base64ToUint8(userRecord.pinSalt);
  const candidateHash = await hashSecret(`pin:${pin}`, pinSalt);
  if (candidateHash !== userRecord.pinHash) {
    return false;
  }
  const pinWrapKey = await deriveAesKey(pin, pinSalt);
  const rawMaster = await unwrapMasterKey(userRecord.wrappedByPin, pinWrapKey);
  activeMasterKey = await importMasterKeyFromRaw(rawMaster);
  rawMaster.fill(0);
  return true;
}

export async function verifyDuressPin(pin, userRecord) {
  if (!userRecord?.duressPinHash || !userRecord?.duressSalt) return false;
  const salt = base64ToUint8(userRecord.duressSalt);
  const hash = await hashSecret(`duress:${pin}`, salt);
  return hash === userRecord.duressPinHash;
}

export async function createDuressCredentials(pin) {
  const salt = randomBytes(16);
  const hash = await hashSecret(`duress:${pin}`, salt);
  return {
    duressSalt: uint8ToBase64(salt),
    duressPinHash: hash
  };
}

export async function changePinWithCurrent(currentPin, newPin, userRecord) {
  const ok = await unlockWithPin(currentPin, userRecord);
  if (!ok) {
    throw new Error('Current PIN is incorrect');
  }
  const rawMaster = new Uint8Array(await crypto.subtle.exportKey('raw', activeMasterKey));
  const newSalt = randomBytes(16);
  const newWrapKey = await deriveAesKey(newPin, newSalt);
  const wrappedByPin = await wrapMasterKey(rawMaster, newWrapKey);
  const pinHash = await hashSecret(`pin:${newPin}`, newSalt);
  rawMaster.fill(0);
  return {
    ...userRecord,
    pinSalt: uint8ToBase64(newSalt),
    pinHash,
    wrappedByPin
  };
}

export async function recoverWithPhraseAndSetPin(phraseInput, newPin, userRecord) {
  const normalized = normalizePhrase(phraseInput);
  const verifierSalt = base64ToUint8(userRecord.verifierSalt);
  const expected = await hashSecret(`phrase:${normalized}`, verifierSalt);
  if (expected !== userRecord.phraseVerifier) {
    throw new Error('Recovery phrase does not match this vault');
  }
  const phraseSalt = base64ToUint8(userRecord.phraseSalt);
  const phraseWrapKey = await deriveAesKey(normalized, phraseSalt);
  const rawMaster = await unwrapMasterKey(userRecord.wrappedByPhrase, phraseWrapKey);

  const newPinSalt = randomBytes(16);
  const newPinWrapKey = await deriveAesKey(newPin, newPinSalt);
  const wrappedByPin = await wrapMasterKey(rawMaster, newPinWrapKey);
  const pinHash = await hashSecret(`pin:${newPin}`, newPinSalt);

  activeMasterKey = await importMasterKeyFromRaw(rawMaster);
  rawMaster.fill(0);

  return {
    ...userRecord,
    pinSalt: uint8ToBase64(newPinSalt),
    pinHash,
    wrappedByPin
  };
}

export async function createBiometricSlot() {
  if (!activeMasterKey) throw new Error('Vault must be unlocked first');
  const rawMaster = new Uint8Array(await crypto.subtle.exportKey('raw', activeMasterKey));
  const bioSecretBytes = randomBytes(32);
  const bioKey = await crypto.subtle.importKey(
    'raw',
    bioSecretBytes,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const wrappedByBio = await wrapMasterKey(rawMaster, bioKey);
  rawMaster.fill(0);
  return {
    bioKeyMaterial: uint8ToBase64(bioSecretBytes),
    wrappedByBio
  };
}

export async function unlockWithBiometricSlot(bioSlot) {
  if (!bioSlot?.bioKeyMaterial || !bioSlot?.wrappedByBio) return false;
  const bioSecretBytes = base64ToUint8(bioSlot.bioKeyMaterial);
  const bioKey = await crypto.subtle.importKey(
    'raw',
    bioSecretBytes,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const rawMaster = await unwrapMasterKey(bioSlot.wrappedByBio, bioKey);
  activeMasterKey = await importMasterKeyFromRaw(rawMaster);
  rawMaster.fill(0);
  return true;
}

export async function encryptJson(payload) {
  if (!activeMasterKey) throw new Error('Vault is locked');
  const iv = randomBytes(12);
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, activeMasterKey, bytes);
  return {
    v: 1,
    iv: uint8ToBase64(iv),
    data: uint8ToBase64(new Uint8Array(cipher))
  };
}

export async function decryptJson(envelope) {
  if (!envelope) return null;
  if (!envelope.iv || !envelope.data) return envelope;
  if (!activeMasterKey) throw new Error('Vault is locked');
  const iv = base64ToUint8(envelope.iv);
  const cipher = base64ToUint8(envelope.data);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, activeMasterKey, cipher);
  return JSON.parse(new TextDecoder().decode(plain));
}

export async function encryptBytes(uint8Array) {
  if (!activeMasterKey) throw new Error('Vault is locked');
  const iv = randomBytes(12);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, activeMasterKey, uint8Array);
  return {
    v: 1,
    iv: uint8ToBase64(iv),
    data: uint8ToBase64(new Uint8Array(cipher))
  };
}

export async function decryptBytes(envelope) {
  if (!envelope?.iv || !envelope?.data) return null;
  if (!activeMasterKey) throw new Error('Vault is locked');
  const iv = base64ToUint8(envelope.iv);
  const cipher = base64ToUint8(envelope.data);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, activeMasterKey, cipher);
  return new Uint8Array(plain);
}

export async function encryptBackupPayload(dataObj, passphrase) {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters');
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveAesKey(passphrase, salt, ['encrypt']);
  const plainBytes = new TextEncoder().encode(JSON.stringify(dataObj));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
  return {
    format: 'lifeproof-encrypted-backup',
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: uint8ToBase64(salt),
    iv: uint8ToBase64(iv),
    ciphertext: uint8ToBase64(new Uint8Array(cipher)),
    exportedAt: new Date().toISOString()
  };
}

export async function decryptBackupPayload(envelope, passphrase) {
  if (envelope?.format !== 'lifeproof-encrypted-backup') {
    throw new Error('Invalid LifeProof backup file format');
  }
  const salt = base64ToUint8(envelope.salt);
  const iv = base64ToUint8(envelope.iv);
  const cipher = base64ToUint8(envelope.ciphertext);
  const key = await deriveAesKey(passphrase, salt, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return JSON.parse(new TextDecoder().decode(plain));
}
