export function hostKey(code: string) {
  return `just-say-it:host:${code}`;
}

export function tvModeKey() {
  return "just-say-it:tv-mode";
}

export function playerKey(code: string) {
  return `just-say-it:player:${code}`;
}

export function nameKey() {
  return "just-say-it:name";
}

export function newToken() {
  return crypto.randomUUID();
}
