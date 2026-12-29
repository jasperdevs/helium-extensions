const MAX = 6;
const STEP = 0.25;

async function hasEngine() {
  const found = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return found.length > 0;
}

async function engine(message) {
  return chrome.runtime.sendMessage({ to: 'engine', ...message });
}

async function getLevel(tabId) {
  if (!(await hasEngine())) return null;
  return (await engine({ type: 'get', tabId })).level;
}

function showBadge(tabId, level) {
  const text = level === null || level === 1 ? '' : String(Math.round(level * 100));
  // The tab can close before this runs.
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
}

async function setLevel(tabId, level) {
  level = Math.min(MAX, Math.max(0, level));
  if ((await getLevel(tabId)) === null) {
    if (!(await hasEngine())) {
      await chrome.offscreen.createDocument({
        url: 'engine.html',
        reasons: ['USER_MEDIA'],
        justification: 'Plays the tab audio back at the volume you pick.'
      });
    }
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
    const started = await engine({ type: 'start', tabId, streamId, level });
    if (started.error) throw new Error(started.error);
  } else {
    await engine({ type: 'set', tabId, level });
  }
  showBadge(tabId, level);
  return level;
}

async function reset(tabId) {
  if (await hasEngine()) {
    const { active } = await engine({ type: 'stop', tabId });
    if (!active) await chrome.offscreen.closeDocument();
  }
  showBadge(tabId, null);
  return null;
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
  const { type, tabId, level } = message;
  const jobs = {
    get: () => getLevel(tabId),
    set: () => setLevel(tabId, level),
    reset: () => reset(tabId)
  };
  if (!jobs[type]) return;
  inOrder(jobs[type]).then(
    (value) => reply({ level: value }),
    (error) => reply({ level: null, error: error.message })
  );
  return true;
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (!tab?.id) return;
  inOrder(async () => {
    if (command === 'reset') return reset(tab.id);
    const now = (await getLevel(tab.id)) ?? 1;
    return setLevel(tab.id, now + (command === 'louder' ? STEP : -STEP));
  }).catch((error) => console.warn(error.message));
});

// Badges clear when a page loads, but the boost carries on.
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status !== 'complete') return;
  inOrder(async () => {
    const level = await getLevel(tabId);
    if (level !== null) showBadge(tabId, level);
  });
});

// A boosted tab can't fill the screen by itself, so the window goes fullscreen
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

chrome.action.setBadgeBackgroundColor({ color: '#2f6fed' });
chrome.action.setBadgeTextColor({ color: '#ffffff' });
