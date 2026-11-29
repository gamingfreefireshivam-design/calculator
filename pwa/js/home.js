// Home Dashboard: Greeting, Emergency Mode CTA, Readiness Ring + Gap Finder, Backup Reminder, Quick Actions, Activity

import {
  getPrimaryEmergencyCard,
  getAllDocuments,
  getUser,
  getSettings,
  getRecentActivity,
  getDuressSession
} from './db.js';
import { computeReadiness } from './score.js';
import { buildEmergencyPdfBytes } from './pdf.js';
import { openEncryptedBackupModal } from './backup.js';
import {
  el,
  clear,
  icon,
  getGreeting,
  formatDate,
  exportDownloadFile,
  showToast
} from './ui.js';
import { navigate } from './router.js';

function createReadinessRing(score) {
  const ns = 'http://www.w3.org/2000/svg';
  const r = 46;
  const circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;

  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '116');
  svg.setAttribute('height', '116');
  svg.setAttribute('viewBox', '0 0 116 116');

  const track = document.createElementNS(ns, 'circle');
  track.setAttribute('cx', '58');
  track.setAttribute('cy', '58');
  track.setAttribute('r', String(r));
  track.setAttribute('fill', 'none');
  track.setAttribute('stroke', 'rgba(255,255,255,0.1)');
  track.setAttribute('stroke-width', '10');

  const prog = document.createElementNS(ns, 'circle');
  prog.setAttribute('cx', '58');
  prog.setAttribute('cy', '58');
  prog.setAttribute('r', String(r));
  prog.setAttribute('fill', 'none');
  prog.setAttribute('stroke', score >= 85 ? '#34D399' : '#D6B982');
  prog.setAttribute('stroke-width', '10');
  prog.setAttribute('stroke-linecap', 'round');
  prog.setAttribute('stroke-dasharray', String(circ));
  prog.setAttribute('stroke-dashoffset', String(offset));
  prog.setAttribute('transform', 'rotate(-90 58 58)');

  svg.appendChild(track);
  svg.appendChild(prog);

  return el('div', { className: 'ring-wrap' }, [
    svg,
    el('div', { className: 'ring-center' }, [
      el('div', { className: 'ring-pct', text: `${score}%` }),
      el('div', { className: 'ring-label', text: 'Ready' })
    ])
  ]);
}

export async function renderHome(container, { onLockNow } = {}) {
  clear(container);
  const page = el('div', { className: 'page-container' });
  container.appendChild(page);

  const [user, card, docs, settings, activity] = await Promise.all([
    getUser(),
    getPrimaryEmergencyCard(),
    getAllDocuments(),
    getSettings(),
    getRecentActivity(5)
  ]);

  const isDuress = getDuressSession();
  const displayName = isDuress ? '' : card?.fullName || user?.name || '';
  const firstName = displayName ? displayName.trim().split(/\s+/)[0] : '';

  const readiness = computeReadiness({ card, documents: docs, user, settings });

  // Top Header
  page.appendChild(
    el('header', { className: 'home-topbar' }, [
      el('div', {}, [
        el('span', { className: 'eyebrow-gold', text: 'Your family can act in 60 seconds' }),
        el('h1', { className: 'page-title', text: getGreeting(firstName) })
      ]),
      el('div', { className: 'topbar-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'icon-btn',
            'aria-label': 'Lock vault now',
            title: 'Lock Vault',
            onClick: () => onLockNow?.()
          },
          icon('lock', 20)
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'icon-btn',
            'aria-label': 'Open settings',
            title: 'Settings',
            onClick: () => navigate('settings')
          },
          icon('settings', 20)
        )
      ])
    ])
  );

  // Large Red Emergency Mode Button
  page.appendChild(
    el(
      'button',
      {
        type: 'button',
        className: 'emergency-banner-btn',
        onClick: () => navigate('emergency')
      },
      [
        el('div', { style: 'display:flex; align-items:center; gap:14px;' }, [
          el(
            'div',
            {
              style:
                'width:48px; height:48px; border-radius:16px; background:rgba(255,255,255,0.18); display:flex; align-items:center; justify-content:center; flex-shrink:0;'
            },
            icon('alert', 24)
          ),
          el('div', {}, [
            el('div', { style: 'font-size:1.15rem; font-weight:700;', text: 'Emergency Mode' }),
            el('div', {
              style: 'font-size:0.88rem; opacity:0.92;',
              text: `Call ${settings.emergencyNumber || '911'}, contact family & show critical medical facts`
            })
          ])
        ]),
        icon('chevronRight', 22)
      ]
    )
  );

  // Readiness Ring + Fix Now
  const topGaps = readiness.gaps.slice(0, 4);
  const gapSummary =
    topGaps.length === 0
      ? 'Your core emergency profile and encrypted vault are in great shape.'
      : `${readiness.score}% ready. Complete ${topGaps.length} key step${topGaps.length > 1 ? 's' : ''} to strengthen your family’s plan.`;

  const readinessSection = el('section', { className: 'vault-card vault-card-gold', style: 'margin-bottom: 18px;' }, [
    el('div', { className: 'readiness-card', style: 'margin-bottom: 0;' }, [
      createReadinessRing(readiness.score),
      el('div', {}, [
        el('h2', { style: 'font-size:1.12rem; font-weight:700; margin-bottom:6px;', text: 'Emergency Readiness' }),
        el('p', { style: 'color: var(--text-secondary); font-size:0.93rem; margin-bottom:12px;', text: gapSummary }),
        topGaps.length > 0
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-gold btn-sm',
                onClick: () => navigate(topGaps[0].route)
              },
              'Fix now'
            )
          : el('span', { className: 'badge badge-ok', text: 'Prepared & Protected' })
      ])
    ])
  ]);

  if (topGaps.length > 0 || readiness.smartWarnings.length > 0) {
    const gapList = el('div', { style: 'margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border-subtle);' });
    for (const w of readiness.smartWarnings.slice(0, 3)) {
      gapList.appendChild(
        el('div', { className: 'gap-item' }, [
          el('div', { style: 'display:flex; align-items:center; gap:8px; color: var(--status-warn); font-size:0.9rem;' }, [
            icon('alert', 16),
            el('span', { text: w.text })
          ]),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => navigate(w.route)
            },
            w.cta
          )
        ])
      );
    }
    for (const g of topGaps) {
      gapList.appendChild(
        el('div', { className: 'gap-item' }, [
          el('span', { style: 'font-size:0.92rem; color: var(--text-secondary);', text: g.label }),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => navigate(g.route)
            },
            g.cta
          )
        ])
      );
    }
    readinessSection.appendChild(gapList);
  }
  page.appendChild(readinessSection);

  // Backup Status & 30-Day Reminder
  const needsBackup = readiness.backupDaysAgo === null || readiness.backupDaysAgo > 30;
  const backupText =
    readiness.backupDaysAgo === null
      ? 'No encrypted backup saved yet'
      : readiness.backupDaysAgo === 0
        ? 'Last backup: Today'
        : `Last backup: ${readiness.backupDaysAgo} days ago`;

  page.appendChild(
    el(
      'section',
      {
        className: `vault-card${needsBackup ? ' vault-card-gold' : ''}`,
        style: 'margin-bottom: 18px; display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap;'
      },
      [
        el('div', {}, [
          el('div', { style: 'display:flex; align-items:center; gap:8px;' }, [
            el('span', {
              className: `badge ${needsBackup ? 'badge-warn' : 'badge-ok'}`,
              text: needsBackup ? 'Backup Recommended' : 'Backup Up To Date'
            })
          ]),
          el('p', { style: 'margin-top:6px; font-weight:600;', text: backupText }),
          el('p', {
            style: 'font-size:0.84rem; color: var(--text-muted);',
            text: 'Browsers can clear storage if a device runs low on space. Keep an encrypted .lifeproof copy.'
          })
        ]),
        el(
          'button',
          {
            type: 'button',
            className: `btn ${needsBackup ? 'btn-gold' : 'btn-secondary'} btn-sm`,
            onClick: () => openEncryptedBackupModal(() => renderHome(container, { onLockNow }))
          },
          [icon('download', 16), 'Back up now']
        )
      ]
    )
  );

  // Quick Actions
  page.appendChild(
    el('div', { className: 'section-header' }, [
      el('span', { className: 'section-title', text: 'Quick Actions' })
    ])
  );

  page.appendChild(
    el('div', { className: 'quick-grid' }, [
      el(
        'button',
        { type: 'button', className: 'quick-tile', onClick: () => navigate('card') },
        [
          el('div', { className: 'quick-tile-icon' }, icon('card', 20)),
          el('div', { style: 'font-weight:700;', text: 'Emergency Card' }),
          el('div', { style: 'font-size:0.8rem; color:var(--text-muted);', text: 'Medical & QR' })
        ]
      ),
      el(
        'button',
        { type: 'button', className: 'quick-tile', onClick: () => navigate('vault') },
        [
          el('div', { className: 'quick-tile-icon' }, icon('folder', 20)),
          el('div', { style: 'font-weight:700;', text: 'Family Vault' }),
          el('div', { style: 'font-size:0.8rem; color:var(--text-muted);', text: `${docs.length} document${docs.length === 1 ? '' : 's'}` })
        ]
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'quick-tile',
          onClick: async () => {
            const pdf = buildEmergencyPdfBytes(card, docs, settings);
            await exportDownloadFile('LifeProof-Emergency-Report.pdf', 'application/pdf', pdf);
          }
        },
        [
          el('div', { className: 'quick-tile-icon' }, icon('download', 20)),
          el('div', { style: 'font-weight:700;', text: 'Export PDF' }),
          el('div', { style: 'font-size:0.8rem; color:var(--text-muted);', text: 'Offline report' })
        ]
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'quick-tile',
          onClick: () => openEncryptedBackupModal(() => renderHome(container, { onLockNow }))
        },
        [
          el('div', { className: 'quick-tile-icon' }, icon('shieldCheck', 20)),
          el('div', { style: 'font-weight:700;', text: 'Encrypted Backup' }),
          el('div', { style: 'font-size:0.8rem; color:var(--text-muted);', text: 'AES-256 export' })
        ]
      )
    ])
  );

  // Security Status & Recent Activity
  page.appendChild(
    el('div', { className: 'grid-2' }, [
      el('section', { className: 'vault-card' }, [
        el('div', { className: 'section-header' }, [
          el('span', { className: 'section-title', text: 'Security Status' }),
          el('span', { className: 'badge badge-ok', text: 'Offline Encrypted' })
        ]),
        el('p', {
          style: 'font-size:0.92rem; color: var(--text-secondary); margin-bottom:10px;',
          text: 'All sensitive records are encrypted locally with AES-256-GCM. Zero data leaves this device.'
        }),
        el('div', { style: 'display:flex; gap:8px; flex-wrap:wrap;' }, [
          el('span', { className: 'badge badge-neutral', text: `Auto-lock: ${settings.autoLockMinutes || 5} min` }),
          el('span', {
            className: 'badge badge-neutral',
            text: settings.biometricsEnabled ? 'Biometrics: On' : 'PIN Lock Active'
          })
        ])
      ]),
      el('section', { className: 'vault-card' }, [
        el('div', { className: 'section-header' }, [
          el('span', { className: 'section-title', text: 'Recent Activity' })
        ]),
        activity.length
          ? el(
              'div',
              { style: 'display:flex; flex-direction:column; gap:8px;' },
              activity.map((a) =>
                el('div', { style: 'display:flex; justify-content:space-between; gap:10px; font-size:0.88rem;' }, [
                  el('span', { text: a.action }),
                  el('span', { style: 'color:var(--text-muted); flex-shrink:0;', text: formatDate(a.timestamp) })
                ])
              )
            )
          : el('p', {
              style: 'color: var(--text-muted); font-size:0.9rem;',
              text: 'Your recent vault updates will appear here.'
            })
      ])
    ])
  );

  // Silent unused import check helper
  void showToast;
}
