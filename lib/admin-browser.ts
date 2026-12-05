let accessToken: string | null = null;

export function setAdminAccessToken(token: string | null) {
  accessToken = token;
}

export function adminFetch(input: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  return fetch(input, { ...init, headers, cache: "no-store" });
}
