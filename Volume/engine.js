const tabs = new Map();
const SMOOTH = 0.015;

function apply(tab, level) {
  const now = tab.context.currentTime;
  tab.level = level;
  tab.gain.gain.setTargetAtTime(level, now, SMOOTH);
  // Above 100% the sound goes through a limiter so loud parts don't crackle.
  tab.clean.gain.setTargetAtTime(level > 1 ? 0 : 1, now, SMOOTH);
  tab.limited.gain.setTargetAtTime(level > 1 ? 0.82 : 0, now, SMOOTH);
}

async function start(tabId, streamId, level) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } }
  });
  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  const gain = context.createGain();
  const clean = context.createGain();
  const limited = context.createGain();
  const limiter = new DynamicsCompressorNode(context, {
    threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.2
  });
  clean.gain.value = 1;
  limited.gain.value = 0;
  source.connect(gain);
  gain.connect(clean).connect(context.destination);
  gain.connect(limiter).connect(limited).connect(context.destination);
  const tab = { stream, context, gain, clean, limited, level };
  tabs.set(tabId, tab);
  apply(tab, level);
  stream.getAudioTracks()[0].addEventListener('ended', () => stop(tabId));
}

function stop(tabId) {
  const tab = tabs.get(tabId);
  if (!tab) return;
  tabs.delete(tabId);
  tab.stream.getTracks().forEach((track) => track.stop());
  tab.context.close();
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.to !== 'engine' || sender.id !== chrome.runtime.id) return;
  const { type, tabId, streamId, level } = message;
  if (type === 'start') {
    start(tabId, streamId, level).then(() => reply({}), (error) => reply({ error: error.message }));
    return true;
  }
  if (type === 'set' && tabs.has(tabId)) apply(tabs.get(tabId), level);
  if (type === 'stop') stop(tabId);
  reply({ level: tabs.get(tabId)?.level ?? null, active: tabs.size });
});
