import { siteOf, clearSite, clearEverywhere } from './clear.js';

const siteForm = document.getElementById('site');
const allForm = document.getElementById('all');
const message = document.getElementById('message');
const boxes = [...siteForm.querySelectorAll('input')];
const siteButton = siteForm.querySelector('button');
let tab;

function picked() {
  return Object.fromEntries(boxes.map((box) => [box.name, box.checked]));
}

async function run(form, job, done) {
  const button = form.querySelector('button');
  button.disabled = true;
  message.textContent = 'Clearing…';
  try {
    await job();
    message.textContent = done;
  } catch {
    message.textContent = "That didn't work. Nothing was reloaded.";
  }
  button.disabled = false;
}

siteForm.addEventListener('change', () => { siteButton.disabled = !boxes.some((box) => box.checked); });
siteForm.addEventListener('submit', (event) => {
  event.preventDefault();
  run(siteForm, () => clearSite(tab, picked()), 'Cleared and reloaded.');
});
allForm.addEventListener('submit', (event) => {
  event.preventDefault();
  run(allForm, () => clearEverywhere(Number(document.getElementById('hours').value)), 'Cached files cleared.');
});

[tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const site = siteOf(tab);
document.getElementById('host').textContent = site ? site.hostname : 'Not a website';
if (!site) for (const item of [...boxes, siteButton]) item.disabled = true;
