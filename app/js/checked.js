// What the student did with things that hadn't been checked yet, so they can be told when one turns out to be wrong.
// Only those are kept, and only until they have been checked and the student has been told.
export const quizKey = (mod, sub) => `${mod.code}/${sub.id}`;
export const answerKey = (mod, q) => `${mod.code}/answer/${q.id}`;

export function createChecked(saved) {
  const watchers = new Set();
  const all = () => ({ seen: {}, wrong: {}, ...saved.get('checked') });
  const edit = (change) => { const now = structuredClone(all()); change(now); saved.set('checked', now); };

  return {
    // They answered this quiz question, or read this answer.
    saw(key, what = '') { if (!(all().seen[key] || []).includes(what)) edit((now) => { now.seen[key] = [...(now.seen[key] || []), what]; }); },
    // What a check found: `gone` are quiz questions that were taken out, and `changed` is whether an answer was put right.
    settle({ code, kind, sub, q, gone = [], changed = false }) {
      const key = kind === 'quiz' ? quizKey({ code }, sub) : answerKey({ code }, q);
      const seen = all().seen[key];
      if (seen) {
        const wrong = kind === 'quiz' ? seen.filter((s) => gone.includes(s)) : changed ? seen : [];
        edit((now) => { delete now.seen[key]; if (wrong.length) now.wrong[key] = wrong; });
      }
      watchers.forEach((fn) => fn({ key, gone, changed }));
    },
    wrong: (key) => all().wrong[key] || [],
    told(key) { if (all().wrong[key]) edit((now) => { delete now.wrong[key]; }); },
    watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },
  };
}
