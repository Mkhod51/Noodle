// Replies are streamed as lines that start with "data: ". Gives back what arrived whole, and the half line still coming.
function readEvents(buffer) {
  const lines = buffer.split(/\r?\n/);
  const rest = lines.pop();
  return { events: lines.filter((l) => l.startsWith('data:') && l.slice(5).trim() !== '[DONE]').map((l) => JSON.parse(l.slice(5))), rest };
}

module.exports = { readEvents };
