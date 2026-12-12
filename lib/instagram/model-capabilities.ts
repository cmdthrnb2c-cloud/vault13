export const XAI_DEFAULT_VISION_MODEL = "grok-4.7";

export function modelAcceptsImages(model: string) {
  const name = model.trim().toLowerCase();
  if (!name) return false;
  if (name.includes("vision")) return true;
  if (/^grok-4\.7/.test(name)) return true;
  return /^(gpt-4o|gpt-4\.1|gpt-5)/.test(name);
}

export function resolveVisionModel(input: {
  provider: string;
  chatModel: string;
  configuredVisionModel?: string | null;
}) {
  const configured = input.configuredVisionModel?.trim() ?? "";
  if (configured) return configured;
  if (modelAcceptsImages(input.chatModel)) return input.chatModel;
  const provider = input.provider.trim().toLowerCase();
  if (provider === "xai" || provider === "grok") return XAI_DEFAULT_VISION_MODEL;
  return null;
}
