export function modelAcceptsImages(model: string) {
  const name = model.trim().toLowerCase();
  if (!name) return false;
  if (name.includes("vision")) return true;
  if (/^grok-4\.7/.test(name)) return true;
  return /^(gpt-4o|gpt-4\.1|gpt-5)/.test(name);
}
