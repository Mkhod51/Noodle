import { createPace } from './settings.js';

// The free model as a page sees it: which parts are here, and how a download is going. `mac` is what the app
// said about it to begin with, or null if this copy can't run it. changed() is called whenever that is different.
export function watchModel(noodle, mac, changed) {
  const paces = {};
  const left = {};

  function heard(status) {
    if (!mac) return;
    mac = status;
    for (const part of ['model', 'pages', 'match']) {
      if (!status[part]) continue;
      const { got, size, busy } = status[part];
      if (busy !== 'downloading') { delete paces[part]; delete left[part]; continue; }
      paces[part] ||= createPace();
      left[part] = paces[part](got, size, Date.now());
    }
    changed();
  }
  const look = async () => heard((await noodle.aiStatus()).mac);
  noodle.onModel(heard);

  return {
    mac: () => mac,
    ready: () => !!mac?.model.ready,
    sees: () => !!mac?.pages.ready,
    // Seconds left of a download, or null while it is too soon to say.
    left: (part) => left[part] ?? null,
    getModel: (part) => noodle.modelGet(part).finally(look),
    pauseModel: () => noodle.modelPause(),
    removeModel: () => noodle.modelRemove().finally(look),
  };
}
