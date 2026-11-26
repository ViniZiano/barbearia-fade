export function reservationToken(value: string, origin: string) {
  const raw = value.trim();
  let token = raw;
  if (/^https?:\/\//i.test(raw)) {
    const url = new URL(raw);
    if (url.origin !== origin || !url.pathname.startsWith("/reserva/"))
      throw Error("Use o link da sua reserva na Fade.");
    token = url.pathname.slice("/reserva/".length);
  }
  if (!/^[A-Za-z0-9_-]{32,100}$/.test(token))
    throw Error("Confira o link da reserva.");
  return token;
}
