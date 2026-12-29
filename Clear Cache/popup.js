// Opening this popup is the click, so it clears straight away.
(async () => {
  const message = document.getElementById('message');
  try {
    await chrome.browsingData.remove({ since: 0 }, { cache: true });
    message.textContent = 'Cache cleared';
    document.body.className = 'done';
    setTimeout(() => window.close(), 2000);
  } catch (error) {
    console.error(error);
    message.textContent = "Couldn't clear it";
    document.body.className = 'failed';
  }
})();
