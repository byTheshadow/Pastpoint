/** Paired markers allow SMS excerpts to appear within ordinary play text. */
export function parsePlayFormat(text: string) {
  const match = text.trim().match(/^\[皮下\]\s*/);
  return { isOoc: Boolean(match), body: match ? text.trim().slice(match[0].length).trim() : text.trim() };
}
export function formatPlayMessage(body: string, layer: "in-character" | "out-of-character") {
  return layer === "out-of-character" ? "[皮下] " + parsePlayFormat(body).body : body.trim();
}
export type PlayPart = { type: "text" | "sms"; text: string };
export function playParts(body: string): PlayPart[] {
  const parts: PlayPart[] = [];
  const pattern = /\[短信\]([\s\S]*?)\[\/短信\]/g;
  let end = 0;
  for (const match of body.matchAll(pattern)) {
    const start = match.index!;
    if (start > end) parts.push({ type: "text", text: body.slice(end, start) });
    parts.push({ type: "sms", text: match[1].trim() });
    end = start + match[0].length;
  }
  if (end === 0 && /^\[短信\]/.test(body))
    return [{ type: "sms", text: body.replace(/^\[短信\]\s*/, "") }];
  if (end < body.length) parts.push({ type: "text", text: body.slice(end) });
  return parts;
}
export function serializePlayParts(parts: PlayPart[]): string {
  return parts.map(p => p.type === "sms" ? "[短信]" + p.text + "[/短信]" : p.text).join("");
}
export function insertSms(draft: string, start: number, end: number) {
  const selected = draft.slice(start, end);
  return { text: draft.slice(0, start) + "[短信]" + selected + "[/短信]" + draft.slice(end),
    cursor: start + "[短信]".length + selected.length };
}
