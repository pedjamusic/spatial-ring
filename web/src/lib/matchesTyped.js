const toWords = (text) =>
  text
    .normalize("NFD")
    .toLowerCase()
    // đ has no NFD decomposition, and our Serbian users type on English keyboards.
    .replace(/đ/g, "d")
    // Also drops the accents, which NFD split off as separate marks.
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .split(/\s+/)
    .filter(Boolean);

export function matchesTyped(text, typed) {
  const words = toWords(text);
  // Joined so that `km210` finds `K&M 210/9`.
  const joined = words.join("");
  const initials = words.map((word) => word[0]).join("");
  return toWords(typed).every((word) => joined.includes(word) || initials.startsWith(word));
}
