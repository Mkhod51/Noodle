// Opens the app, or says why it couldn't.
import { h } from './dom.js';

import('./main.js').catch((error) => {
  console.error(error);
  document.getElementById('app').replaceChildren(h('div', { class: 'screen' }, h('section', { class: 'welcome first' }, h('h1', {}, 'Noodle couldn’t open'),
    h('p', { class: 'soft' }, 'Nothing of yours has been changed. Try again, and if it keeps happening, install Noodle again. Your modules and ticks are kept apart from the app.'),
    h('p', { class: 'soft' }, error.message),
    h('button', { type: 'button', class: 'btn primary big', onclick: () => location.reload() }, 'Try again'))));
});
