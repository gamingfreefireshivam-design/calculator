// Splash, 4-Screen Onboarding, PIN Creation, 12-Word Recovery Phrase, Quick Card, Lock Screen, and Recovery Flow

import {
  getUser,
  saveUser,
  getSettings,
  saveSettings,
  getPublicEmergencyInfo,
  savePrimaryEmergencyCard,
  setDuressSession,
  requestPersistentStorage,
  logActivity
} from './db.js';
import {
  generateRecoveryPhrase,
  createVaultKeySlots,
  unlockWithPin,
  verifyDuressPin,
  recoverWithPhraseAndSetPin,
  unlockWithBiometricSlot,
  createBiometricSlot,
  WORDLIST
} from './crypto.js';
import {
  el,
  clear,
  icon,
  showModal,
  closeModal,
  showToast,
  vibrate,
  playSoftTone,
  dialPhone,
  printNode
} from './ui.js';
import { replaceRoute } from './router.js';

export function isBiometricSupported() {
  if (window.LifeProofNative?.isBiometricAvailable) {
    try {
      return Boolean(window.LifeProofNative.isBiometricAvailable());
    } catch {
      return false;
    }
  }
  return Boolean(window.PublicKeyCredential);
}

export function triggerBiometricPrompt(title = 'Unlock LifeProof') {
  return new Promise((resolve) => {
    if (window.LifeProofNative?.authenticateBiometric) {
      window.__onAndroidBiometricResult = (success, msg) => {
        window.__onAndroidBiometricResult = null;
        resolve({ success: Boolean(success), message: msg || '' });
      };
      window.LifeProofNative.authenticateBiometric(title, 'Verify biometrics to unlock vault');
      return;
    }
    // WebAuthn fallback where platform authenticator is enrolled
    resolve({ success: false, message: 'Use your 6-digit PIN' });
  });
}

function buildKeypad({ onDigit, onBackspace, showBio = false, onBio = null }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', showBio ? 'BIO' : '', '0', 'DEL'];
  const grid = el('div', { className: 'keypad', role: 'group', 'aria-label': 'PIN keypad' });

  for (const k of keys) {
    if (k === '') {
      grid.appendChild(el('div'));
      continue;
    }
    if (k === 'BIO') {
      grid.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'key-btn key-btn-muted',
            'aria-label': 'Unlock with biometrics',
            onClick: () => {
              vibrate(10);
              onBio?.();
            }
          },
          icon('fingerprint', 24)
        )
      );
      continue;
    }
    if (k === 'DEL') {
      grid.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'key-btn key-btn-muted',
            'aria-label': 'Delete digit',
            onClick: () => {
              vibrate(8);
              onBackspace();
            }
          },
          icon('backspace', 22)
        )
      );
      continue;
    }
    grid.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'key-btn',
          text: k,
          onClick: () => {
            vibrate(10);
            playSoftTone('tap');
            onDigit(k);
          }
        }
      )
    );
  }
  return grid;
}

function renderPinDots(length, isError = false) {
  const row = el('div', { className: 'pin-dots', 'aria-label': `${length} of 6 digits entered` });
  for (let i = 0; i < 6; i++) {
    row.appendChild(
      el('span', {
        className: `pin-dot${i < length ? ' filled' : ''}${isError ? ' error' : ''}`
      })
    );
  }
  return row;
}

// 1. Splash (~2 seconds)
export function renderSplash(container, onDone) {
  clear(container);
  const screen = el('div', { className: 'splash-screen' }, [
    el('img', {
      src: './icons/icon-192.png',
      alt: 'LifeProof Vault emblem',
      className: 'splash-emblem'
    }),
    el('h1', { className: 'splash-title', text: 'LifeProof' }),
    el('p', {
      className: 'splash-tagline',
      text: 'Your family’s safety plan, protected offline.'
    })
  ]);
  container.appendChild(screen);

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  setTimeout(onDone, reduced ? 700 : 1900);
}

// 2. 4-Screen Emotional Onboarding
const ONBOARDING_SLIDES = [
  {
    icon: 'shield',
    quote: 'LifeProof helps your family act quickly when you cannot.',
    sub: 'A private offline sanctuary for medical facts, documents, and emergency contacts.'
  },
  {
    icon: 'heart',
    quote:
      'If something happens to you, they should not have to search through emails, drawers and memories.',
    sub: 'Give the people you love clear answers in under 60 seconds.'
  },
  {
    icon: 'folder',
    quote: 'Create one secure place for the information that matters most.',
    sub: 'Medical details, IDs, insurance policies, and emergency contacts in one encrypted vault.'
  },
  {
    icon: 'lock',
    quote: 'Your data stays on your device. No ads. No subscription. No tracking.',
    sub: 'Everything works in airplane mode and is encrypted locally with your PIN.'
  }
];

export function renderOnboarding(container, onFinish) {
  let step = 0;

  const draw = () => {
    clear(container);
    const slide = ONBOARDING_SLIDES[step];
    const isLast = step === ONBOARDING_SLIDES.length - 1;

    const topBar = el('div', { style: 'display:flex; justify-content:space-between; align-items:center;' }, [
      el('span', { className: 'eyebrow-gold', text: 'LifeProof Vault' }),
      !isLast
        ? el(
            'button',
            {
              type: 'button',
              className: 'btn btn-ghost btn-sm',
              onClick: () => onFinish()
            },
            'Skip'
          )
        : el('span', { className: 'badge badge-gold', text: 'Unlocked Edition' })
    ]);

    const hero = el('div', { className: 'onboarding-hero' }, [
      el('div', { className: 'onboarding-orb' }, icon(slide.icon, 42)),
      el('h1', { className: 'onboarding-quote', text: slide.quote }),
      el('p', { className: 'onboarding-sub', text: slide.sub })
    ]);

    const dots = el(
      'div',
      { className: 'dots-row', 'aria-label': `Step ${step + 1} of ${ONBOARDING_SLIDES.length}` },
      ONBOARDING_SLIDES.map((_, idx) => el('span', { className: `dot${idx === step ? ' active' : ''}` }))
    );

    const cta = el(
      'button',
      {
        type: 'button',
        className: `btn ${isLast ? 'btn-gold' : 'btn-primary'} btn-full`,
        onClick: () => {
          vibrate(10);
          if (!isLast) {
            step++;
            draw();
          } else {
            onFinish();
          }
        }
      },
      isLast ? 'Create your Emergency Card' : 'Next'
    );

    container.appendChild(
      el('div', { className: 'onboarding-wrap' }, [
        topBar,
        hero,
        el('div', { style: 'display:flex; flex-direction:column; gap:18px;' }, [dots, cta])
      ])
    );
  };

  draw();
}

// 3. Create 6-Digit PIN + Confirm PIN
export function renderCreatePin(container, onPinChosen) {
  let stage = 'create'; // 'create' | 'confirm'
  let firstPin = '';
  let currentPin = '';
  let wantBiometrics = false;
  const bioAvail = isBiometricSupported();

  const draw = () => {
    clear(container);
    const wrap = el('div', { className: 'lock-wrap' }, [
      el('img', { src: './icons/icon-192.png', alt: 'LifeProof logo', className: 'lock-logo' }),
      el('div', { style: 'text-align:center;' }, [
        el('span', { className: 'eyebrow-gold', text: 'Vault Encryption' }),
        el('h1', {
          className: 'page-title',
          style: 'margin-top:6px;',
          text: stage === 'create' ? 'Create your 6-digit PIN' : 'Confirm your PIN'
        }),
        el('p', {
          className: 'page-subtitle',
          text:
            stage === 'create'
              ? 'Your PIN derives the local encryption key. It is never stored in plain text.'
              : 'Enter the same 6-digit PIN again.'
        })
      ]),
      renderPinDots(currentPin.length)
    ]);

    wrap.appendChild(
      buildKeypad({
        onDigit: (d) => {
          if (currentPin.length >= 6) return;
          currentPin += d;
          if (currentPin.length === 6) {
            if (stage === 'create') {
              firstPin = currentPin;
              currentPin = '';
              stage = 'confirm';
              setTimeout(draw, 140);
            } else if (currentPin === firstPin) {
              onPinChosen(firstPin, wantBiometrics);
            } else {
              vibrate(40);
              playSoftTone('error');
              showToast('PINs did not match — try again', true);
              currentPin = '';
              stage = 'create';
              firstPin = '';
              setTimeout(draw, 180);
            }
          } else {
            draw();
          }
        },
        onBackspace: () => {
          currentPin = currentPin.slice(0, -1);
          draw();
        }
      })
    );

    if (bioAvail && stage === 'create') {
      const bioBtn = el(
        'button',
        {
          type: 'button',
          className: `btn ${wantBiometrics ? 'btn-gold' : 'btn-secondary'} btn-sm`,
          onClick: () => {
            wantBiometrics = !wantBiometrics;
            draw();
          }
        },
        [
          icon('fingerprint', 18),
          wantBiometrics ? 'Biometrics enabled after setup' : 'Use biometrics too'
        ]
      );
      wrap.appendChild(bioBtn);
    }

    container.appendChild(wrap);
  };

  draw();
}

// 4. 12-Word Recovery Phrase + Mandatory 3-Word Verification
export function renderRecoveryPhraseSetup(container, pin, wantBiometrics, onComplete) {
  const words = generateRecoveryPhrase();
  let phase = 'display'; // 'display' | 'verify'
  let wroteItDown = false;

  // Pick 3 unique random indices to verify
  const indices = [];
  while (indices.length < 3) {
    const idx = Math.floor(Math.random() * 12);
    if (!indices.includes(idx)) indices.push(idx);
  }
  indices.sort((a, b) => a - b);

  const printPhrase = () => {
    const printBox = el('div', { className: 'print-card' }, [
      el('h1', { text: 'LifeProof — 12-Word Vault Recovery Phrase' }),
      el('p', {
        text: 'Store this paper in a safe or locked drawer. Anyone with these 12 words can reset your vault PIN on this device.'
      }),
      el(
        'div',
        { className: 'print-phrase-grid' },
        words.map((w, i) => el('div', { className: 'print-phrase-word', text: `${i + 1}. ${w}` }))
      )
    ]);
    printNode(printBox);
  };

  const drawDisplay = () => {
    clear(container);
    const page = el('div', { className: 'page-container', style: 'max-width: 640px;' }, [
      el('span', { className: 'eyebrow-gold', text: 'Mandatory Recovery Key' }),
      el('h1', { className: 'page-title', style: 'margin-top:6px;', text: 'Write down your 12 recovery words' }),
      el('p', {
        className: 'page-subtitle',
        style: 'margin-bottom: 18px;',
        text: 'If both your PIN and this recovery phrase are lost, your encrypted vault cannot be recovered.'
      }),
      el('div', { className: 'vault-card vault-card-gold', style: 'margin-bottom: 18px;' }, [
        el(
          'div',
          { className: 'phrase-grid' },
          words.map((w, i) =>
            el('div', { className: 'phrase-word' }, [
              el('span', { className: 'phrase-index', text: String(i + 1) }),
              el('span', { text: w })
            ])
          )
        )
      ])
    ]);

    const checkbox = el('input', {
      type: 'checkbox',
      id: 'wrote-phrase-cb',
      checked: wroteItDown,
      style: 'width:22px; height:22px; accent-color: var(--accent-gold);'
    });
    const continueBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-gold btn-full',
        disabled: !wroteItDown,
        onClick: () => {
          phase = 'verify';
          drawVerify();
        }
      },
      'Continue to Verification'
    );

    checkbox.addEventListener('change', () => {
      wroteItDown = checkbox.checked;
      continueBtn.disabled = !wroteItDown;
    });

    page.appendChild(
      el(
        'label',
        {
          for: 'wrote-phrase-cb',
          style: 'display:flex; align-items:center; gap:12px; margin-bottom:18px; cursor:pointer; font-weight:500;'
        },
        [checkbox, 'I wrote this 12-word recovery phrase down in a safe place.']
      )
    );

    page.appendChild(
      el('div', { style: 'display:flex; gap:10px; flex-wrap:wrap;' }, [
        el(
          'button',
          { type: 'button', className: 'btn btn-secondary', onClick: printPhrase },
          [icon('printer', 18), 'Print']
        ),
        el('div', { style: 'flex:1; min-width: 200px;' }, continueBtn)
      ])
    );

    container.appendChild(page);
  };

  const drawVerify = () => {
    clear(container);
    const inputs = indices.map((idx) => ({
      idx,
      input: el('input', {
        type: 'text',
        className: 'input',
        placeholder: `Word #${idx + 1}`,
        autocomplete: 'off',
        autocapitalize: 'none'
      })
    }));

    const page = el('div', { className: 'page-container', style: 'max-width: 560px;' }, [
      el('span', { className: 'eyebrow-gold', text: 'Step 2 of 2' }),
      el('h1', { className: 'page-title', style: 'margin-top:6px;', text: 'Verify 3 recovery words' }),
      el('p', {
        className: 'page-subtitle',
        style: 'margin-bottom: 18px;',
        text: 'Confirm you saved your phrase accurately. This step protects you from permanent lockout.'
      }),
      el(
        'div',
        { className: 'vault-card', style: 'margin-bottom: 18px;' },
        inputs.map(({ idx, input }) =>
          el('div', { className: 'field-group' }, [
            el('label', { className: 'field-label', text: `Enter Word #${idx + 1}` }),
            input
          ])
        )
      ),
      el('div', { style: 'display:flex; gap:10px;' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: () => {
              phase = 'display';
              drawDisplay();
            }
          },
          'Back'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            style: 'flex:1;',
            onClick: async () => {
              let allMatch = true;
              for (const { idx, input } of inputs) {
                if (input.value.trim().toLowerCase() !== words[idx]) {
                  input.classList.add('input-error');
                  allMatch = false;
                } else {
                  input.classList.remove('input-error');
                }
              }
              if (!allMatch) {
                vibrate(35);
                showToast('One or more words did not match. Check your notes.', true);
                return;
              }
              try {
                const slots = await createVaultKeySlots(pin, words);
                let bioSlot = null;
                if (wantBiometrics) {
                  bioSlot = await createBiometricSlot();
                }
                await saveUser({
                  name: '',
                  createdAt: new Date().toISOString(),
                  ...slots,
                  bioSlot
                });
                await saveSettings({
                  biometricsEnabled: Boolean(bioSlot),
                  onboardingCompleted: true
                });
                await requestPersistentStorage();
                vibrate(15);
                showToast('Vault encryption ready');
                onComplete();
              } catch (err) {
                showToast(err.message || 'Setup failed', true);
              }
            }
          },
          'Verify & Continue'
        )
      ])
    ]);

    container.appendChild(page);
  };

  if (phase === 'display') drawDisplay();
  else drawVerify();
}

// 5. Quick Emergency Card Setup (only Name, Blood Group, 1 Contact; rest "Later")
export function renderQuickEmergencyCardSetup(container, onDone) {
  clear(container);
  const nameIn = el('input', { className: 'input', placeholder: 'e.g. Alex Morgan' });
  const bloodSelect = el(
    'select',
    { className: 'select' },
    ['', 'O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'Unknown'].map((bg) =>
      el('option', { value: bg, text: bg || 'Select blood group (optional)' })
    )
  );
  const contactNameIn = el('input', { className: 'input', placeholder: 'e.g. Jordan Morgan' });
  const contactPhoneIn = el('input', { type: 'tel', className: 'input', placeholder: '+1 555 0199' });

  const saveAndOpen = async (skip = false) => {
    const fullName = nameIn.value.trim();
    if (!skip && !fullName) {
      nameIn.classList.add('input-error');
      showToast('Enter your name or tap Later', true);
      return;
    }
    const existingUser = await getUser();
    if (fullName && existingUser) {
      await saveUser({ ...existingUser, name: fullName });
    }
    const contacts =
      contactNameIn.value.trim() || contactPhoneIn.value.trim()
        ? [
            {
              name: contactNameIn.value.trim() || 'Primary Contact',
              relation: 'Emergency Contact',
              phone: contactPhoneIn.value.trim(),
              isPrimary: true
            }
          ]
        : [];

    await savePrimaryEmergencyCard({
      fullName: fullName || '',
      bloodGroup: bloodSelect.value,
      emergencyContacts: contacts
    });
    await logActivity('Created Emergency Card', 'primary_card');
    onDone();
  };

  container.appendChild(
    el('div', { className: 'page-container', style: 'max-width: 560px;' }, [
      el('span', { className: 'eyebrow-gold', text: 'Quick Emergency Card' }),
      el('h1', { className: 'page-title', style: 'margin-top:6px;', text: 'Just the essentials first' }),
      el('p', {
        className: 'page-subtitle',
        style: 'margin-bottom: 18px;',
        text: 'Add your name, blood group, and one trusted contact. You can complete medical details and documents anytime.'
      }),
      el('div', { className: 'vault-card', style: 'margin-bottom: 18px;' }, [
        el('div', { className: 'field-group' }, [
          el('label', { className: 'field-label', text: 'Your Full Name' }),
          nameIn
        ]),
        el('div', { className: 'field-group' }, [
          el('label', { className: 'field-label', text: 'Blood Group' }),
          bloodSelect
        ]),
        el('div', { className: 'grid-2' }, [
          el('div', { className: 'field-group' }, [
            el('label', { className: 'field-label', text: 'Trusted Contact Name' }),
            contactNameIn
          ]),
          el('div', { className: 'field-group' }, [
            el('label', { className: 'field-label', text: 'Contact Phone' }),
            contactPhoneIn
          ])
        ])
      ]),
      el('div', { style: 'display:flex; gap:10px;' }, [
        el(
          'button',
          { type: 'button', className: 'btn btn-secondary', onClick: () => saveAndOpen(true) },
          'Later'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-gold',
            style: 'flex:1;',
            onClick: () => saveAndOpen(false)
          },
          'Open My Vault'
        )
      ])
    ])
  );
}

// 6. Lock Screen (every launch & auto-lock)
export async function renderLockScreen(container, onUnlocked) {
  const user = await getUser();
  const settings = await getSettings();
  let pin = '';
  let hasError = false;
  let unlocking = false;

  const openPublicEmergencyModal = async () => {
    const pub = await getPublicEmergencyInfo();
    const sosNum = settings.emergencyNumber || '911';

    const rows = [];
    if (pub?.fullName) rows.push(['Name', pub.fullName]);
    if (pub?.bloodGroup) rows.push(['Blood Group', pub.bloodGroup]);
    if (pub?.allergies) rows.push(['Allergies', pub.allergies]);
    if (pub?.medications) rows.push(['Medications', pub.medications]);
    if (pub?.medicalConditions) rows.push(['Conditions', pub.medicalConditions]);
    if (pub?.doctorName) rows.push(['Doctor', `${pub.doctorName} ${pub.doctorPhone || ''}`]);

    showModal({
      title: 'Emergency Info',
      content: [
        el('p', {
          className: 'badge badge-warn',
          style: 'margin-bottom: 12px;',
          text: 'Unencrypted Lock-Screen Summary'
        }),
        el(
          'div',
          { style: 'display:flex; flex-direction:column; gap:10px; margin-bottom:16px;' },
          [
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-danger btn-full',
                onClick: () => dialPhone(sosNum)
              },
              [icon('phone', 18), `Call Local Emergency (${sosNum})`]
            ),
            pub?.primaryContact?.phone
              ? el(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-primary btn-full',
                    onClick: () => dialPhone(pub.primaryContact.phone)
                  },
                  [
                    icon('heart', 18),
                    `Call ${pub.primaryContact.name || 'Primary Contact'} (${pub.primaryContact.phone})`
                  ]
                )
              : null
          ].filter(Boolean)
        ),
        rows.length
          ? el(
              'div',
              { className: 'vault-card', style: 'padding: 14px;' },
              rows.map(([k, v]) =>
                el('div', { style: 'padding: 6px 0; border-bottom: 1px solid var(--border-subtle);' }, [
                  el('div', { style: 'font-size:0.75rem; color: var(--text-muted); text-transform:uppercase;', text: k }),
                  el('div', { style: 'font-weight: 600;', text: v })
                ])
              )
            )
          : el('p', {
              style: 'color: var(--text-secondary);',
              text: 'No public emergency fields have been exposed. You can enable specific fields inside Emergency Card settings.'
            })
      ],
      actions: [{ label: 'Close', className: 'btn-secondary', onClick: () => closeModal() }]
    });
  };

  const openForgotPinModal = () => {
    const phraseIn = el('textarea', {
      className: 'textarea',
      placeholder: 'Enter your 12 recovery words separated by spaces'
    });
    const newPinIn = el('input', {
      type: 'password',
      inputMode: 'numeric',
      maxLength: 6,
      className: 'input',
      placeholder: 'New 6-digit PIN'
    });
    const confirmPinIn = el('input', {
      type: 'password',
      inputMode: 'numeric',
      maxLength: 6,
      className: 'input',
      placeholder: 'Confirm new 6-digit PIN'
    });

    showModal({
      title: 'Recover Vault with 12-Word Phrase',
      content: [
        el('p', {
          style: 'color: var(--text-secondary); font-size: 0.9rem; margin-bottom: 12px;',
          text: 'Enter the 12 words you saved during setup to unwrap your vault key and set a new PIN.'
        }),
        el('div', { className: 'field-group' }, [
          el('label', { className: 'field-label', text: '12-Word Recovery Phrase' }),
          phraseIn
        ]),
        el('div', { className: 'grid-2' }, [
          el('div', { className: 'field-group' }, [
            el('label', { className: 'field-label', text: 'New 6-Digit PIN' }),
            newPinIn
          ]),
          el('div', { className: 'field-group' }, [
            el('label', { className: 'field-label', text: 'Confirm PIN' }),
            confirmPinIn
          ])
        ])
      ],
      actions: [
        { label: 'Cancel', className: 'btn-secondary', onClick: () => closeModal() },
        {
          label: 'Reset PIN & Unlock',
          className: 'btn-gold',
          onClick: async () => {
            const np = newPinIn.value.trim();
            if (!/^\d{6}$/.test(np)) {
              showToast('New PIN must be exactly 6 digits', true);
              return;
            }
            if (np !== confirmPinIn.value.trim()) {
              showToast('PINs do not match', true);
              return;
            }
            try {
              const updated = await recoverWithPhraseAndSetPin(phraseIn.value, np, user);
              await saveUser(updated);
              setDuressSession(false);
              closeModal();
              showToast('PIN reset and vault unlocked');
              onUnlocked();
            } catch (err) {
              showToast(err.message || 'Recovery failed', true);
            }
          }
        }
      ]
    });
  };

  const tryBiometric = async () => {
    if (!settings.biometricsEnabled || !user?.bioSlot) return;
    const res = await triggerBiometricPrompt('Unlock LifeProof Vault');
    if (res.success) {
      const ok = await unlockWithBiometricSlot(user.bioSlot);
      if (ok) {
        setDuressSession(false);
        playSoftTone('unlock');
        vibrate(15);
        onUnlocked();
      }
    }
  };

  const draw = () => {
    clear(container);
    const firstName = user?.name ? user.name.split(/\s+/)[0] : '';
    const showBio = Boolean(settings.biometricsEnabled && user?.bioSlot && isBiometricSupported());

    const wrap = el('div', { className: 'lock-wrap' }, [
      el('img', {
        src: './icons/icon-192.png',
        alt: 'LifeProof emblem',
        className: `lock-logo${unlocking ? ' unlocking' : ''}`
      }),
      el('div', { style: 'text-align:center;' }, [
        el('h1', {
          className: 'page-title',
          text: firstName ? `Welcome back, ${firstName}` : 'Welcome back'
        }),
        el('p', {
          className: 'page-subtitle',
          text: 'Enter your 6-digit PIN to open your private vault.'
        })
      ]),
      renderPinDots(pin.length, hasError),
      buildKeypad({
        showBio,
        onBio: tryBiometric,
        onDigit: async (d) => {
          if (pin.length >= 6 || unlocking) return;
          hasError = false;
          pin += d;
          draw();
          if (pin.length === 6) {
            const candidate = pin;
            try {
              const ok = await unlockWithPin(candidate, user);
              if (ok) {
                setDuressSession(false);
                unlocking = true;
                playSoftTone('unlock');
                vibrate(16);
                draw();
                setTimeout(() => onUnlocked(), 240);
                return;
              }
              const isDuress = await verifyDuressPin(candidate, user);
              if (isDuress) {
                setDuressSession(true);
                unlocking = true;
                vibrate(14);
                draw();
                setTimeout(() => onUnlocked(), 240);
                return;
              }
              hasError = true;
              pin = '';
              vibrate(45);
              playSoftTone('error');
              draw();
              showToast('Incorrect PIN', true);
            } catch {
              hasError = true;
              pin = '';
              draw();
              showToast('Could not verify PIN', true);
            }
          }
        },
        onBackspace: () => {
          hasError = false;
          pin = pin.slice(0, -1);
          draw();
        }
      }),
      el('div', { style: 'display:flex; gap:10px; flex-wrap:wrap; justify-content:center; margin-top:6px;' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-danger btn-sm',
            onClick: openPublicEmergencyModal
          },
          [icon('alert', 16), 'Emergency Info']
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: openForgotPinModal
          },
          'Forgot PIN?'
        )
      ])
    ]);

    container.appendChild(wrap);
  };

  draw();
}

export const RECOVERY_WORD_COUNT = WORDLIST.length;
