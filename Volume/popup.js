const slider = document.getElementById('level');
const value = document.getElementById('value');
const resetButton = document.getElementById('reset');
const message = document.getElementById('message');
let tabId;

function show(percent, on) {
  slider.value = percent;
  value.textContent = `${percent}%`;
  resetButton.disabled = !on;
}

async function send(type, percent) {
  const answer = await chrome.runtime.sendMessage({ to: 'background', type, tabId, level: percent / 100 });
  message.hidden = !answer.error;
  if (answer.error) {
    message.textContent = "This page's sound can't be changed.";
    show(100, false);
  }
  return answer;
}

slider.addEventListener('input', () => {
  const percent = Number(slider.value);
  show(percent, true);
  send('set', percent);
});
resetButton.addEventListener('click', () => { show(100, false); send('reset', 100); });

(async () => {
  tabId = (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id;
  const { level } = await send('get', 100);
  show(Math.round((level ?? 1) * 100), level !== null);
})();
