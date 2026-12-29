const thisTab = document.getElementById('this-tab');
const always = document.getElementById('always');
const message = document.getElementById('message');
const shortName = (host) => host?.replace(/^www\./, '') ?? '';
const ask = (type, data) => chrome.runtime.sendMessage({ to: 'background', type, ...data });

function showSite(box, { host, title, url }) {
  const tile = box.querySelector('.tile');
  tile.textContent = shortName(host)[0] ?? '–';
  if (host) {
    // The browser's own saved copy of the site's icon, so nothing is downloaded.
    const icon = new Image();
    icon.alt = '';
    icon.onload = () => tile.replaceChildren(icon);
    icon.src = chrome.runtime.getURL(`_favicon/?${new URLSearchParams({ pageUrl: url ?? `https://${host}/`, size: 32 })}`);
  }
  box.querySelector('b').textContent = title || shortName(host) || 'This tab';
  box.querySelector('small').textContent = shortName(host);
}

// Adds a mute button, slider and number to a box, and keeps them in step.
function addControl(box, tabId, level, onError) {
  box.querySelector('.site').after(document.getElementById('control').content.cloneNode(true));
  const slider = box.querySelector('.level');
  const number = box.querySelector('.percent');
  const mute = box.querySelector('.mute');
  slider.setAttribute('aria-label', `Volume for ${box.querySelector('b').textContent}`);
  let current;
  let beforeMute = 100;
  let dragging = false;
  let sending = false;
  let next = null;

  function show(percent) {
    current = percent;
    if (percent) beforeMute = percent;
    slider.value = percent;
    slider.parentNode.style.setProperty('--at', percent / 600);
    number.value = `${percent}%`;
    mute.classList.toggle('muted', !percent);
    mute.setAttribute('aria-pressed', !percent);
    for (const button of box.querySelectorAll('[data-level]')) {
      button.setAttribute('aria-pressed', Number(button.dataset.level) === percent);
    }
  }

  // Sends only the newest level while the last one is still being applied.
  async function set(percent) {
    show(Math.min(600, Math.max(0, Math.round(percent))));
    next = current;
    if (sending) return;
    sending = true;
    while (next !== null) {
      const value = next;
      next = null;
      const { error } = await ask('set', { tabId, level: value / 100 });
      if (error) {
        next = null;
        show(100);
        onError();
      }
    }
    sending = false;
  }

  slider.addEventListener('pointerdown', () => { dragging = true; });
  slider.addEventListener('pointerup', () => { dragging = false; });
  slider.addEventListener('input', () => {
    const value = Number(slider.value);
    set(dragging && Math.abs(value - 100) < 13 ? 100 : value);
  });
  mute.addEventListener('click', () => set(current ? 0 : beforeMute));
  number.addEventListener('focus', () => number.select());
  number.addEventListener('change', () => {
    const typed = parseFloat(number.value);
    if (Number.isNaN(typed)) show(current);
    else set(typed);
  });
  number.addEventListener('keydown', (event) => { if (event.key === 'Enter') number.blur(); });
  box.addEventListener('wheel', (event) => {
    event.preventDefault();
    if (event.deltaY) set(current - Math.sign(event.deltaY) * 10);
  }, { passive: false });
  for (const button of box.querySelectorAll('[data-level]')) {
    button.addEventListener('click', () => set(Number(button.dataset.level)));
  }
  show(Math.round(level * 100));
  return { set, mute, get level() { return current / 100; }, get percent() { return current; } };
}

(async () => {
  const [{ id: tabId }] = await chrome.tabs.query({ active: true, currentWindow: true });
  const site = await ask('status', { tabId });
  const { host, level, always: isAlways, others } = site;
  showSite(thisTab, site);
  const control = addControl(thisTab, tabId, level, () => {
    message.textContent = "This page's sound can't be changed.";
    message.hidden = false;
  });

  document.getElementById('always-row').hidden = !host;
  document.getElementById('host').textContent = shortName(host);
  always.checked = isAlways;
  always.addEventListener('change', async () => {
    if (!always.checked) return ask('alwaysOff', { host });
    const choice = { tabId, host, level: control.level };
    // Not awaited: Chrome only allows the request right after a click.
    chrome.storage.session.set({ pending: choice });
    const allowed = await chrome.permissions.request({ origins: [`*://${host}/*`] });
    if (allowed) await ask('alwaysOn', choice);
    chrome.storage.session.remove('pending');
    always.checked = allowed;
  });

  const list = document.getElementById('others');
  for (const other of others) {
    const card = document.getElementById('other').content.cloneNode(true).firstElementChild;
    showSite(card, other);
    const otherControl = addControl(card, other.tabId, other.level, () => card.remove());
    card.querySelector('.off').addEventListener('click', async () => {
      await otherControl.set(100);
      card.remove();
      list.hidden = !list.querySelector('.card');
    });
    list.append(card);
  }
  list.hidden = !others.length;

  document.addEventListener('keydown', (event) => {
    if (event.target.matches('.percent') || event.ctrlKey || event.altKey || event.metaKey) return;
    const steps = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 };
    if (/^[0-6]$/.test(event.key)) control.set(Number(event.key) * 100);
    else if (event.key.toLowerCase() === 'm') control.mute.click();
    else if (steps[event.key] && !event.target.matches('.level')) control.set(control.percent + steps[event.key]);
    else return;
    event.preventDefault();
  });
})();
