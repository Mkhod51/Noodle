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
  const flip = (map, name, key) => {
    if (map[key]) delete map[key]; else map[key] = true;
    save(name, map);
    log(`${name === 'done' ? 'sub' : 'q'}:${key}`, !!map[key]);
    return !!map[key];
  };
  const counted = (list) => list.filter((s) => !s.optional);
  const tally = (mod, list) => {
    const subs = counted(list);
    const n = subs.filter((s) => done[id(mod, s)]).length;
    return { done: n, total: subs.length, percent: subs.length ? Math.round((100 * n) / subs.length) : 0 };
  };

  return {
    isDone: (mod, sub) => !!done[id(mod, sub)],
    toggleDone(mod, sub) {
      const now = flip(done, 'done', id(mod, sub));
      if (now && skipped[id(mod, sub)]) this.toggleSkipped(mod, sub);
      return now;
    },
    // Put off on purpose. It still counts as left to do, but nothing suggests it until you unskip it.
    isSkipped: (mod, sub) => !!skipped[id(mod, sub)],
    toggleSkipped(mod, sub) {
      const key = id(mod, sub);
      if (skipped[key]) delete skipped[key]; else skipped[key] = true;
      save('skipped', skipped);
      return !!skipped[key];
    },
    skippedIn: (mod, subs = mod.subtopics) => subs.filter((s) => skipped[id(mod, s)]).length,
    // A question can sit under one subtopic only, but its number can repeat in another module.
    isAnswered: (mod, q) => !!answered[id(mod, q)],
    toggleAnswered: (mod, q) => flip(answered, 'answered', id(mod, q)),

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

    confidence: (mod, sub) => confidence[id(mod, sub)] || 0,
    setConfidence(mod, sub, level) {
      const key = id(mod, sub);
      if (!level || confidence[key] === level) delete confidence[key]; else confidence[key] = level;
      save('confidence', confidence);
      return confidence[key] || 0;
    },
    averageConfidence(mod) {
      const rated = mod.subtopics.map((s) => confidence[id(mod, s)]).filter(Boolean);
      return rated.length ? { average: rated.reduce((a, b) => a + b, 0) / rated.length, rated: rated.length } : null;
    },

    // When a subtopic is replaced by better ones, what you did with it goes to all of them. Nothing new is counted as done today.
    carry(mod, { from, to }) {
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

    // Until you set a date yourself, the one in the module file is a placeholder.
    exam: (mod) => (exams[mod.id] ? { date: exams[mod.id], placeholder: false } : { date: mod.exam.date, placeholder: !!mod.exam.placeholder }),
    setExam(mod, date) {
      if (date) exams[mod.id] = date; else delete exams[mod.id];
      save('exams', exams);
    },
  };
}
