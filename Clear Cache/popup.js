import { siteOf, clearSite, clearEverywhere } from './clear.js';

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const host = siteOf(tab)?.hostname.replace(/^www\./, '');
const buttons = [...document.querySelectorAll('[data-action]')];

const actions = {
  refresh: () => clearSite(tab),
  reset: () => clearSite(tab, { data: true }),
  fresh: () => clearSite(tab, { data: true, cookies: true }),
  everywhere: clearEverywhere
};

document.querySelector('.tile').textContent = host?.[0] ?? '–';
document.getElementById('title').textContent = host ? tab.title || host : 'Not a website';
document.getElementById('host').textContent = host ?? 'Open a site to clear it';

for (const button of buttons) {
  const note = button.querySelector('small');
  const usual = note.textContent;
  const { action } = button.dataset;
  let timer;

  function say(text, style, time) {
    clearTimeout(timer);
    button.classList.remove('ask', 'done');
    if (style) button.classList.add(style);
    note.textContent = text;
    if (time) timer = setTimeout(() => say(usual), time);
  }

  button.disabled = !host && action !== 'everywhere';
  button.addEventListener('click', async () => {
    // Signing out can't be undone, so it takes a second click.
    if (action === 'fresh' && !button.classList.contains('ask')) {
      return say(`Click again to sign out of ${host}`, 'ask', 4000);
    }
    say('Clearing…');
    try {
      await actions[action]();
      say(action === 'everywhere' ? 'Cleared' : 'Cleared and reloaded', 'done', 1800);
    } catch {
      say("That didn't work. Try again.", null, 3000);
    }
  });
}

document.addEventListener('keydown', (event) => {
  if (!event.repeat && /^[1-3]$/.test(event.key)) buttons[event.key - 1].click();
});
