// LifeProof Main Application Entry: Boot Flow, Navigation Chrome, Auto-Lock, Privacy Blur, and Service Worker

import {
  openDb,
  getUser,
  getSettings,
  requestPersistentStorage
} from './db.js';
import { isVaultUnlocked, lockVaultSession } from './crypto.js';
import { registerRoute, navigate, replaceRoute, setOnRouteChange, getCurrentRoute } from './router.js';
import {
  renderSplash,
  renderOnboarding,
  renderCreatePin,
  renderRecoveryPhraseSetup,
  renderQuickEmergencyCardSetup,
  renderLockScreen
} from './onboarding.js';
import { renderHome } from './home.js';
import { renderEmergencyCard, renderEmergencyMode } from './emergencyCard.js';
import { renderVault } from './vault.js';
import { renderSettings } from './settings.js';
import { el, clear, icon, setSoundEnabled, showToast } from './ui.js';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'vault', label: 'Vault', icon: 'folder' },
  { id: 'emergency', label: 'Emergency', icon: 'alert', isEmergency: true },
  { id: 'card', label: 'Card', icon: 'card' },
  { id: 'settings', label: 'Settings', icon: 'settings' }
];

let autoLockTimer = null;
let autoLockMinutes = 5;

function setNavVisible(visible) {
  const mobile = document.getElementById('mobile-nav');
  const sidebar = document.getElementById('desktop-sidebar');
  const stage = document.getElementById('main-stage');

  if (visible) {
    mobile?.classList.remove('hidden');
    sidebar?.classList.remove('hidden');
    stage?.classList.remove('no-nav');
  } else {
    mobile?.classList.add('hidden');
    sidebar?.classList.add('hidden');
    stage?.classList.add('no-nav');
  }
}

function renderNavigation(activeRoute) {
  const mobile = document.getElementById('mobile-nav');
  const sidebar = document.getElementById('desktop-sidebar');
  if (!mobile || !sidebar) return;

  clear(mobile);
  for (const item of NAV_ITEMS) {
    const isActive = activeRoute === item.id;
    mobile.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: `nav-item${item.isEmergency ? ' nav-item-emergency' : ''}${isActive ? ' active' : ''}`,
          'aria-current': isActive ? 'page' : null,
          onClick: () => navigate(item.id)
        },
        [icon(item.icon, item.isEmergency ? 22 : 20), el('span', { text: item.label })]
      )
    );
  }

  clear(sidebar);
  sidebar.appendChild(
    el('div', { className: 'sidebar-brand' }, [
      el('img', { src: './icons/icon-192.png', alt: 'LifeProof', className: 'sidebar-brand-mark' }),
      el('div', {}, [
        el('div', { style: 'font-weight:700; font-size:1.05rem;', text: 'LifeProof' }),
        el('div', { style: 'font-size:0.75rem; color:var(--accent-gold);', text: 'Offline Vault' })
      ])
    ])
  );

  for (const item of NAV_ITEMS) {
    const isActive = activeRoute === item.id;
    sidebar.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: `sidebar-nav-btn${item.isEmergency ? ' emergency' : ''}${isActive ? ' active' : ''}`,
          'aria-current': isActive ? 'page' : null,
          onClick: () => navigate(item.id)
        },
        [icon(item.icon, 20), el('span', { text: item.label })]
      )
    );
  }

  sidebar.appendChild(
    el('div', { className: 'sidebar-footer' }, [
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm btn-full',
          onClick: lockNow
        },
        [icon('lock', 16), 'Lock Vault']
      )
    ])
  );
}

function resetAutoLockTimer() {
  if (autoLockTimer) clearTimeout(autoLockTimer);
  if (!isVaultUnlocked()) return;
  const ms = Math.max(1, Number(autoLockMinutes || 5)) * 60 * 1000;
  autoLockTimer = setTimeout(() => {
    if (isVaultUnlocked()) {
      lockNow(true);
    }
  }, ms);
}

async function lockNow(dueToIdle = false) {
  lockVaultSession();
  setNavVisible(false);
  const stage = document.getElementById('main-stage');
  await renderLockScreen(stage, async () => {
    await enterUnlockedApp();
  });
  if (dueToIdle) {
    showToast('Vault locked after inactivity');
  }
}

async function enterUnlockedApp() {
  const settings = await getSettings();
  autoLockMinutes = settings.autoLockMinutes || 5;
  document.documentElement.setAttribute('data-theme', settings.theme || 'dark');
  setSoundEnabled(Boolean(settings.soundEffects));
  setNavVisible(true);
  resetAutoLockTimer();
  const hashTarget = window.location.hash.replace('#', '');
  const initialRoute = ['home', 'vault', 'emergency', 'card', 'settings'].includes(hashTarget)
    ? hashTarget
    : 'home';
  replaceRoute(initialRoute);
}

async function startFirstLaunchFlow() {
  setNavVisible(false);
  const stage = document.getElementById('main-stage');
  renderOnboarding(stage, () => {
    renderCreatePin(stage, (pin, wantBio) => {
      renderRecoveryPhraseSetup(stage, pin, wantBio, () => {
        renderQuickEmergencyCardSetup(stage, async () => {
          await enterUnlockedApp();
        });
      });
    });
  });
}

async function bootApp() {
  await openDb();
  const settings = await getSettings();
  document.documentElement.setAttribute('data-theme', settings.theme || 'dark');
  setSoundEnabled(Boolean(settings.soundEffects));
  autoLockMinutes = settings.autoLockMinutes || 5;

  registerRoute('home', (stage) => renderHome(stage, { onLockNow: () => lockNow(false) }));
  registerRoute('vault', (stage) => renderVault(stage));
  registerRoute('emergency', (stage) => renderEmergencyMode(stage));
  registerRoute('card', (stage) => renderEmergencyCard(stage));
  registerRoute('settings', (stage) =>
    renderSettings(stage, {
      onRestartApp: () => startFirstLaunchFlow()
    })
  );

  setOnRouteChange((routeName) => {
    const showChrome = ['home', 'vault', 'emergency', 'card', 'settings'].includes(routeName);
    setNavVisible(showChrome);
    if (showChrome) renderNavigation(routeName);
    resetAutoLockTimer();
  });

  const stage = document.getElementById('main-stage');
  setNavVisible(false);
  renderSplash(stage, async () => {
    const user = await getUser();
    if (!user) {
      await startFirstLaunchFlow();
    } else {
      await renderLockScreen(stage, async () => {
        await requestPersistentStorage();
        await enterUnlockedApp();
      });
    }
  });
}

// Inactivity & App Switcher Privacy Blur
['pointerdown', 'keydown', 'scroll'].forEach((evt) => {
  window.addEventListener(evt, resetAutoLockTimer, { passive: true });
});

document.addEventListener('visibilitychange', () => {
  const curtain = document.getElementById('privacy-curtain');
  if (!curtain) return;
  if (document.hidden && getCurrentRoute() !== 'emergency') {
    curtain.classList.remove('hidden');
  } else {
    curtain.classList.add('hidden');
  }
});

window.__lifeproofOnBackground = function () {
  const curtain = document.getElementById('privacy-curtain');
  if (curtain && getCurrentRoute() !== 'emergency') {
    curtain.classList.remove('hidden');
  }
};

// Register Offline Service Worker (where supported over https/localhost)
if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {
      // Native WebView asset loader handles offline serving directly
    });
  });
}

bootApp();
