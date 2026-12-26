import { hasQuiz } from './quiz.js';

// The tabs in each side of the study view. Pure data, so it can be tested without a screen.
// A tab is { id, name, kind } and kind is notes, textbook, questions, quiz or file.
export function subtopicTabs(sub) {
  const tabs = [];
  if (sub.notes.length) tabs.push({ id: 'notes', name: 'Notes', kind: 'notes' });
  if (sub.textbook.length) tabs.push({ id: 'textbook', name: 'Textbook', kind: 'textbook' });
  tabs.push({ id: 'questions', name: 'Questions', kind: 'questions', count: sub.questions.length });
  if (hasQuiz(sub)) tabs.push({ id: 'quiz', name: 'Quiz', kind: 'quiz' });
  return tabs;
}

export function fileName(mod, file) {
  for (const folder of mod.files) {
    const hit = folder.files.find((f) => f.file === file);
    if (hit) return folder.name === 'Textbook' ? 'Whole textbook' : hit.name;
  }
  return file.split('/').pop().replace(/\.pdf$/, '');
}

export function createTabs(fixed, active) {
  const tabs = [...fixed];
  let current = tabs.some((t) => t.id === active) ? active : tabs[0]?.id;
  return {
    list: () => tabs,
    active: () => tabs.find((t) => t.id === current) || null,
    select(id) { if (tabs.some((t) => t.id === id)) current = id; },
    openFile(file, name, page) {
      const id = `file:${file}`;
      const old = tabs.find((t) => t.id === id);
      if (old) old.page = page; else tabs.push({ id, name, kind: 'file', file, page });
      current = id;
    },
    // Only files can be closed. Closing the one you are on moves to its neighbour.
    close(id) {
      const i = tabs.findIndex((t) => t.id === id);
      if (i < 0 || tabs[i].kind !== 'file' || tabs.length === 1) return false;
      tabs.splice(i, 1);
      if (current === id) current = tabs[Math.max(0, i - 1)].id;
      return true;
    },
  };
}
