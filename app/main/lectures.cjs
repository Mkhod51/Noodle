const { ECHO, canVisit, canOpen, isSignIn, isWeb, hostOf, lessonId, mediaIdIn } = require('./lecture-links.cjs');
const { transcriptUrls, findMediaIds, parseTranscript, parseVtt } = require('./lecture-transcript.cjs');
const { readCard, place, drag, remember, toWindow, isDrag } = require('./lecture-card.cjs');
const { readVideos, readPlayerData, pauseVideos, pickVideo } = require('./lecture-page.cjs');

const PARTITION = 'persist:lectures';
const CARD_PAGE = 'noodle://app/app/card.html';
const DARK = '#131514';
const WIDEST = 1280;
const MOST_RECORDINGS = 4;
const MOST_TEXT = 20000000;
// How long to wait for the page, for one request, and for the whole transcript.
const PAGE_WAIT = 3000;
const REQUEST_WAIT = 8000;
const TRANSCRIPT_WAIT = 12000;
// How long the card's page has to fade what it shows before its view changes size.
const FADE = 130;

const ABORTED = -3;
// Chromium's numbers for no internet, no such address, unreachable, timed out and network changed.
const OFFLINE = [-106, -105, -137, -109, -118, -7, -21];

// Gives up on work that fails or takes too long, so a stuck page can't hold up an answer.
async function within(ms, work) {
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, ms, null); });
  try { return await Promise.race([work(), late]); } catch { return null; } finally { clearTimeout(timer); }
}

const alive = (thing) => !!thing && !thing.isDestroyed();
// After a view is closed its webContents can be missing altogether.
const contentsOf = (view) => (alive(view.webContents) ? view.webContents : null);

// Shows a lecture in Echo360's own player, with the assistant's card floating above it.
// Everything about the open lecture is kept in memory, and forgotten when it closes.
function createLectures({ WebContentsView, session, openExternal, getWindow, store, preload }) {
  let current = null;
  let ready = null;
  // What was said to the assistant about each lecture, until Noodle quits. Never written down.
  const chats = new Map();

  const browse = (url) => { if (isWeb(url)) Promise.resolve(openExternal(url)).catch(() => {}); };
  const tell = (contents, channel, value) => { if (alive(contents)) contents.send(channel, value); };
  const newLesson = (id) => ({ id, seen: new Set(), tried: new Set(), cues: null, asking: null });

  // The session outlives each lecture so its sign-in does too. It has no cache, so no video reaches the disk.
  function lectureSession() {
    if (ready) return ready;
    ready = session.fromPartition(PARTITION, { cache: false });
    ready.setPermissionRequestHandler((_contents, permission, answer) => {
      const lecture = current;
      // Asked just before the page fills the screen, so this is how the window was before.
      if (permission === 'fullscreen' && lecture && !lecture.full) lecture.windowWasFull = lecture.win.isFullScreen();
      answer(permission === 'fullscreen');
    });
    ready.setPermissionCheckHandler((_contents, permission) => permission === 'fullscreen');
    ready.on('will-download', (e) => e.preventDefault());
    // The page's own requests name the recording. This only watches, it never holds one up.
    ready.webRequest.onSendHeaders({ urls: [`https://${ECHO}/*`, `https://*.${ECHO}/*`] }, ({ url, webContentsId }) => {
      const lecture = current;
      if (!lecture || webContentsId !== contentsOf(lecture.video)?.id) return;
      const id = mediaIdIn(url, lecture.lesson.id);
      if (id && lecture.lesson.seen.size < 20) lecture.lesson.seen.add(id);
    });
    return ready;
  }

  function areaOf(lecture) {
    if (!lecture.full) return lecture.bounds;
    const [width, height] = lecture.win.getContentSize();
    return { x: 0, y: 0, width, height };
  }

  function layOut(lecture) {
    if (current !== lecture || !alive(lecture.win)) return;
    const area = areaOf(lecture);
    lecture.video.setBounds(area);
    lecture.video.setBorderRadius(lecture.full ? 0 : 10);
    if (!lecture.drag) lecture.at = place(readCard(store.get('lectureCard')), area, lecture.shown, lecture.win.webContents.getZoomFactor());
    putCard(lecture, area);
  }

  function putCard(lecture, area) {
    const { x, y, width, height } = lecture.at;
    lecture.card.setBounds({ x: area.x + Math.round(x), y: area.y + Math.round(y), width: Math.round(width), height: Math.round(height) });
  }

  // The views cover the page, so they only show when they have something to show:
  // the video once a page has arrived, and the card once that page is the lecture.
  function setStatus(lecture, status, host = hostOf(contentsOf(lecture.video)?.getURL())) {
    if (current !== lecture || !alive(lecture.win)) return;
    lecture.status = status;
    lecture.video.setVisible(!lecture.hidden && (status === 'signin' || status === 'ready'));
    lecture.card.setVisible(!lecture.hidden && status === 'ready');
    tell(lecture.win.webContents, 'lecture:state', { status, host, lesson: lecture.key });
  }

  function tellCard(lecture) {
    const value = { open: lecture.open, title: lecture.title };
    tell(lecture.win.webContents, 'lecture:card', value);
    tell(contentsOf(lecture.card), 'lecture:card', value);
  }

  function load(lecture) {
    setStatus(lecture, 'loading', ECHO);
    // did-fail-load reports what goes wrong.
    contentsOf(lecture.video)?.loadURL(lecture.url).catch(() => {});
  }

  // Called with each page that arrives.
  function arrive(lecture, url, code = 200) {
    if (current !== lecture) return;
    const lesson = lessonId(url);
    if (isSignIn(url)) {
      lecture.signedIn = true;
      lecture.arrived = false;
      setStatus(lecture, 'signin');
    } else if (code >= 400) {
      setStatus(lecture, 'failed');
    } else if (lesson !== lecture.wanted && lecture.signedIn && !lecture.arrived && !lecture.returned) {
      // Signing in can end on Echo360's home page. Go to the lesson, but only once, in case it sends us back.
      lecture.returned = true;
      load(lecture);
    } else if (lesson) {
      if (lesson !== lecture.lesson.id) {
        lecture.lesson = newLesson(lesson);
        // A link inside Echo360 led to another lecture, so what was known about the first one no longer fits.
        // The first page to arrive is the lecture that was asked for, whatever Echo360 calls it.
        if (lecture.arrived) {
          Object.assign(lecture, { key: lesson, title: '', about: { module: lecture.about.module, name: 'Another lecture' } });
          contentsOf(lecture.card)?.reload();
        }
      }
      lecture.arrived = true;
      setStatus(lecture, 'ready');
    } else if (!lecture.arrived) {
      // Some other page, such as choosing an institution, that the student has to get past.
      setStatus(lecture, 'signin');
    }
  }

  function watchVideo(lecture) {
    const contents = lecture.video.webContents;
    contents.on('will-navigate', (e) => { if (!canVisit(e.url)) e.preventDefault(); });
    contents.on('will-redirect', (e) => {
      if (!e.isMainFrame) return;
      if (isSignIn(e.url)) lecture.signedIn = true;
      if (canVisit(e.url)) return;
      e.preventDefault();
      // Nothing else would say so, and the host is what's needed to put it right.
      if (lecture.status === 'loading') setStatus(lecture, 'failed', hostOf(e.url));
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (canVisit(url) && (isSignIn(url) || lecture.status === 'signin')) contents.loadURL(url).catch(() => {});
      else browse(url);
      return { action: 'deny' };
    });
    // A page can ask whether to leave. Closing and signing in never wait for that.
    contents.on('will-prevent-unload', (e) => e.preventDefault());
    contents.on('did-navigate', (_e, url, code) => arrive(lecture, url, code));
    contents.on('did-navigate-in-page', (_e, url, isMainFrame) => { if (isMainFrame) arrive(lecture, url); });
    contents.on('did-fail-load', (_e, code, _text, url, isMainFrame) => {
      if (isMainFrame && code !== ABORTED) setStatus(lecture, OFFLINE.includes(code) ? 'offline' : 'failed', hostOf(url));
    });
    contents.on('render-process-gone', () => setStatus(lecture, 'failed'));
    contents.on('enter-html-full-screen', () => { lecture.full = true; layOut(lecture); });
    contents.on('leave-html-full-screen', () => { lecture.full = false; layOut(lecture); });
  }

  function watchCard(lecture) {
    const contents = lecture.card.webContents;
    contents.on('will-navigate', (e) => e.preventDefault());
    contents.setWindowOpenHandler(({ url }) => { browse(url); return { action: 'deny' }; });
    contents.on('did-finish-load', () => { if (current === lecture) tellCard(lecture); });
  }

  // The window can close or reload without the page getting the chance to say so.
  function watchWindow(lecture) {
    const { win } = lecture;
    const contents = win.webContents;
    const gone = () => { if (current === lecture) close(); };
    const resized = () => { if (lecture.full) layOut(lecture); };
    win.on('closed', gone);
    win.on('resize', resized);
    contents.on('did-navigate', gone);
    contents.on('render-process-gone', gone);
    lecture.unwatch = () => {
      if (alive(win)) { win.off('closed', gone); win.off('resize', resized); }
      if (alive(contents)) { contents.off('did-navigate', gone); contents.off('render-process-gone', gone); }
    };
  }

  // `about` is for the assistant: the lecture's name, module, title and topics.
  function open({ url, title, bounds, about = {} } = {}) {
    const win = getWindow();
    if (!alive(win)) return { ok: false, why: 'window' };
    if (typeof url !== 'string' || !canOpen(url)) return { ok: false, why: 'address' };
    const room = toWindow(bounds, win.webContents.getZoomFactor());
    if (!room) return { ok: false, why: 'bounds' };
    if (current?.hidden && current.win === win && current.url === url && contentsOf(current.video) && contentsOf(current.card)) return show(room);
    close();

    const safe = { sandbox: true, contextIsolation: true, nodeIntegration: false };
    const video = new WebContentsView({ webPreferences: { ...safe, session: lectureSession() } });
    const card = new WebContentsView({ webPreferences: { ...safe, preload } });
    const wanted = lessonId(url);
    const lecture = {
      win, video, card, url, wanted,
      // What the conversation is kept under.
      key: wanted,
      title: String(title ?? ''),
      about,
      bounds: room,
      lesson: newLesson(wanted),
      status: null,
      hidden: false,
      settings: JSON.stringify(store.get('settings')),
      open: false,
      // Whether the view is the size of the card yet. It follows `open`, once the page has had time to fade.
      shown: false,
      turning: null,
      full: false,
      windowWasFull: false,
      signedIn: false,
      arrived: false,
      returned: false,
      drag: null,
      at: null,
    };
    current = lecture;
    video.setBackgroundColor(DARK);
    card.setBackgroundColor('#00000000');
    card.setBorderRadius(14);
    watchVideo(lecture);
    watchCard(lecture);
    watchWindow(lecture);
    // The last one added is on top.
    win.contentView.addChildView(video);
    win.contentView.addChildView(card);
    layOut(lecture);
    load(lecture);
    card.webContents.loadURL(CARD_PAGE).catch(() => {});
    return { ok: true };
  }

  // While Settings is up, the lecture waits behind it: paused, in the same place, with the card as it was.
  function hide() {
    const lecture = current;
    if (!lecture) return { ok: false };
    const focused = [lecture.video, lecture.card].some((view) => contentsOf(view)?.isFocused());
    lecture.hidden = true;
    lecture.video.setVisible(false);
    lecture.card.setVisible(false);
    if (contentsOf(lecture.video)) ask(contentsOf(lecture.video), pauseVideos);
    if (focused) lecture.win.webContents.focus();
    return { ok: true };
  }

  function show(room) {
    const lecture = current;
    const settings = JSON.stringify(store.get('settings'));
    // The card's page only reads the settings as it opens.
    if (settings !== lecture.settings) { lecture.settings = settings; lecture.card.webContents.reload(); }
    Object.assign(lecture, { hidden: false, bounds: room });
    layOut(lecture);
    setStatus(lecture, lecture.status);
    tellCard(lecture);
    return { ok: true };
  }

  function close() {
    const lecture = current;
    if (!lecture) return { ok: true };
    current = null;
    clearTimeout(lecture.turning);
    lecture.unwatch();
    const { win } = lecture;
    if (alive(win)) {
      if (lecture.full && !lecture.windowWasFull) win.setFullScreen(false);
      const focused = [lecture.video, lecture.card].some((view) => contentsOf(view)?.isFocused());
      for (const view of [lecture.card, lecture.video]) win.contentView.removeChildView(view);
      // Otherwise the keyboard would be left with a page that has gone.
      if (focused && alive(win.webContents)) win.webContents.focus();
    }
    for (const view of [lecture.card, lecture.video]) contentsOf(view)?.close();
    // Anything the page stored for itself could hold parts of the video too. Cookies and settings stay.
    ready.clearCache().catch(() => {});
    ready.clearStorageData({ storages: ['cachestorage', 'serviceworkers'] }).catch(() => {});
    return { ok: true };
  }

  function setBounds(bounds) {
    const room = current && alive(current.win) && toWindow(bounds, current.win.webContents.getZoomFactor());
    if (!room) return { ok: false };
    current.bounds = room;
    layOut(current);
    return { ok: true };
  }

  function reload() {
    if (!current) return { ok: false };
    current.returned = false;
    current.arrived = false;
    current.signedIn = false;
    const card = contentsOf(current.card);
    if (card?.isCrashed()) card.reload();
    load(current);
    return { ok: true };
  }

  function setCard({ open: wanted } = {}) {
    if (!current) return { ok: false };
    if (current.open !== !!wanted) {
      const lecture = current;
      const card = contentsOf(lecture.card);
      lecture.open = !!wanted;
      tellCard(lecture);
      clearTimeout(lecture.turning);
      lecture.turning = setTimeout(() => {
        lecture.shown = lecture.open;
        lecture.drag = null;
        layOut(lecture);
      }, FADE);
      // The keyboard goes to the text box, and back to the video afterwards, where space means play.
      if (lecture.open) card?.focus();
      else if (card?.isFocused()) contentsOf(lecture.video)?.focus();
    }
    return { ok: true };
  }

  function dragCard(message) {
    const lecture = current;
    if (!lecture || !isDrag(message) || (message.kind === 'resize' && !lecture.shown)) return;
    const area = areaOf(lecture);
    // dx and dy count from where the pointer went down, so each step starts again from there.
    lecture.drag ||= { ...lecture.at };
    const start = lecture.drag;
    lecture.at = drag(start, message, area);
    putCard(lecture, area);
    if (!message.end) return;
    lecture.drag = null;
    if (['x', 'y', 'width', 'height'].some((side) => lecture.at[side] !== start[side])) {
      store.set('lectureCard', remember(readCard(store.get('lectureCard')), start, lecture.at, area));
    }
  }

  const ask = (contents, script) => within(PAGE_WAIT, () => contents.mainFrame.executeJavaScript(`(${script})()`));

  async function picture(contents) {
    let image = await within(PAGE_WAIT, () => contents.capturePage());
    if (!image || image.isEmpty()) return null;
    if (image.getSize().width > WIDEST) image = image.resize({ width: WIDEST });
    return image.toJPEG(80).toString('base64') || null;
  }

  // Null if the request never got a proper answer, which is worth trying again. '' if there is nothing there.
  async function fetchText(url) {
    // no-store keeps it off the disk, and a redirect could only lead to signing in.
    const res = await ready.fetch(url, { credentials: 'include', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(REQUEST_WAIT) });
    if (res.status === 404) return '';
    if (!res.ok) return null;
    const text = await res.text();
    return text.length > MOST_TEXT ? '' : text;
  }

  async function findCues(contents, lesson) {
    const data = await ask(contents, readPlayerData);
    const ids = new Set([...findMediaIds(typeof data === 'string' ? data : ''), ...lesson.seen]);
    for (const id of [...ids].filter((i) => !lesson.tried.has(i)).slice(0, MOST_RECORDINGS)) {
      const urls = transcriptUrls(lesson.id, id);
      const json = await fetchText(urls.json).catch(() => null);
      lesson.cues = parseTranscript(json);
      if (lesson.cues) return;
      const vtt = await fetchText(urls.vtt).catch(() => null);
      lesson.cues = parseVtt(vtt);
      if (lesson.cues) return;
      if (json !== null && vtt !== null) lesson.tried.add(id);
    }
  }

  // Fetched the first time it is needed. Questions asked meanwhile wait for the same one.
  async function transcript(contents, lesson) {
    if (lesson.cues) return lesson.cues;
    lesson.asking ||= findCues(contents, lesson).catch(() => {}).finally(() => { lesson.asking = null; });
    await within(TRANSCRIPT_WAIT, () => lesson.asking);
    return lesson.cues;
  }

  // Only ever about the lecture itself, so a sign-in page is never pictured.
  async function now() {
    const lecture = current;
    const showing = () => current === lecture && lecture.status === 'ready' && lessonId(contentsOf(lecture.video)?.getURL()) === lecture.lesson.id;
    if (!lecture || !showing()) return { ok: false, why: 'closed' };
    const { lesson } = lecture;
    const contents = lecture.video.webContents;
    const [videos, shot, cues] = await Promise.all([
      ask(contents, readVideos),
      picture(contents).catch(() => null),
      transcript(contents, lesson),
    ]);
    if (!showing() || lecture.lesson !== lesson) return { ok: false, why: 'closed' };
    return { ok: true, ...pickVideo(videos), cues, picture: shot };
  }

  // The card's page goes away with each lecture, so what it needs back is kept here.
  const about = () => ({ ok: !!current, ...(current && { about: current.about, open: current.open, chat: chats.get(current.key) || null }) });
  const keepChat = (chat) => { if (current) chats.set(current.key, chat); return { ok: !!current }; };

  const toCard = (channel, value) => { if (current) tell(contentsOf(current.card), channel, value); };

  // Which of Noodle's own pages is asking. The video's page is neither.
  function from(contents) {
    if (!alive(contents)) return null;
    if (contents === getWindow()?.webContents) return 'page';
    return current && contents === contentsOf(current.card) ? 'card' : null;
  }

  return { from, open, hide, setBounds, close, reload, setCard, dragCard, now, about, keepChat, toCard };
}

module.exports = { createLectures };
