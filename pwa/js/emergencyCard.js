// Emergency Card & Emergency Mode Screens

import {
  getPrimaryEmergencyCard,
  savePrimaryEmergencyCard,
  getAllDocuments,
  getSettings,
  saveSettings,
  syncPublicEmergencyInfo
} from './db.js';
import {
  el,
  clear,
  icon,
  showModal,
  closeModal,
  showToast,
  dialPhone,
  exportDownloadFile,
  shareExportFile,
  printNode,
  vibrate
} from './ui.js';
import { createQrSvg } from './qr.js';
import {
  buildEmergencyPdfBytes,
  buildEmergencyQrText,
  renderEmergencyCardPng
} from './pdf.js';
import { navigate, goBack } from './router.js';

const BLOOD_GROUPS = ['', 'O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'Unknown'];

function compressPhotoFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function buildPrintableCardNode(card, settings) {
  const contacts = Array.isArray(card?.emergencyContacts) ? card.emergencyContacts : [];
  const wrap = el('div', { className: 'print-card' }, [
    el('h1', { text: 'LifeProof — Emergency Card', style: 'margin-bottom: 6px;' }),
    el('p', {
      text: `Offline Medical & Contact Summary • Local Emergency: ${settings?.emergencyNumber || '911'}`,
      style: 'margin-bottom: 16px; color: #475569;'
    }),
    el('div', { className: 'print-grid' }, [
      el('div', {}, [
        el('p', {}, [el('strong', { text: 'Name: ' }), card?.fullName || '—']),
        el('p', {}, [el('strong', { text: 'Date of Birth: ' }), card?.dateOfBirth || '—']),
        el('p', {}, [el('strong', { text: 'Blood Group: ' }), card?.bloodGroup || '—']),
        el('p', {}, [el('strong', { text: 'Allergies: ' }), card?.allergies || 'None listed']),
        el('p', {}, [el('strong', { text: 'Conditions: ' }), card?.medicalConditions || 'None listed']),
        el('p', {}, [el('strong', { text: 'Medications: ' }), card?.medications || 'None listed']),
        el('p', {}, [el('strong', { text: 'Doctor: ' }), `${card?.doctorName || '—'} ${card?.doctorPhone || ''}`]),
        el('p', {}, [el('strong', { text: 'Insurance: ' }), `${card?.insuranceProvider || '—'} (${card?.insuranceNumber || '—'})`]),
        el('p', {}, [el('strong', { text: 'Address: ' }), card?.homeAddress || '—'])
      ]),
      el('div', { style: 'display:flex; flex-direction:column; align-items:flex-end;' }, [
        createQrSvg(buildEmergencyQrText(card, settings), 170)
      ])
    ]),
    el('hr', { style: 'margin: 14px 0;' }),
    el('h3', { text: 'Emergency Contacts' }),
    ...contacts.map((c) =>
      el('p', {
        text: `${c.isPrimary ? '[PRIMARY] ' : ''}${c.name} (${c.relation || 'Family'}) — ${c.phone}`
      })
    ),
    card?.notes ? el('p', { style: 'margin-top: 10px;', text: `Instructions: ${card.notes}` }) : null
  ]);
  return wrap;
}

export async function renderEmergencyCard(container) {
  clear(container);
  const page = el('div', { className: 'page-container' });
  container.appendChild(page);

  const card = (await getPrimaryEmergencyCard()) || {
    fullName: '',
    photo: '',
    dateOfBirth: '',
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
  };
  const settings = await getSettings();
  const docs = await getAllDocuments();

  let working = structuredClone(card);
  if (!Array.isArray(working.emergencyContacts)) working.emergencyContacts = [];

  const qrModalOpen = () => {
    const qrText = buildEmergencyQrText(working, settings);
    showModal({
      title: 'Offline Emergency QR',
      content: el('div', { style: 'text-align:center;' }, [
        el('div', { className: 'qr-frame', style: 'margin: 6px auto 14px;' }, createQrSvg(qrText, 220)),
        el('p', {
          style: 'color: var(--text-secondary); font-size: 0.9rem;',
          text: 'First responders or family can scan this offline QR code with any standard phone camera to read your vital medical details and contacts.'
        })
      ]),
      actions: [{ label: 'Done', className: 'btn-primary', onClick: () => closeModal() }]
    });
  };

  // Header
  page.appendChild(
    el('div', { className: 'section-header', style: 'margin-bottom: 18px;' }, [
      el('div', {}, [
        el('span', { className: 'eyebrow-gold', text: 'One-Screen Profile' }),
        el('h1', { className: 'page-title', text: 'Emergency Card' })
      ]),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: qrModalOpen
        },
        [icon('qr', 18), 'QR Code']
      )
    ])
  );

  // Hero Card Preview
  const initials = (working.fullName || 'LP')
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');

  const avatarEl = working.photo
    ? el('img', {
        src: working.photo,
        alt: `${working.fullName || 'User'} photo`,
        className: 'avatar-photo'
      })
    : el('div', { className: 'avatar-photo', text: initials || 'LP' });

  const primaryContact =
    working.emergencyContacts.find((c) => c.isPrimary) || working.emergencyContacts[0];

  const heroCard = el('section', { className: 'id-hero-card' }, [
    el('div', { className: 'id-hero-top' }, [
      avatarEl,
      el('div', { style: 'flex:1; min-width:0;' }, [
        el('div', { style: 'display:flex; align-items:center; gap:8px; flex-wrap:wrap;' }, [
          el('h2', {
            style: 'font-size: 1.28rem; font-weight: 700;',
            text: working.fullName || 'Your Name Here'
          }),
          working.bloodGroup
            ? el('span', { className: 'badge badge-danger', text: `Blood ${working.bloodGroup}` })
            : null
        ]),
        el('p', {
          style: 'color: #B0B7C3; font-size: 0.88rem; margin-top: 4px;',
          text: working.dateOfBirth ? `Born ${working.dateOfBirth}` : 'Add date of birth below'
        })
      ])
    ]),
    el('div', { className: 'med-facts-grid' }, [
      el('div', { className: 'med-fact-box' }, [
        el('div', { className: 'label', text: 'Allergies' }),
        el('div', { className: 'value', text: working.allergies || 'None listed' })
      ]),
      el('div', { className: 'med-fact-box' }, [
        el('div', { className: 'label', text: 'Medications' }),
        el('div', { className: 'value', text: working.medications || 'None listed' })
      ]),
      el('div', { className: 'med-fact-box' }, [
        el('div', { className: 'label', text: 'Primary Contact' }),
        el('div', {
          className: 'value',
          text: primaryContact ? `${primaryContact.name} (${primaryContact.phone})` : 'Not set'
        })
      ]),
      el('div', { className: 'med-fact-box' }, [
        el('div', { className: 'label', text: 'Insurance' }),
        el('div', {
          className: 'value',
          text: working.insuranceProvider || 'Not set'
        })
      ])
    ])
  ]);
  page.appendChild(heroCard);

  // Export & Share Action Row
  page.appendChild(
    el('div', { className: 'chip-row', style: 'margin-bottom: 20px;' }, [
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-gold btn-sm',
          onClick: async () => {
            const pdf = buildEmergencyPdfBytes(working, docs, settings);
            await exportDownloadFile('LifeProof-Emergency-Card.pdf', 'application/pdf', pdf);
          }
        },
        [icon('download', 16), 'Export PDF']
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: async () => {
            try {
              const png = await renderEmergencyCardPng(working, settings);
              await shareExportFile('LifeProof-Emergency-Card.png', 'image/png', png);
            } catch {
              showToast('Could not share card image', true);
            }
          }
        },
        [icon('share', 16), 'Share / Wallpaper PNG']
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => printNode(buildPrintableCardNode(working, settings))
        },
        [icon('printer', 16), 'Print Card']
      )
    ])
  );

  // Form Inputs
  const formCard = el('form', { className: 'vault-card', style: 'margin-bottom: 18px;' });

  const makeInput = (label, value, placeholder = '', type = 'text', onChange = null) => {
    const inp = el('input', { type, className: 'input', value: value || '', placeholder });
    inp.addEventListener('input', () => onChange(inp.value));
    return el('div', { className: 'field-group' }, [
      el('label', { className: 'field-label', text: label }),
      inp
    ]);
  };

  const makeTextarea = (label, value, placeholder, onChange) => {
    const ta = el('textarea', { className: 'textarea', placeholder }, value || '');
    ta.addEventListener('input', () => onChange(ta.value));
    return el('div', { className: 'field-group' }, [
      el('label', { className: 'field-label', text: label }),
      ta
    ]);
  };

  // Photo picker
  const photoInput = el('input', {
    type: 'file',
    accept: 'image/*',
    className: 'hidden'
  });
  photoInput.addEventListener('change', async () => {
    const file = photoInput.files?.[0];
    if (!file) return;
    try {
      working.photo = await compressPhotoFile(file);
      showToast('Photo updated — save card to persist');
    } catch {
      showToast('Could not process image', true);
    }
  });

  const bloodSelect = el(
    'select',
    { className: 'select' },
    BLOOD_GROUPS.map((bg) =>
      el('option', {
        value: bg,
        selected: working.bloodGroup === bg,
        text: bg || 'Select blood group'
      })
    )
  );
  bloodSelect.addEventListener('change', () => {
    working.bloodGroup = bloodSelect.value;
  });

  formCard.appendChild(
    el('div', { className: 'section-header' }, [
      el('h3', { text: 'Personal & Medical Details' }),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => photoInput.click()
        },
        [icon('upload', 16), working.photo ? 'Change Photo' : 'Add Photo']
      )
    ])
  );
  formCard.appendChild(photoInput);

  formCard.appendChild(
    el('div', { className: 'grid-2' }, [
      makeInput('Full Name *', working.fullName, 'Alex Morgan', 'text', (v) => (working.fullName = v)),
      makeInput('Date of Birth', working.dateOfBirth, '', 'date', (v) => (working.dateOfBirth = v)),
      el('div', { className: 'field-group' }, [
        el('label', { className: 'field-label', text: 'Blood Group' }),
        bloodSelect
      ]),
      makeInput('Allergies', working.allergies, 'e.g. Penicillin, Peanuts', 'text', (v) => (working.allergies = v))
    ])
  );

  formCard.appendChild(
    el('div', { className: 'grid-2' }, [
      makeInput(
        'Chronic Conditions',
        working.medicalConditions,
        'e.g. Asthma, Type 1 Diabetes',
        'text',
        (v) => (working.medicalConditions = v)
      ),
      makeInput(
        'Current Medications',
        working.medications,
        'e.g. Inhaler 100mcg as needed',
        'text',
        (v) => (working.medications = v)
      )
    ])
  );

  // Contacts Section
  const contactsContainer = el('div', { style: 'margin: 12px 0 18px;' });
  const renderContacts = () => {
    clear(contactsContainer);
    contactsContainer.appendChild(
      el('div', { className: 'section-header' }, [
        el('h3', { text: 'Emergency Contacts' }),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: () => {
              working.emergencyContacts.push({
                name: '',
                relation: '',
                phone: '',
                isPrimary: working.emergencyContacts.length === 0
              });
              renderContacts();
            }
          },
          [icon('plus', 16), 'Add Contact']
        )
      ])
    );

    if (!working.emergencyContacts.length) {
      contactsContainer.appendChild(
        el('p', {
          style: 'color: var(--text-muted); font-size: 0.9rem;',
          text: 'No emergency contacts added yet.'
        })
      );
      return;
    }

    working.emergencyContacts.forEach((c, idx) => {
      const box = el('div', {
        style:
          'padding: 14px; border-radius: 16px; border: 1px solid var(--border-subtle); background: var(--bg-surface); margin-bottom: 10px;'
      });
      const nameIn = el('input', { className: 'input', value: c.name || '', placeholder: 'Contact name' });
      const relIn = el('input', { className: 'input', value: c.relation || '', placeholder: 'Relation (Spouse, Parent...)' });
      const phoneIn = el('input', { type: 'tel', className: 'input', value: c.phone || '', placeholder: '+1 555 0199' });

      nameIn.addEventListener('input', () => (c.name = nameIn.value));
      relIn.addEventListener('input', () => (c.relation = relIn.value));
      phoneIn.addEventListener('input', () => (c.phone = phoneIn.value));

      box.appendChild(
        el('div', { className: 'grid-2' }, [
          el('div', { className: 'field-group' }, [el('label', { className: 'field-label', text: 'Name' }), nameIn]),
          el('div', { className: 'field-group' }, [el('label', { className: 'field-label', text: 'Relationship' }), relIn]),
          el('div', { className: 'field-group' }, [el('label', { className: 'field-label', text: 'Phone' }), phoneIn]),
          el('div', { style: 'display:flex; align-items:center; gap:8px; padding-top: 22px;' }, [
            el(
              'button',
              {
                type: 'button',
                className: `btn btn-sm ${c.isPrimary ? 'btn-gold' : 'btn-secondary'}`,
                onClick: () => {
                  working.emergencyContacts.forEach((item, j) => (item.isPrimary = j === idx));
                  renderContacts();
                }
              },
              c.isPrimary ? 'Primary' : 'Make Primary'
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'icon-btn',
                'aria-label': 'Remove contact',
                onClick: () => {
                  working.emergencyContacts.splice(idx, 1);
                  renderContacts();
                }
              },
              icon('trash', 17)
            )
          ])
        ])
      );
      contactsContainer.appendChild(box);
    });
  };
  renderContacts();
  formCard.appendChild(contactsContainer);

  formCard.appendChild(
    el('div', { className: 'grid-2' }, [
      makeInput('Primary Doctor', working.doctorName, 'Dr. Sarah Lin', 'text', (v) => (working.doctorName = v)),
      makeInput('Doctor Phone', working.doctorPhone, '+1 555 0123', 'tel', (v) => (working.doctorPhone = v)),
      makeInput('Insurance Provider', working.insuranceProvider, 'BlueCross / NHS / Bupa', 'text', (v) => (working.insuranceProvider = v)),
      makeInput('Policy Number', working.insuranceNumber, 'Policy ID', 'text', (v) => (working.insuranceNumber = v))
    ])
  );

  formCard.appendChild(
    makeInput('Home Address', working.homeAddress, 'Street, City, Postal Code', 'text', (v) => (working.homeAddress = v))
  );
  formCard.appendChild(
    makeTextarea('Emergency Instructions & Notes', working.notes, 'Special medical notes, DNR/organ donor preferences, or entry instructions...', (v) => (working.notes = v))
  );

  formCard.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!working.fullName?.trim()) {
      showToast('Please enter a full name', true);
      return;
    }
    try {
      await savePrimaryEmergencyCard(working);
      vibrate(14);
      showToast('Emergency Card encrypted and saved');
      renderEmergencyCard(container);
    } catch (err) {
      showToast(err.message || 'Could not save Emergency Card', true);
    }
  });

  formCard.appendChild(
    el('button', { type: 'submit', className: 'btn btn-primary btn-full' }, [
      icon('shieldCheck', 18),
      'Save Encrypted Emergency Card'
    ])
  );
  page.appendChild(formCard);

  // Lock-Screen Unencrypted "Emergency Info" Field Controls
  const pubCard = el('section', { className: 'vault-card vault-card-gold' }, [
    el('h3', { text: 'Lock-Screen "Emergency Info" Visibility', style: 'margin-bottom: 6px;' }),
    el('p', {
      style: 'color: var(--text-secondary); font-size: 0.9rem; margin-bottom: 12px;',
      text: 'Choose which minimal fields can be viewed on the Lock Screen without entering your PIN. Only the toggled fields are stored in an unencrypted emergency summary.'
    })
  ]);

  const pubFields = [
    ['fullName', 'Full Name'],
    ['bloodGroup', 'Blood Group'],
    ['allergies', 'Allergies'],
    ['medications', 'Current Medications'],
    ['primaryContact', 'Primary Emergency Contact'],
    ['medicalConditions', 'Chronic Conditions'],
    ['doctor', 'Doctor Name & Phone']
  ];

  const pubState = { ...settings.publicEmergencyFields };
  for (const [key, label] of pubFields) {
    const sw = el('button', {
      type: 'button',
      role: 'switch',
      className: 'switch',
      'aria-checked': String(Boolean(pubState[key])),
      'aria-label': `Show ${label} on lock screen`
    });
    sw.addEventListener('click', async () => {
      pubState[key] = !pubState[key];
      sw.setAttribute('aria-checked', String(pubState[key]));
      const nextSettings = await saveSettings({ publicEmergencyFields: pubState });
      await syncPublicEmergencyInfo(working, nextSettings);
      showToast('Lock-screen emergency visibility updated');
    });
    pubCard.appendChild(
      el('div', { className: 'toggle-row' }, [
        el('span', { text: label, style: 'font-weight: 500;' }),
        sw
      ])
    );
  }
  page.appendChild(pubCard);
}

// Emergency Mode Screen (Huge buttons, urgent clarity)
export async function renderEmergencyMode(container) {
  clear(container);
  const page = el('div', { className: 'page-container emergency-mode-page' });
  container.appendChild(page);

  const settings = await getSettings();
  const card = await getPrimaryEmergencyCard();
  const contacts = Array.isArray(card?.emergencyContacts) ? card.emergencyContacts : [];
  const primary = contacts.find((c) => c.isPrimary) || contacts[0];
  const sosNum = settings.emergencyNumber || '911';

  page.appendChild(
    el('div', { className: 'section-header', style: 'margin-bottom: 18px;' }, [
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => (goBack() ? null : navigate('home'))
        },
        [icon('arrowLeft', 18), 'Back']
      ),
      el('span', { className: 'badge badge-danger', text: 'EMERGENCY MODE' })
    ])
  );

  page.appendChild(
    el('h1', {
      className: 'page-title',
      style: 'margin-bottom: 6px;',
      text: card?.fullName ? `Emergency Plan — ${card.fullName}` : 'Emergency Mode'
    })
  );
  page.appendChild(
    el('p', {
      className: 'page-subtitle',
      style: 'margin-bottom: 18px;',
      text: 'Fast access to emergency services, primary contact, and life-saving medical facts.'
    })
  );

  // Mega Call Buttons
  const callGrid = el('div', { className: 'emergency-call-grid' }, [
    el(
      'button',
      {
        type: 'button',
        className: 'call-mega-btn sos',
        onClick: () => dialPhone(sosNum)
      },
      [
        icon('phone', 28),
        el('div', {}, [
          el('div', { style: 'font-size: 1.25rem;', text: `Call ${sosNum}` }),
          el('div', { style: 'font-size: 0.86rem; opacity: 0.9;', text: `Local emergency services (${settings.region || 'US'})` })
        ])
      ]
    ),
    el(
      'button',
      {
        type: 'button',
        className: 'call-mega-btn contact',
        disabled: !primary?.phone,
        onClick: () => primary?.phone && dialPhone(primary.phone)
      },
      [
        icon('heart', 28),
        el('div', {}, [
          el('div', {
            style: 'font-size: 1.15rem;',
            text: primary?.name ? `Call ${primary.name}` : 'No Primary Contact'
          }),
          el('div', {
            style: 'font-size: 0.86rem; opacity: 0.9;',
            text: primary?.phone || 'Add a primary contact on Emergency Card'
          })
        ])
      ]
    )
  ]);
  page.appendChild(callGrid);

  // Critical Medical Facts
  page.appendChild(
    el('section', { className: 'vault-card vault-card-red', style: 'margin-bottom: 18px;' }, [
      el('div', { className: 'section-header' }, [
        el('h2', { style: 'font-size: 1.1rem;', text: 'Critical Medical Info' }),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: () => {
              showModal({
                title: 'Emergency QR Code',
                content: el('div', { style: 'text-align:center;' }, [
                  el('div', { className: 'qr-frame', style: 'margin: 6px auto 12px;' }, createQrSvg(buildEmergencyQrText(card, settings), 220)),
                  el('p', { style: 'color: var(--text-secondary);', text: 'Scan with any camera offline.' })
                ]),
                actions: [{ label: 'Close', className: 'btn-primary', onClick: () => closeModal() }]
              });
            }
          },
          [icon('qr', 16), 'Show QR']
        )
      ]),
      el('div', { className: 'med-facts-grid' }, [
        el('div', { className: 'med-fact-box' }, [
          el('div', { className: 'label', text: 'Blood Group' }),
          el('div', { className: 'value', text: card?.bloodGroup || 'Unknown' })
        ]),
        el('div', { className: 'med-fact-box' }, [
          el('div', { className: 'label', text: 'Allergies' }),
          el('div', { className: 'value', text: card?.allergies || 'None listed' })
        ]),
        el('div', { className: 'med-fact-box' }, [
          el('div', { className: 'label', text: 'Medications' }),
          el('div', { className: 'value', text: card?.medications || 'None listed' })
        ]),
        el('div', { className: 'med-fact-box' }, [
          el('div', { className: 'label', text: 'Conditions' }),
          el('div', { className: 'value', text: card?.medicalConditions || 'None listed' })
        ])
      ])
    ])
  );

  // Quick Step-by-Step Guides
  const guides = [
    {
      title: 'Medical Emergency',
      steps: [
        `Call ${sosNum} immediately if unresponsive, severe chest pain, or heavy bleeding.`,
        'Share exact address and medical details above (allergies, medications, blood group).',
        'Do not move a person with suspected neck or spine injury unless in immediate danger.'
      ]
    },
    {
      title: 'Fire Emergency',
      steps: [
        'Get everyone out first — never stop to collect belongings.',
        'Stay low beneath smoke and test closed doors with the back of your hand.',
        `Call ${sosNum} from outside and meet at your designated safe point.`
      ]
    },
    {
      title: 'Road Accident',
      steps: [
        'Move to safety, turn on hazard lights, and check for injuries.',
        `Call ${sosNum} if anyone is hurt or traffic is blocked.`,
        'Photograph scene and exchange details once safe.'
      ]
    }
  ];

  const guideCards = guides.map((g) =>
    el('div', { className: 'vault-card' }, [
      el('h3', { style: 'margin-bottom: 10px; font-size: 1.02rem;', text: g.title }),
      el(
        'ol',
        { style: 'margin: 0; padding-left: 20px; color: var(--text-secondary); display: flex; flex-direction: column; gap: 6px;' },
        g.steps.map((s) => el('li', { text: s }))
      )
    ])
  );

  page.appendChild(
    el('div', { className: 'section-header' }, [
      el('span', { className: 'section-title', text: 'Quick Action Guides' })
    ])
  );
  page.appendChild(el('div', { className: 'grid-2', style: 'margin-bottom: 14px;' }, guideCards));
  page.appendChild(
    el('p', {
      style: 'color: var(--text-muted); font-size: 0.8rem; text-align: center;',
      text: 'General preparedness guidance only — not medical or legal advice. Always follow local emergency responders.'
    })
  );
}
