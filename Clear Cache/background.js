import { clearSite } from './clear.js';

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'refresh-site' || !tab) return;
  let mark = '✓';
  try {
    await clearSite(tab);
  } catch {
    mark = '–';
  }
  await chrome.action.setBadgeText({ text: mark });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 1500);
});
