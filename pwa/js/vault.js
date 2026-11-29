// Family Vault Screen: 10 Categories, Encrypted Blob Storage, Search, Filter, Sort, Preview, Confirm Delete

import {
  getAllDocuments,
  getDocumentAttachment,
  saveDocument,
  deleteDocument
} from './db.js';
import {
  el,
  clear,
  icon,
  showModal,
  closeModal,
  confirmDialog,
  showToast,
  formatDate,
  daysUntil,
  exportDownloadFile,
  vibrate
} from './ui.js';

export const VAULT_CATEGORIES = [
  'Identity',
  'Medical',
  'Insurance',
  'Property',
  'Finance',
  'Legal',
  'Vehicle',
  'Travel',
  'Business',
  'Other'
];

const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

function expiryBadge(expiryDate) {
  if (!expiryDate) return null;
  const days = daysUntil(expiryDate);
  if (days === null) return null;
  if (days < 0) {
    return el('span', { className: 'badge badge-danger', text: `Expired ${Math.abs(days)}d ago` });
  }
  if (days <= 90) {
    return el('span', { className: 'badge badge-warn', text: `Expires in ${days}d` });
  }
  return el('span', { className: 'badge badge-ok', text: `Valid until ${formatDate(expiryDate)}` });
}

export async function renderVault(container) {
  clear(container);
  const page = el('div', { className: 'page-container' });
  container.appendChild(page);

  let docs = await getAllDocuments();
  let selectedCategory = 'All';
  let searchQuery = '';
  let sortMode = 'newest';

  const listRoot = el('div');

  const openDocumentForm = (existing = null) => {
    let pendingBytes = null;
    let pendingFileName = existing?.fileName || '';
    let pendingFileType = existing?.fileType || '';
    let pendingFileSize = existing?.fileSize || 0;

    const titleIn = el('input', {
      className: 'input',
      value: existing?.title || '',
      placeholder: 'e.g. Family Health Insurance Policy'
    });
    const catSelect = el(
      'select',
      { className: 'select' },
      VAULT_CATEGORIES.map((c) =>
        el('option', { value: c, selected: (existing?.category || 'Identity') === c, text: c })
      )
    );
    const expiryIn = el('input', {
      type: 'date',
      className: 'input',
      value: existing?.expiryDate || ''
    });
    const tagsIn = el('input', {
      className: 'input',
      value: Array.isArray(existing?.tags) ? existing.tags.join(', ') : '',
      placeholder: 'passport, primary, urgent (comma separated)'
    });
    const descIn = el(
      'textarea',
      {
        className: 'textarea',
        placeholder: 'Policy numbers, physical location of original document, key notes...'
      },
      existing?.description || ''
    );

    const fileLabel = el('span', {
      style: 'color: var(--text-secondary); font-size: 0.86rem;',
      text: pendingFileName ? `Attached: ${pendingFileName}` : 'Optional: attach photo, PDF, or file (max 15 MB)'
    });

    const fileIn = el('input', {
      type: 'file',
      accept: 'image/*,application/pdf,.txt,.doc,.docx',
      className: 'hidden'
    });
    fileIn.addEventListener('change', async () => {
      const f = fileIn.files?.[0];
      if (!f) return;
      if (f.size > MAX_ATTACHMENT_BYTES) {
        showToast('File exceeds 15 MB local vault limit', true);
        return;
      }
      pendingBytes = new Uint8Array(await f.arrayBuffer());
      pendingFileName = f.name;
      pendingFileType = f.type || 'application/octet-stream';
      pendingFileSize = f.size;
      fileLabel.textContent = `Ready: ${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`;
      if (!titleIn.value.trim()) {
        titleIn.value = f.name.replace(/\.[^.]+$/, '');
      }
    });

    showModal({
      title: existing ? 'Edit Document' : 'Add to Family Vault',
      content: [
        el('div', { className: 'field-group' }, [
          el('label', { className: 'field-label', text: 'Document Title *' }),
          titleIn
        ]),
        el('div', { className: 'grid-2' }, [
          el('div', { className: 'field-group' }, [
            el('label', { className: 'field-label', text: 'Category' }),
            catSelect
          ]),
          el('div', { className: 'field-group' }, [
            el('label', { className: 'field-label', text: 'Expiry / Renewal Date' }),
            expiryIn
          ])
        ]),
        el('div', { className: 'field-group' }, [
          el('label', { className: 'field-label', text: 'Tags' }),
          tagsIn
        ]),
        el('div', { className: 'field-group' }, [
          el('label', { className: 'field-label', text: 'Notes & Physical Location' }),
          descIn
        ]),
        el('div', { className: 'field-group' }, [
          el('div', { style: 'display:flex; align-items:center; gap:10px; flex-wrap:wrap;' }, [
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                onClick: () => fileIn.click()
              },
              [icon('upload', 16), pendingFileName ? 'Replace File' : 'Attach File']
            ),
            fileLabel
          ]),
          fileIn
        ])
      ],
      actions: [
        { label: 'Cancel', className: 'btn-secondary', onClick: () => closeModal() },
        {
          label: existing ? 'Save Changes' : 'Save Encrypted',
          className: 'btn-primary',
          onClick: async () => {
            if (!titleIn.value.trim()) {
              titleIn.classList.add('input-error');
              showToast('Please enter a document title', true);
              return;
            }
            const tags = tagsIn.value
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean);
            try {
              await saveDocument(
                {
                  ...(existing || {}),
                  title: titleIn.value.trim(),
                  category: catSelect.value,
                  expiryDate: expiryIn.value,
                  tags,
                  description: descIn.value.trim(),
                  fileName: pendingFileName,
                  fileType: pendingFileType,
                  fileSize: pendingFileSize
                },
                pendingBytes
              );
              vibrate(12);
              closeModal();
              showToast('Document saved securely');
              docs = await getAllDocuments();
              renderList();
            } catch (err) {
              showToast(err.message || 'Could not save document', true);
            }
          }
        }
      ]
    });
  };

  const openPreview = async (doc) => {
    const previewContainer = el('div');
    previewContainer.appendChild(
      el('div', { style: 'display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;' }, [
        el('span', { className: 'badge badge-gold', text: doc.category }),
        expiryBadge(doc.expiryDate)
      ])
    );

    if (doc.description) {
      previewContainer.appendChild(
        el('p', {
          style: 'color: var(--text-secondary); white-space: pre-wrap; margin-bottom: 14px;',
          text: doc.description
        })
      );
    }

    if (Array.isArray(doc.tags) && doc.tags.length) {
      previewContainer.appendChild(
        el(
          'div',
          { style: 'display:flex; gap:6px; flex-wrap:wrap; margin-bottom:14px;' },
          doc.tags.map((t) => el('span', { className: 'badge badge-neutral', text: `#${t}` }))
        )
      );
    }

    let attachmentBytes = null;
    if (doc.hasAttachment) {
      attachmentBytes = await getDocumentAttachment(doc.id);
      if (attachmentBytes && doc.fileType?.startsWith('image/')) {
        const blobUrl = URL.createObjectURL(new Blob([attachmentBytes], { type: doc.fileType }));
        const img = el('img', {
          src: blobUrl,
          alt: doc.fileName || doc.title,
          style: 'width:100%; max-height:320px; object-fit:contain; border-radius:14px; background:#07080A; margin-bottom:12px;'
        });
        previewContainer.appendChild(img);
      } else if (attachmentBytes) {
        previewContainer.appendChild(
          el('div', {
            className: 'vault-card',
            style: 'padding: 12px 14px; margin-bottom: 12px; display:flex; align-items:center; gap:10px;'
          }, [
            icon('file', 20),
            el('div', {}, [
              el('div', { style: 'font-weight:600;', text: doc.fileName || 'Encrypted attachment' }),
              el('div', {
                style: 'font-size:0.82rem; color: var(--text-muted);',
                text: `${Math.max(1, Math.round(attachmentBytes.byteLength / 1024))} KB • Encrypted in IndexedDB`
              })
            ])
          ])
        );
      }
    }

    showModal({
      title: doc.title,
      content: previewContainer,
      actions: [
        {
          label: 'Delete',
          className: 'btn-danger',
          onClick: async () => {
            closeModal();
            const ok = await confirmDialog({
              title: 'Delete Document?',
              message: `Remove "${doc.title}" permanently from your encrypted vault?`,
              confirmLabel: 'Delete',
              danger: true
            });
            if (ok) {
              await deleteDocument(doc.id, doc.title);
              docs = await getAllDocuments();
              renderList();
              showToast('Document removed');
            }
          }
        },
        attachmentBytes
          ? {
              label: 'Download File',
              className: 'btn-secondary',
              onClick: () =>
                exportDownloadFile(
                  doc.fileName || `${doc.title}.bin`,
                  doc.fileType || 'application/octet-stream',
                  attachmentBytes
                )
            }
          : null,
        {
          label: 'Edit',
          className: 'btn-primary',
          onClick: () => {
            closeModal();
            openDocumentForm(doc);
          }
        }
      ].filter(Boolean)
    });
  };

  // Header
  page.appendChild(
    el('div', { className: 'section-header', style: 'margin-bottom: 16px;' }, [
      el('div', {}, [
        el('span', { className: 'eyebrow-gold', text: 'Encrypted Storage' }),
        el('h1', { className: 'page-title', text: 'Family Vault' })
      ]),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          onClick: () => openDocumentForm(null)
        },
        [icon('plus', 18), 'Add Document']
      )
    ])
  );

  // Search & Sort Toolbar
  const searchIn = el('input', {
    type: 'search',
    className: 'input',
    placeholder: 'Search titles, notes, or tags…'
  });
  searchIn.addEventListener('input', () => {
    searchQuery = searchIn.value.trim().toLowerCase();
    renderList();
  });

  const sortSelect = el('select', { className: 'select', 'aria-label': 'Sort documents' }, [
    el('option', { value: 'newest', text: 'Newest' }),
    el('option', { value: 'title', text: 'Title A–Z' }),
    el('option', { value: 'expiry', text: 'Expiring Soon' })
  ]);
  sortSelect.addEventListener('change', () => {
    sortMode = sortSelect.value;
    renderList();
  });

  page.appendChild(el('div', { className: 'vault-toolbar' }, [searchIn, sortSelect]));

  // Category Filter Chips
  const chipRow = el('div', { className: 'chip-row', style: 'margin-bottom: 18px;' });
  const renderChips = () => {
    clear(chipRow);
    for (const cat of ['All', ...VAULT_CATEGORIES]) {
      const btn = el(
        'button',
        {
          type: 'button',
          className: `chip${selectedCategory === cat ? ' active' : ''}`,
          onClick: () => {
            selectedCategory = cat;
            renderChips();
            renderList();
          }
        },
        cat
      );
      chipRow.appendChild(btn);
    }
  };
  renderChips();
  page.appendChild(chipRow);
  page.appendChild(listRoot);

  function renderList() {
    clear(listRoot);
    let filtered = docs.filter((d) => {
      if (selectedCategory !== 'All' && d.category !== selectedCategory) return false;
      if (searchQuery) {
        const hay = `${d.title} ${d.category} ${d.description} ${(d.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    });

    if (sortMode === 'title') {
      filtered.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortMode === 'expiry') {
      filtered.sort((a, b) => {
        const da = a.expiryDate ? new Date(a.expiryDate).getTime() : Infinity;
        const db = b.expiryDate ? new Date(b.expiryDate).getTime() : Infinity;
        return da - db;
      });
    } else {
      filtered.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    }

    if (!filtered.length) {
      listRoot.appendChild(
        el('div', { className: 'empty-state' }, [
          el('div', { className: 'empty-state-icon' }, icon('folder', 26)),
          el('h3', { text: docs.length ? 'No matching documents' : 'Your private family vault is ready' }),
          el('p', {
            text: docs.length
              ? 'Try another search term or category filter.'
              : 'Store passports, birth certificates, insurance policies, and deeds safely on this device.'
          }),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary',
              onClick: () => openDocumentForm(null)
            },
            [icon('plus', 18), 'Add First Document']
          )
        ])
      );
      return;
    }

    const grid = el('div', { className: 'doc-grid' });
    for (const doc of filtered) {
      const card = el(
        'article',
        {
          className: 'vault-card interactive doc-card',
          tabIndex: 0,
          role: 'button',
          onClick: () => openPreview(doc),
          onKeydown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openPreview(doc);
            }
          }
        },
        [
          el('div', { className: 'doc-card-head' }, [
            el('div', {}, [
              el('span', { className: 'badge badge-navy', text: doc.category }),
              el('h3', { style: 'margin-top: 8px; font-size: 1.06rem;', text: doc.title })
            ]),
            doc.hasAttachment ? icon('file', 18) : null
          ]),
          doc.description
            ? el('p', {
                style:
                  'color: var(--text-secondary); font-size: 0.9rem; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;',
                text: doc.description
              })
            : null,
          el('div', { style: 'display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:auto;' }, [
            expiryBadge(doc.expiryDate) ||
              el('span', {
                style: 'font-size: 0.8rem; color: var(--text-muted);',
                text: `Updated ${formatDate(doc.updatedAt)}`
              }),
            icon('chevronRight', 18)
          ])
        ]
      );
      grid.appendChild(card);
    }
    listRoot.appendChild(grid);
  }

  renderList();
}
