function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function dealMatchStages(pool, count, capacity) {
  return splitMatchStages(shuffled(pool).slice(0, count), capacity);
}

export function splitMatchStages(deck, capacity) {
  const stages = [];
  const totalStages = Math.ceil(deck.length / capacity);
  let offset = 0;
  for (let i = 0; i < totalStages; i++) {
    const size = Math.ceil((deck.length - offset) / (totalStages - i));
    stages.push(deck.slice(offset, offset + size));
    offset += size;
  }
  return stages;
}

export function dealMatchCards(pairs) {
  return shuffled(pairs.flatMap(([front, back], pair) => [
    { id: `a-${pair}`, pair, text: front },
    { id: `b-${pair}`, pair, text: back },
  ]));
}
