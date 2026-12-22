// Remembers where you were: for each subtopic or file, the tabs, scroll position and open answers of
// both sides, and which one you had open last. No screen in here, so it can be tested on its own.
export function createPlaces(saved, save) {
  const all = saved?.all || {};
  let last = saved?.last || null;
  const key = (mod, { sub, file }) => (sub ? `${mod.id}/${sub.id}` : `${mod.id}/file:${file}`);
  const write = () => save('places', { all, last });

  return {
    sides: (mod, where) => all[key(mod, where)] || [],
    keep(mod, where, sides) {
      all[key(mod, where)] = sides;
      write();
    },
    visit(mod, { sub, file }) {
      last = sub ? { mod: mod.id, sub: sub.id } : { mod: mod.id, file };
      write();
    },
    // Null when there is nothing to go back to, or it has since left the module.
    last(modules) {
      const mod = last && modules.find((m) => m.id === last.mod);
      if (!mod) return null;
      if (last.sub) {
        const sub = mod.subtopics.find((s) => s.id === last.sub);
        return sub ? { mod, sub } : null;
      }
      return hasFile(mod, last.file) ? { mod, file: last.file } : null;
    },
  };
}

export const hasFile = (mod, file) => mod.files.some((folder) => folder.files.some((f) => f.file === file));

// A scroll position is [n, part]: the nth page or question, and how far down it, so it survives a resized window.
// tops and heights belong to those pages, y is the scroll position.
export function toAnchor(boxes, y) {
  let n = 0;
  while (n + 1 < boxes.length && boxes[n + 1].top <= y) n += 1;
  if (!boxes.length || y <= 0) return [0, 0];
  const { top, height } = boxes[n];
  return n === 0 && y < top ? [0, 0] : [n, Math.round(Math.min(1.5, (y - top) / Math.max(1, height)) * 1000) / 1000];
}

export function fromAnchor(boxes, [n, part] = [0, 0]) {
  if (!boxes.length || (n === 0 && part === 0)) return 0;
  const box = boxes[Math.min(n, boxes.length - 1)];
  return box.top + part * box.height;
}
