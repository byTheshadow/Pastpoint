/** Only a leading marker changes the message layer. */
export function parsePlayFormat(text: string) {
  const match = text.trim().match(/^\[皮下\]\s*/);
  return { isOoc: Boolean(match), body: match ? text.trim().slice(match[0].length).trim() : text.trim() };
}

/** Encode a stored message for the model without exposing markers in the UI. */
export function formatPlayMessage(body: string, layer: "in-character" | "out-of-character") {
  return layer === "out-of-character" ? "[皮下] " + parsePlayFormat(body).body : body.trim();
}
