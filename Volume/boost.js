// Runs only on sites the user chose to always boost.
if (!globalThis.volumeBoost) {
  const boost = globalThis.volumeBoost = { level: 1, context: null, gain: null, clean: null, limited: null };
  const hooked = new Map();

  function build() {
    const context = boost.context = new AudioContext();
    const limiter = new DynamicsCompressorNode(context, { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.2 });
    boost.gain = context.createGain();
    boost.clean = context.createGain();
    boost.limited = context.createGain();
    boost.limited.gain.value = 0;
    boost.gain.connect(boost.clean).connect(context.destination);
    boost.gain.connect(limiter).connect(boost.limited).connect(context.destination);
    context.addEventListener('statechange', update);
  }

  // Sound from another server would go silent if we touched it, so check first.
  async function isSafe(media) {
    if (media.srcObject || !media.currentSrc) return false;
    if (media.crossOrigin !== null) return true;
    const url = new URL(media.currentSrc);
    if (url.protocol === 'blob:' || url.protocol === 'data:') return true;
    if (url.origin !== location.origin) return false;
    const stop = new AbortController();
    try {
      await fetch(url, { mode: 'same-origin', headers: { Range: 'bytes=0-0' }, signal: stop.signal });
      return true;
    } catch {
      return false;
    } finally {
      stop.abort();
    }
  }

  function hook(media) {
    if (!hooked.has(media)) {
      hooked.set(media, isSafe(media).then((safe) => {
        if (!safe) return false;
        boost.context.createMediaElementSource(media).connect(boost.gain);
        return true;
      }).catch(() => false));
    }
    return hooked.get(media);
  }

  // Returns true when everything playing on the page goes through the booster.
  async function update() {
    if (boost.level !== 1 && !boost.context) build();
    if (boost.context?.state !== 'running') return false;
    const now = boost.context.currentTime;
    boost.gain.gain.setTargetAtTime(boost.level, now, 0.015);
    boost.clean.gain.setTargetAtTime(boost.level > 1 ? 0 : 1, now, 0.015);
    boost.limited.gain.setTargetAtTime(boost.level > 1 ? 0.82 : 0, now, 0.015);
    const playing = [...document.querySelectorAll('video, audio')].filter((media) => media.currentSrc || media.srcObject);
    if (boost.level === 1) return playing.some((media) => hooked.has(media));
    const results = await Promise.all(playing.map(hook));
    return results.length > 0 && results.every(Boolean);
  }

  async function updateAndReport() {
    if (boost.level === 1 || !(await update())) return;
    chrome.runtime.sendMessage({ to: 'background', type: 'boosting', level: boost.level, host: location.hostname });
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message.to !== 'page' || sender.id !== chrome.runtime.id) return;
    if (message.type === 'can') {
      if (!boost.context) build();
      const before = boost.level;
      const playing = [...document.querySelectorAll('video, audio')].filter((media) => media.currentSrc || media.srcObject);
      Promise.all(playing.map((media) => hooked.get(media) ?? isSafe(media))).then((safe) => {
        reply({ handled: boost.context.state === 'running' && safe.length > 0 && safe.every(Boolean), level: before });
      });
      return true;
    }
    boost.level = message.type === 'release' ? 1 : message.level;
    update().then((handled) => reply({ handled }));
    return true;
  });

  document.addEventListener('playing', updateAndReport, true);
  // Browsers hold sound back until the first click or key press on a page.
  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, () => {
      if (boost.context?.state === 'suspended') boost.context.resume().then(updateAndReport);
    }, true);
  }
  // `void` matters: executeScript waits for a promise left as the last value, and
  // the background can't answer this until executeScript is done.
  void chrome.runtime.sendMessage({ to: 'background', type: 'hello', host: location.hostname }).then(({ level }) => {
    boost.level = level;
    updateAndReport();
  });
}
