// Client-side SPA Router with History Stack & Android BackHandler Integration

const routes = new Map();
let currentRoute = 'splash';
const routeHistory = [];
let onRouteChangeCallback = null;

export function registerRoute(name, renderer) {
  routes.set(name, renderer);
}

export function setOnRouteChange(cb) {
  onRouteChangeCallback = cb;
}

export function getCurrentRoute() {
  return currentRoute;
}

export function navigate(name, params = {}, { pushHistory = true } = {}) {
  if (!routes.has(name)) {
    name = 'home';
  }
  if (pushHistory && currentRoute && currentRoute !== name) {
    routeHistory.push({ name: currentRoute, params: {} });
    if (routeHistory.length > 25) routeHistory.shift();
  }
  currentRoute = name;
  if (onRouteChangeCallback) {
    onRouteChangeCallback(name, params);
  }
  renderRoute(name, params);
}

export function replaceRoute(name, params = {}) {
  routeHistory.length = 0;
  navigate(name, params, { pushHistory: false });
}

export function goBack() {
  if (routeHistory.length > 0) {
    const prev = routeHistory.pop();
    currentRoute = prev.name;
    if (onRouteChangeCallback) {
      onRouteChangeCallback(prev.name, prev.params);
    }
    renderRoute(prev.name, prev.params);
    return true;
  }
  if (currentRoute !== 'home' && ['card', 'vault', 'emergency', 'settings'].includes(currentRoute)) {
    navigate('home', {}, { pushHistory: false });
    return true;
  }
  return false;
}

export function renderRoute(name, params = {}) {
  const stage = document.getElementById('main-stage');
  const renderer = routes.get(name);
  if (!stage || !renderer) return;
  renderer(stage, params);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

window.__lifeproofHandleBack = function () {
  const modalRoot = document.getElementById('modal-root');
  if (modalRoot && !modalRoot.classList.contains('hidden')) {
    modalRoot.click();
    return true;
  }
  return goBack();
};
