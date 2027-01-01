// These three run inside Echo360's page, so they can use nothing from outside themselves,
// and whatever they send back is checked here before anything else sees it.

function readVideos() {
  const videos = [];
  const look = (doc) => {
    videos.push(...doc.querySelectorAll('video'));
    for (const frame of doc.querySelectorAll('iframe')) {
      try { if (frame.contentDocument) look(frame.contentDocument); } catch { /* another site's frame */ }
    }
  };
  look(document);
  return videos.slice(0, 50).map((v) => ({ time: v.currentTime, duration: v.duration, playing: !v.paused && !v.ended }));
}

function readPlayerData() {
  const found = [];
  for (const script of document.scripts) if (script.text.includes('echoPlayerV2FullApp')) found.push(script.text);
  try {
    const kept = window.Echo && window.Echo.echoPlayerV2FullApp;
    if (kept && typeof kept === 'object') found.push(JSON.stringify(kept));
  } catch { /* the scripts may be enough */ }
  return found.join('\n').slice(0, 5000000);
}

// Leaves a video where it is while something else is on screen.
function pauseVideos() {
  const look = (doc) => {
    for (const video of doc.querySelectorAll('video')) video.pause();
    if (doc.fullscreenElement) doc.exitFullscreen();
    for (const frame of doc.querySelectorAll('iframe')) {
      try { if (frame.contentDocument) look(frame.contentDocument); } catch { /* another site's frame */ }
    }
  };
  look(document);
}

const LONGEST = 24 * 60 * 60;

// A lecture can have a video for the slides and another for the camera. The longest is the lecture.
// Before a video has loaded there is no time to give.
function pickVideo(answer) {
  const videos = (Array.isArray(answer) ? answer : []).filter((v) => Number.isFinite(v?.duration) && v.duration > 0);
  if (!videos.length) return { time: null, duration: null, playing: false };
  const best = videos.reduce((a, b) => (b.duration > a.duration ? b : a));
  const duration = Math.min(best.duration, LONGEST);
  const time = Number.isFinite(best.time) ? Math.min(Math.max(best.time, 0), duration) : 0;
  return { time, duration, playing: best.playing === true };
}

module.exports = { readVideos, readPlayerData, pauseVideos, pickVideo };
