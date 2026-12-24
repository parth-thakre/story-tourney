export function nowIso() {
  return new Date().toISOString();
}

export function wordCount(text: string) {
  const matches = text.trim().match(/\b\S+\b/g);
  return matches ? matches.length : 0;
}

export function stableHash(input: string) {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function shuffleWithSeed<T>(items: readonly T[], seedText: string) {
  const itemsCopy = [...items];
  let seed = stableHash(seedText) || 1;
  for (let index = itemsCopy.length - 1; index > 0; index -= 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const swapIndex = seed % (index + 1);
    [itemsCopy[index], itemsCopy[swapIndex]] = [itemsCopy[swapIndex], itemsCopy[index]];
  }
  return itemsCopy;
}

export function parseJsonText(text: string): unknown {
  const trimmed = text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^<think>\s*/i, "")
    .trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenced?.[1] ?? trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  const jsonText = start >= 0 && end > start ? candidate.slice(start, end + 1) : candidate;
  try {
    return JSON.parse(jsonText);
  } catch {
    const repaired = jsonText
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/\u0000/g, "")
      .trim();
    return JSON.parse(repaired);
  }
}

export function truncate(text: string, maxLength: number) {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1)}…`;
}
