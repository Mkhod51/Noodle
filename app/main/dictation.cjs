const { execFile } = require('node:child_process');

// Macs only take dictation once a click has settled, so give the text box a moment to get its focus back.
const SETTLE = 150;

// Whether Dictation is switched off in System Settings. If the Mac won't say, try anyway.
const switchedOff = (run) => new Promise((resolve) => {
  run('/usr/bin/defaults', ['read', 'com.apple.assistant.support', 'Dictation Enabled'], (error, out) => resolve(!error && String(out).trim() === '0'));
});

// Starts the Mac's own dictation, the same as Start Dictation in the Edit menu. False means it is switched off.
async function startDictation({ menu, focused, run = execFile, settle = SETTLE }) {
  if (await switchedOff(run)) return false;
  await new Promise((resolve) => setTimeout(resolve, settle));
  if (focused()) menu.sendActionToFirstResponder('startDictation:');
  return true;
}

module.exports = { startDictation };
