import test from 'node:test';
import assert from 'node:assert/strict';
import { createTabs, fileName, subtopicTabs } from '../app/js/tabs.js';

const base = { notes: [{}], textbook: [{}], questions: [1, 2] };

test('a subtopic only gets the tabs it has pages for', () => {
  assert.deepEqual(subtopicTabs(base).map((t) => t.id), ['notes', 'textbook', 'questions', 'quiz']);
  assert.deepEqual(subtopicTabs({ ...base, textbook: [] }).map((t) => t.id), ['notes', 'questions', 'quiz']);
  assert.deepEqual(subtopicTabs({ ...base, notes: [], textbook: [] }).map((t) => t.id), ['questions']);
  assert.equal(subtopicTabs({ ...base, questions: [] }).find((t) => t.id === 'questions').count, 0);
});

test('opening the same file twice reuses its tab', () => {
  const tabs = createTabs(subtopicTabs(base), 'questions');
  tabs.openFile('a.pdf', 'A');
  tabs.openFile('a.pdf', 'A', 12);
  assert.equal(tabs.list().length, 5);
  assert.equal(tabs.active().page, 12);
});

test('only files close, and closing moves to the neighbour', () => {
  const tabs = createTabs(subtopicTabs(base), 'notes');
  assert.equal(tabs.close('notes'), false);
  tabs.openFile('a.pdf', 'A');
  assert.equal(tabs.close('file:a.pdf'), true);
  assert.equal(tabs.active().id, 'quiz');
});

test('a file on its own cannot be closed', () => {
  const tabs = createTabs([], undefined);
  tabs.openFile('a.pdf', 'A');
  assert.equal(tabs.close('file:a.pdf'), false);
});

test('files are named as in the file list', () => {
  const mod = { files: [{ name: 'Textbook', files: [{ name: 'Book', file: 'b.pdf' }] }, { name: 'Past papers', files: [{ name: 'Summer 2026', file: 'p.pdf' }] }] };
  assert.equal(fileName(mod, 'b.pdf'), 'Whole textbook');
  assert.equal(fileName(mod, 'p.pdf'), 'Summer 2026');
  assert.equal(fileName(mod, 'x/Other.pdf'), 'Other');
});
