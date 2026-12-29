let timer;

async function flash(text, color) {
  clearTimeout(timer);
  await chrome.action.setBadgeBackgroundColor({ color });
  await chrome.action.setBadgeText({ text });
  timer = setTimeout(() => chrome.action.setBadgeText({ text: '' }), 2000);
}

chrome.action.setBadgeTextColor({ color: '#ffffff' });

chrome.action.onClicked.addListener(async () => {
  try {
    await chrome.browsingData.remove({ since: 0 }, { cache: true });
    await flash('✓', '#1b7f42');
  } catch (error) {
    console.error(error);
    await flash('!', '#c4322b');
  }
});
