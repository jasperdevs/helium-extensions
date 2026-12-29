// Returns the web address of a tab, or null for pages like settings.
export function siteOf(tab) {
  try {
    const url = new URL(tab.url);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export async function clearSite(tab, { files = true, data = false, cookies = false } = {}) {
  const site = siteOf(tab);
  if (!site) throw new Error('Not a website');
  const what = {};
  if (files) Object.assign(what, { cache: true, cacheStorage: true });
  if (data) Object.assign(what, { localStorage: true, indexedDB: true, serviceWorkers: true, fileSystems: true });
  if (cookies) what.cookies = true;
  await chrome.browsingData.remove({ origins: [site.origin] }, what);
  await chrome.tabs.reload(tab.id, { bypassCache: true });
}

export async function clearEverywhere(hours) {
  const since = hours ? Date.now() - hours * 3600000 : 0;
  await chrome.browsingData.remove({ since }, { cache: true });
}
