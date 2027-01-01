// A ref is a small saved pointer to a subtopic or a file: { mod, sub } or { mod, file }, all ids.
// A place is the real thing: { mod, sub } or { mod, file } with the module and subtopic themselves.
import { fileName } from './tabs.js';

export const hasFile = (mod, file) => mod.files.some((folder) => folder.files.some((f) => f.file === file));

export const refOf = ({ mod, sub, file }) => (sub ? { mod: mod.id, sub: sub.id } : { mod: mod.id, file });

export const sameRef = (a, b) => !!a && !!b && a.mod === b.mod && a.sub === b.sub && a.file === b.file;

// Null when the module, subtopic or file isn't there any more.
export function placeOf(modules, ref) {
  const mod = ref && modules.find((m) => m.id === ref.mod);
  if (!mod) return null;
  if (!ref.sub) return hasFile(mod, ref.file) ? { mod, file: ref.file } : null;
  const sub = mod.subtopics.find((s) => s.id === ref.sub);
  return sub ? { mod, sub } : null;
}

export const placeName = ({ mod, sub, file }) => (sub ? sub.name : fileName(mod, file));

// A saved list of refs, newest first or in the order added.
export function createRefs(saved, save, { newestFirst = false, limit = 50 } = {}) {
  let list = Array.isArray(saved) ? saved : [];
  // The oldest goes when there is no more room.
  const keep = (next) => { list = newestFirst ? next.slice(0, limit) : next.slice(-limit); save(list); };
  return {
    has: (place) => list.some((r) => sameRef(r, refOf(place))),
    add(place) {
      const ref = refOf(place);
      const rest = list.filter((r) => !sameRef(r, ref));
      keep(newestFirst ? [ref, ...rest] : [...rest, ref]);
    },
    remove(place) { keep(list.filter((r) => !sameRef(r, refOf(place)))); },
    places: (modules) => list.map((r) => placeOf(modules, r)).filter(Boolean),
  };
}
