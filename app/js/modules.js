// Loads the module files listed in modules/index.json. To add a module, add its file and list it there.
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

export async function loadModules(get = (name) => fetch(`noodle://app/modules/${name}.json`).then((r) => r.json())) {
  const ids = await get('index');
  return Promise.all(ids.map((id) => get(id).then(prepare)));
}

export const neighbour = (mod, sub, step) => mod.subtopics[mod.subtopics.indexOf(sub) + step] || null;
