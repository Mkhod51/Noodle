// Everything about ticks, confidence and exam dates. It knows nothing about the screen,
// so it can be tested on its own. `data` is the saved file, `save` writes one key of it.
export const LEVELS = ['Lost', 'Shaky', 'Okay', 'Solid'];

// What a question can be labelled, whether or not it is done. The ids are saved.
export const LABELS = [{ id: 'shaky', name: 'Shaky' }, { id: 'revisit', name: 'Needs revisiting' }];

// `log` hears about every tick and untick, for the activity grid.
export function createProgress(data, save, log = () => {}) {
  const done = data.done || {};
  const answered = data.answered || {};
  const skipped = data.skipped || {};
  const labels = data.labels || {};
  const confidence = data.confidence || {};
  const exams = data.exams || {};
  const id = (mod, item) => `${mod.id}/${item.id}`;
  // A page can still show a subtopic that better ones have replaced. What is done there goes to all of them.
  const replaced = new Map();
  const ids = (mod, sub) => replaced.get(id(mod, sub)) || [id(mod, sub)];
  const put = (map, name, keys, value) => {
    for (const key of keys) if (value) map[key] = value; else delete map[key];
    save(name, map);
    return value;
  };
  const counted = (list) => list.filter((s) => !s.optional);
  const tally = (mod, list) => {
    const subs = counted(list);
    const n = subs.filter((s) => done[id(mod, s)]).length;
    return { done: n, total: subs.length, percent: subs.length ? Math.round((100 * n) / subs.length) : 0 };
  };

  return {
    isDone: (mod, sub) => ids(mod, sub).every((key) => done[key]),
    toggleDone(mod, sub) {
      const keys = ids(mod, sub);
      const now = put(done, 'done', keys, !this.isDone(mod, sub));
      log(`sub:${keys[0]}`, now);
      if (now && this.isSkipped(mod, sub)) this.toggleSkipped(mod, sub);
      return now;
    },
    // Put off on purpose. It still counts as left to do, but nothing suggests it until you unskip it.
    isSkipped: (mod, sub) => ids(mod, sub).every((key) => skipped[key]),
    toggleSkipped(mod, sub) { return put(skipped, 'skipped', ids(mod, sub), !this.isSkipped(mod, sub)); },
    skippedIn: (mod, subs = mod.subtopics) => subs.filter((s) => skipped[id(mod, s)]).length,
    // A question can sit under one subtopic only, but its number can repeat in another module.
    isAnswered: (mod, q) => !!answered[id(mod, q)],
    toggleAnswered(mod, q) {
      const now = put(answered, 'answered', [id(mod, q)], !answered[id(mod, q)]);
      log(`q:${id(mod, q)}`, now);
      return now;
    },

    // One label at a time, or null. Choosing the current one again takes it off. Ticking leaves it alone.
    label: (mod, q) => labels[id(mod, q)] || null,
    setLabel(mod, q, label) {
      const key = id(mod, q);
      if (!label || labels[key] === label) delete labels[key]; else labels[key] = label;
      save('labels', labels);
      return labels[key] || null;
    },

    // Optional subtopics count here, because their questions are still there to do.
    questions(mod, subs = mod.subtopics) {
      const all = subs.flatMap((s) => s.questions);
      const n = all.filter((q) => answered[id(mod, q)]).length;
      return { done: n, total: all.length, percent: all.length ? Math.round((100 * n) / all.length) : 0 };
    },

    confidence: (mod, sub) => confidence[ids(mod, sub)[0]] || 0,
    setConfidence(mod, sub, level) {
      return put(confidence, 'confidence', ids(mod, sub), level === this.confidence(mod, sub) ? 0 : level) || 0;
    },
    averageConfidence(mod) {
      const rated = mod.subtopics.map((s) => confidence[id(mod, s)]).filter(Boolean);
      return rated.length ? { average: rated.reduce((a, b) => a + b, 0) / rated.length, rated: rated.length } : null;
    },

    // When a subtopic is replaced by better ones, what you did with it goes to all of them. Nothing new is counted as done today.
    carry(mod, { from, to }) {
      if (to.length) replaced.set(`${mod.id}/${from}`, to.map((now) => `${mod.id}/${now}`));
      for (const [name, map] of [['done', done], ['skipped', skipped], ['confidence', confidence]]) {
        const had = map[`${mod.id}/${from}`];
        if (!had) continue;
        for (const now of to) map[`${mod.id}/${now}`] ??= had;
        delete map[`${mod.id}/${from}`];
        save(name, map);
      }
    },

    topic: (mod, topic) => tally(mod, topic.subtopics),
    module: (mod) => tally(mod, mod.subtopics),
    next: (mod) => counted(mod.subtopics).find((s) => !done[id(mod, s)] && !skipped[id(mod, s)]) || null,

    // The modules something is saved for, here or not. One that was taken away keeps its ticks in case it is put back.
    used: () => [...new Set([...[done, answered, skipped, labels, confidence].flatMap(Object.keys).map((key) => key.split('/')[0]), ...Object.keys(exams)])],

    // Until you set a date yourself, the one in the module file is a placeholder.
    exam: (mod) => (exams[mod.id] ? { date: exams[mod.id], placeholder: false } : { date: mod.exam.date, placeholder: !!mod.exam.placeholder }),
    setExam(mod, date) {
      if (date) exams[mod.id] = date; else delete exams[mod.id];
      save('exams', exams);
    },
  };
}
