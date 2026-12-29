const ALIASES = {
  plumbing: ['plumbing', 'plumber', 'pipe repair', 'pipe fitting', 'leak repair'],
  'electrical work': ['electrical work', 'electrical', 'electrician', 'wiring', 'electrical repair'],
  'vehicle repair': ['vehicle repair', 'vehicle', 'mechanic', 'bike repair', 'bicycle repair', 'car repair', 'scooter repair', 'auto repair'],
  teaching: ['teaching', 'teacher', 'tutor', 'tutoring', 'education'],
  'computer assistance': ['computer assistance', 'computer', 'computer repair', 'laptop repair', 'tech support', 'technical support', 'it support', 'technology assistance'],
  gardening: ['gardening', 'gardener', 'garden care', 'landscaping'],
  cooking: ['cooking', 'cook', 'chef', 'meal preparation', 'food preparation'],
  carpentry: ['carpentry', 'carpenter', 'woodwork', 'woodworking'],
  tailoring: ['tailoring', 'tailor', 'sewing', 'stitching'],
};

export function normalizeSkill(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function canonicalSkill(value) {
  const normalized = normalizeSkill(value);
  if (!normalized) return '';
  for (const [canonical, aliases] of Object.entries(ALIASES)) {
    if (aliases.includes(normalized)) return canonical;
    // Handle simple plural user tags without making unrelated words equivalent.
    if (normalized.endsWith('s') && aliases.includes(normalized.slice(0, -1))) return canonical;
  }
  return normalized.endsWith('s') && normalized.length > 3 ? normalized.slice(0, -1) : normalized;
}

export function skillsMatch(required, offered) {
  const left = canonicalSkill(required);
  const right = canonicalSkill(offered);
  return Boolean(left && right && left === right);
}

export function skillListsIntersect(required = [], offered = []) {
  return required.some((requiredSkill) => offered.some((offeredSkill) => skillsMatch(requiredSkill, offeredSkill)));
}

export function cleanSkillTags(values = [], max = 20) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const clean = String(value || '').trim().replace(/\s+/g, ' ');
    const key = normalizeSkill(clean);
    if (!clean || clean.length > 60 || seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= max) break;
  }
  return result;
}
