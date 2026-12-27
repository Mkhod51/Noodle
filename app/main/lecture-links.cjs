// The only sites the lecture player may show: Echo360, the university's sign-in, and Microsoft's.
// A name covers itself. One that starts with a dot covers everything under it too.
const ALLOWED_HOSTS = [
  'echo360.org.uk', '.echo360.org.uk',
  'warwick.ac.uk', '.warwick.ac.uk',
  'login.microsoftonline.com', 'login.live.com', 'login.microsoft.com',
];
const ECHO = 'echo360.org.uk';
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';

const read = (url) => { try { return new URL(url); } catch { return null; } };
const isEcho = (host) => host === ECHO || host.endsWith(`.${ECHO}`);
const hostOf = (url) => read(url)?.host || '';
const isWeb = (url) => read(url)?.protocol === 'https:';

// host, not hostname, so an unusual port is refused as well.
function canVisit(url) {
  const at = read(url);
  return at?.protocol === 'https:' && ALLOWED_HOSTS.some((host) => (host.startsWith('.') ? at.host.endsWith(host) : at.host === host));
}

// The part of the address that names the lesson. It can hold colons, written out or as %3A.
function lessonId(url) {
  const at = read(url);
  const part = at?.protocol === 'https:' && isEcho(at.host) && at.pathname.match(/^\/lesson\/([^/]+)/)?.[1];
  try { return part ? decodeURIComponent(part) : null; } catch { return null; }
}

const canOpen = (url) => hostOf(url) === ECHO && !read(url).username && !!lessonId(url);

// Every other site on the list is only there for signing in. Echo360 has sign-in pages of its own as well.
function isSignIn(url) {
  if (!canVisit(url)) return false;
  const { host, pathname } = read(url);
  return !isEcho(host) || host.startsWith('login.') || /^\/(direct-?login|log-?in|sign-?in|sso|saml2?|oauth2?|auth)(\/|$)/i.test(pathname);
}

// The recording a request is for. Null if the address names a different lesson.
function mediaIdIn(url, lesson) {
  const at = read(url);
  if (at?.protocol !== 'https:' || !isEcho(at.host)) return null;
  const named = at.pathname.match(/\/lessons\/([^/]+)/)?.[1];
  try { if (named && decodeURIComponent(named) !== lesson) return null; } catch { return null; }
  return at.pathname.match(new RegExp(`/medias/(${UUID})(?:/|$)`, 'i'))?.[1].toLowerCase() || null;
}

module.exports = { ALLOWED_HOSTS, ECHO, UUID, canVisit, canOpen, isSignIn, isWeb, hostOf, lessonId, mediaIdIn };
