// The student's modules, read from their own folder. The app has none of its own.
export function prepare(mod) {
  mod.subtopics = [];
  for (const topic of mod.topics) {
    for (const sub of topic.subtopics) {
      sub.topic = topic;
      mod.subtopics.push(sub);
    }
  }
  return mod;
}

// Fills `modules` in place, because every screen holds on to the same list. Gives the folders that couldn't be read.
export async function loadModules(modules, list = () => window.noodle.modules.list()) {
  const { modules: found = [], broken = [], git = false } = await list();
  modules.splice(0, modules.length, ...found.map(prepare));
  return { broken, git };
}

export const neighbour = (mod, sub, step) => mod.subtopics[mod.subtopics.indexOf(sub) + step] || null;
