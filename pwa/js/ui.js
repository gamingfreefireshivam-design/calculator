// Safe DOM, Icons, Modals, Toasts, Haptics, and Platform Bridge Utilities

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_PATHS = {
  shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
  shieldCheck: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'M9 12l2 2 4-4'],
  lock: ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14v10H5z'],
  unlock: ['M7 11V7a5 5 0 0 1 9.9-1', 'M5 11h14v10H5z'],
  home: ['M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  folder: ['M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  alert: ['M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z', 'M12 9v4', 'M12 17h.01'],
  card: ['M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z', 'M6 10h4', 'M6 14h8'],
  settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'],
  phone: ['M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z'],
  plus: ['M12 5v14', 'M5 12h14'],
  search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.35-4.35'],
  download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12'],
  share: ['M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8', 'M16 6l-4-4-4 4', 'M12 2v13'],
  qr: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M3 14h7v7H3z', 'M14 14h3v3h-3z', 'M18 18h3v3h-3z'],
  trash: ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'],
  edit: ['M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7', 'M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z'],
  chevronRight: ['M9 18l6-6-6-6'],
  arrowLeft: ['M19 12H5', 'M12 19l-7-7 7-7'],
  fingerprint: ['M12 11c0 3.517-1.009 6.799-2.753 9.571', 'M6.34 17A8 8 0 0 1 12 4a8 8 0 0 1 7.6 5.5', 'M9 11a3 3 0 0 1 6 0c0 2.5-.5 5-1.5 7.5', 'M17.5 13c-.3 2.5-1.1 4.9-2.3 7'],
  printer: ['M6 9V2h12v7', 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2', 'M6 14h12v8H6z'],
  heart: ['M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z'],
  close: ['M18 6L6 18', 'M6 6l12 12'],
  check: ['M20 6L9 17l-5-5'],
  file: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6'],
  backspace: ['M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z', 'M18 9l-6 6', 'M12 9l6 6']
};

export function icon(name, size = 20, className = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);

  const paths = ICON_PATHS[name] || ICON_PATHS.shield;
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

export function clear(node) {
  while (node && node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === undefined || val === null || val === false) continue;
      if (key === 'className') {
        node.className = val;
      } else if (key === 'text') {
        node.textContent = String(val);
      } else if (key === 'dataset' && typeof val === 'object') {
        for (const [dk, dv] of Object.entries(val)) {
          node.dataset[dk] = String(dv);
        }
      } else if (key.startsWith('on') && typeof val === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (key === 'checked' || key === 'disabled' || key === 'selected' || key === 'required') {
        node[key] = Boolean(val);
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
    } else if (child instanceof Node) {
      node.appendChild(child);
    }
  }
  return node;
}

export function vibrate(ms = 12) {
  try {
    if (window.LifeProofNative?.vibrate) {
      window.LifeProofNative.vibrate(ms);
    } else if (navigator.vibrate) {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported vibration
  }
}

let soundEnabled = false;
export function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
}

export function playSoftTone(type = 'tap') {
  if (!soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = type === 'unlock' ? 580 : type === 'error' ? 220 : 440;
    gain.gain.setValueAtTime(0.03, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  } catch {
    // Ignore audio errors
  }
}

export function showToast(message, isError = false) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const toast = el('div', { className: `toast${isError ? ' toast-error' : ''}` }, [
    icon(isError ? 'alert' : 'check', 18),
    el('span', { text: message })
  ]);
  root.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 180ms ease';
    setTimeout(() => toast.remove(), 200);
  }, 3200);
}

let activeModalClose = null;

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.classList.add('hidden');
  clear(root);
  if (activeModalClose) {
    const fn = activeModalClose;
    activeModalClose = null;
    fn();
  }
}

export function showModal({ title, content, actions = [], closeable = true, onClose = null }) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  clear(root);
  activeModalClose = onClose;

  const header = el('div', { className: 'modal-header' }, [
    el('h2', { className: 'modal-title', text: title }),
    closeable
      ? el(
          'button',
          {
            type: 'button',
            className: 'icon-btn',
            'aria-label': 'Close dialog',
            onClick: () => closeModal()
          },
          icon('close', 18)
        )
      : null
  ]);

  const body = el('div', { className: 'modal-body' }, content);
  const footer =
    actions.length > 0
      ? el(
          'div',
          { className: 'modal-actions' },
          actions.map((act) =>
            el(
              'button',
              {
                type: 'button',
                className: `btn ${act.className || 'btn-secondary'}`,
                onClick: () => act.onClick?.()
              },
              act.label
            )
          )
        )
      : null;

  const panel = el('div', { className: 'modal-panel' }, [header, body, footer]);
  root.appendChild(panel);
  root.classList.remove('hidden');

  const onBackdrop = (e) => {
    if (e.target === root && closeable) {
      root.removeEventListener('click', onBackdrop);
      closeModal();
    }
  };
  root.addEventListener('click', onBackdrop);
}

export function confirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  requireWord = ''
}) {
  return new Promise((resolve) => {
    let inputNode = null;
    const contentNodes = [
      el('p', {
        style: 'color: var(--text-secondary); line-height: 1.55; margin-bottom: 14px;',
        text: message
      })
    ];
    if (requireWord) {
      inputNode = el('input', {
        type: 'text',
        className: 'input',
        placeholder: `Type ${requireWord} to confirm`,
        autocomplete: 'off'
      });
      contentNodes.push(
        el('div', { className: 'field-group' }, [
          el('label', { className: 'field-label', text: `Type "${requireWord}" to continue` }),
          inputNode
        ])
      );
    }

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(val);
    };

    showModal({
      title,
      content: contentNodes,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
      actions: [
        {
          label: 'Cancel',
          className: 'btn-secondary',
          onClick: () => finish(false)
        },
        {
          label: confirmLabel,
          className: danger ? 'btn-danger' : 'btn-primary',
          onClick: () => {
            if (requireWord && inputNode) {
              if (inputNode.value.trim().toUpperCase() !== requireWord.toUpperCase()) {
                inputNode.classList.add('input-error');
                showToast(`Please type ${requireWord} to confirm`, true);
                return;
              }
            }
            finish(true);
          }
        }
      ]
    });
  });
}

export function getGreeting(name) {
  const hr = new Date().getHours();
  const prefix = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${prefix}, ${name}` : prefix;
}

export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function daysUntil(iso) {
  if (!iso) return null;
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 86400000);
}

export function daysAgo(iso) {
  if (!iso) return null;
  const past = new Date(iso);
  if (Number.isNaN(past.getTime())) return null;
  return Math.max(0, Math.floor((Date.now() - past.getTime()) / 86400000));
}

export function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUint8(b64) {
  const clean = b64.includes('base64,') ? b64.split('base64,')[1] : b64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function exportDownloadFile(filename, mimeType, data) {
  const bytes =
    data instanceof Uint8Array
      ? data
      : typeof data === 'string'
        ? new TextEncoder().encode(data)
        : new Uint8Array(data);

  if (window.LifeProofNative?.saveExportFile) {
    const b64 = uint8ToBase64(bytes);
    window.LifeProofNative.saveExportFile(filename, mimeType, b64);
    return;
  }

  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  showToast(`Downloaded ${filename}`);
}

export async function shareExportFile(filename, mimeType, data) {
  const bytes =
    data instanceof Uint8Array
      ? data
      : typeof data === 'string'
        ? new TextEncoder().encode(data)
        : new Uint8Array(data);

  if (window.LifeProofNative?.shareExportFile) {
    window.LifeProofNative.shareExportFile(filename, mimeType, uint8ToBase64(bytes));
    return;
  }

  const file = new File([bytes], filename, { type: mimeType });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ title: 'LifeProof Emergency Record', files: [file] });
      return;
    } catch {
      // User cancelled or fallback
    }
  }
  await exportDownloadFile(filename, mimeType, bytes);
}

export function dialPhone(phone) {
  const clean = String(phone || '').trim();
  if (!clean) return;
  vibrate(15);
  if (window.LifeProofNative?.dialPhone) {
    window.LifeProofNative.dialPhone(clean);
  } else {
    window.location.href = `tel:${encodeURIComponent(clean)}`;
  }
}

export function printNode(node) {
  const printRoot = document.getElementById('print-root');
  if (!printRoot) return;
  clear(printRoot);
  printRoot.appendChild(node);
  if (window.LifeProofNative?.printCurrentPage) {
    window.LifeProofNative.printCurrentPage();
  } else {
    window.print();
  }
}
