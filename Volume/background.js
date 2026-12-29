// A tab is boosted in one of two ways:
//   "tab"  - Chrome hands us the tab's sound. Works everywhere, but only after a click.
//   "page" - boost.js runs inside a site the user chose to always boost. Starts by itself.
const MAX = 6;
const STEP = 0.25;

function hostOf(tab) {
  try {
    const url = new URL(tab.url);
    return /^https?:$/.test(url.protocol) ? url.hostname : null;
  } catch {
    return null;
  }
}

const boostedTabs = async () => (await chrome.storage.session.get('boosted')).boosted ?? {};
const savedSites = async () => (await chrome.storage.local.get('sites')).sites ?? {};
const askPage = (tabId, message) => chrome.tabs.sendMessage(tabId, { to: 'page', ...message }).catch(() => null);
const askEngine = (message) => chrome.runtime.sendMessage({ to: 'engine', ...message });

async function remember(tabId, entry) {
  const boosted = await boostedTabs();
  if (entry) boosted[tabId] = entry;
  else delete boosted[tabId];
  await chrome.storage.session.set({ boosted });
  const text = entry ? String(Math.round(entry.level * 100)) : '';
  // The tab may already be closed.
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
}

async function hasEngine() {
  return (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0;
}

async function startCapture(tabId, level) {
  if (!(await hasEngine())) {
    await chrome.offscreen.createDocument({
      url: 'engine.html',
      reasons: ['USER_MEDIA'],
      justification: 'Plays the tab audio back at the volume you pick.'
    });
  }
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
  const { error } = await askEngine({ type: 'start', tabId, streamId, level });
  if (error) throw new Error(error);
}

async function stopCapture(tabId) {
  if (!(await hasEngine())) return;
  const { active } = await askEngine({ type: 'stop', tabId });
  if (!active) await chrome.offscreen.closeDocument();
}

// Waits for the slider to settle, so a drag is one write to disk instead of many.
let saveTimer;
function saveSoon(host, level) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => inOrder(async () => {
    const sites = await savedSites();
    if (!(host in sites)) return;
    sites[host] = level;
    await chrome.storage.local.set({ sites });
  }), 250);
}

async function setLevel(tabId, level) {
  level = Math.min(MAX, Math.max(0, level));
  const [boosted, sites, tab] = await Promise.all([boostedTabs(), savedSites(), chrome.tabs.get(tabId)]);
  const now = boosted[tabId];
  const host = hostOf(tab) ?? now?.host;

  // Muting or going back to normal is for now, not for every visit.
  if (host in sites && level !== 0 && level !== 1) saveSoon(host, level);

  let via = now?.via;
  if (via !== 'tab') via = (await askPage(tabId, { type: 'set', level }))?.handled ? 'page' : null;
  if (via !== 'page') {
    if (level === 1) await stopCapture(tabId);
    else if (via === 'tab') await askEngine({ type: 'set', tabId, level });
    else {
      // Stop the page boosting too, or the two would stack.
      await askPage(tabId, { type: 'release' });
      await startCapture(tabId, level);
      via = 'tab';
    }
  }
  await remember(tabId, level === 1 ? null : { level, via, host, title: tab.title ?? now?.title, url: tab.url ?? now?.url });
}

const scriptFor = (host) => ({ id: `site-${host}`, js: ['boost.js'], matches: [`*://${host}/*`], runAt: 'document_start' });

async function alwaysOn(tabId, host, level) {
  clearTimeout(saveTimer);
  const sites = await savedSites();
  sites[host] = level;
  await chrome.storage.local.set({ sites });
  await registerSites();
  await chrome.scripting.executeScript({ target: { tabId }, files: ['boost.js'] });
  const now = (await boostedTabs())[tabId];
  if (now?.via === 'tab' && (await askPage(tabId, { type: 'can' }))?.handled) {
    await stopCapture(tabId);
    await remember(tabId, null);
    await setLevel(tabId, level);
  }
}

async function alwaysOff(host) {
  const sites = await savedSites();
  delete sites[host];
  await chrome.storage.local.set({ sites });
  await registerSites();
  await chrome.permissions.remove({ origins: [`*://${host}/*`] }).catch(() => {});
}

// Keeps the scripts Chrome runs in step with the saved sites and what the user allows.
async function registerSites() {
  const wanted = [];
  for (const host of Object.keys(await savedSites())) {
    if (await chrome.permissions.contains({ origins: [`*://${host}/*`] })) wanted.push(scriptFor(host));
  }
  const have = (await chrome.scripting.getRegisteredContentScripts()).map((script) => script.id);
  const extra = have.filter((id) => !wanted.some((script) => script.id === id));
  const missing = wanted.filter((script) => !have.includes(script.id));
  if (extra.length) await chrome.scripting.unregisterContentScripts({ ids: extra });
  if (missing.length) await chrome.scripting.registerContentScripts(missing);
}

async function status(tabId) {
  const [boosted, sites, tab] = await Promise.all([boostedTabs(), savedSites(), chrome.tabs.get(tabId)]);
  const host = hostOf(tab);
  const others = Object.entries(boosted)
    .filter(([id]) => Number(id) !== tabId)
    .map(([id, { level, host, title, url }]) => ({ tabId: Number(id), level, host, title, url }));
  return {
    title: tab.title,
    url: tab.url,
    host,
    level: boosted[tabId]?.level ?? 1,
    always: host in sites && (await chrome.permissions.contains({ origins: [`*://${host}/*`] })),
    others
  };
}

// One change at a time, so quick slider moves can't start two captures.
let queue = Promise.resolve();
function inOrder(job) {
  const result = queue.then(job);
  queue = result.catch(() => {});
  return result;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.to !== 'background' || sender.id !== chrome.runtime.id) return;
  const { type, tabId, level, host } = message;
  const jobs = {
    status: () => status(tabId),
    set: () => setLevel(tabId, level),
    alwaysOn: () => alwaysOn(tabId, host, level),
    alwaysOff: () => alwaysOff(host),
    // From boost.js: what level should this page start at?
    hello: async () => {
      const captured = (await boostedTabs())[sender.tab.id]?.via === 'tab';
      return { level: captured ? 1 : (await savedSites())[host] ?? 1 };
    },
    boosting: () => remember(sender.tab.id, { level, via: 'page', host, title: sender.tab.title, url: sender.url })
  };
  if (!Object.hasOwn(jobs, type)) return;
  inOrder(jobs[type]).then((value) => reply(value ?? {}), (error) => reply({ error: error.message }));
  return true;
});

// Chrome's permission box can close the popup, so the switch is finished here.
chrome.permissions.onAdded.addListener(() => inOrder(async () => {
  const { pending } = await chrome.storage.session.get('pending');
  if (!pending) return;
  await chrome.storage.session.remove('pending');
  if (await chrome.permissions.contains({ origins: [`*://${pending.host}/*`] })) {
    await alwaysOn(pending.tabId, pending.host, pending.level);
  }
}));
chrome.permissions.onRemoved.addListener(() => inOrder(registerSites));
chrome.runtime.onInstalled.addListener(() => inOrder(registerSites));
chrome.runtime.onStartup.addListener(() => inOrder(registerSites));

chrome.commands.onCommand.addListener((command, tab) => {
  if (!tab?.id) return;
  inOrder(async () => {
    const now = (await boostedTabs())[tab.id]?.level ?? 1;
    const change = { louder: STEP, quieter: -STEP };
    await setLevel(tab.id, command === 'reset' ? 1 : now + change[command]);
  }).catch((error) => console.warn(error.message));
});

// Badges clear when a page loads. A captured tab is still boosted; a page may not be.
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status !== 'complete') return;
  inOrder(async () => {
    const entry = (await boostedTabs())[tabId];
    if (!entry) return;
    if (entry.via === 'page' && !(await askPage(tabId, { type: 'can' }))?.handled) return remember(tabId, null);
    await remember(tabId, { ...entry, title: tab.title ?? entry.title, host: hostOf(tab) ?? entry.host, url: tab.url ?? entry.url });
  });
});
chrome.tabs.onRemoved.addListener((tabId) => inOrder(async () => {
  const entry = (await boostedTabs())[tabId];
  if (!entry) return;
  if (entry.via === 'tab') await stopCapture(tabId);
  await remember(tabId, null);
}));

// A captured tab can't fill the screen by itself, so the window goes fullscreen
// with it, then returns to how it was.
chrome.tabCapture.onStatusChanged.addListener(({ tabId, status, fullscreen }) => {
  inOrder(async () => {
    const key = `window-before-${tabId}`;
    const before = (await chrome.storage.session.get(key))[key];
    const wantsFull = fullscreen && status === 'active';
    if (wantsFull === Boolean(before)) return;
    if (wantsFull) {
      const { windowId } = await chrome.tabs.get(tabId);
      const { state } = await chrome.windows.get(windowId);
      await chrome.storage.session.set({ [key]: { windowId, state } });
      await chrome.windows.update(windowId, { state: 'fullscreen' });
    } else {
      await chrome.storage.session.remove(key);
      await chrome.windows.update(before.windowId, { state: before.state });
    }
  }).catch((error) => console.warn(error.message));
});

chrome.action.setBadgeBackgroundColor({ color: '#1a6fe0' });
chrome.action.setBadgeTextColor({ color: '#ffffff' });
