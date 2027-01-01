const { Menu } = require('electron');

function buildMenu(send) {
  const item = (label, accelerator, name) => ({ label, accelerator, click: () => send(name) });
  return Menu.buildFromTemplate([
    {
      label: 'Noodle',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        item('Settings…', 'CmdOrCtrl+,', 'settings'),
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'Go',
      submenu: [
        item('Main menu', 'CmdOrCtrl+Shift+M', 'menu'),
        item('Back', 'CmdOrCtrl+[', 'back'),
        { type: 'separator' },
        item('Next subtopic or lecture', 'CmdOrCtrl+Alt+Right', 'next'),
        item('Previous subtopic or lecture', 'CmdOrCtrl+Alt+Left', 'previous'),
        item('Close tab', 'CmdOrCtrl+W', 'close-tab'),
      ],
    },
    {
      label: 'View',
      submenu: [
        item('Bigger pages', 'CmdOrCtrl+=', 'zoom-in'),
        item('Smaller pages', 'CmdOrCtrl+-', 'zoom-out'),
        item('Fit pages', 'CmdOrCtrl+0', 'zoom-fit'),
        item('Switch page colours', 'CmdOrCtrl+Shift+P', 'paper'),
        { type: 'separator' },
        item('One side or two', 'CmdOrCtrl+\\', 'split'),
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' },
      ],
    },
    { role: 'windowMenu', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'front' }] },
  ]);
}

module.exports = { buildMenu };
