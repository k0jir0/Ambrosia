export function liteHref(href) {
  if (href.startsWith("/markets/")) {
    const [path, query] = href.split("?");
    const symbol = decodeURIComponent(path.slice("/markets/".length).replace(/\/$/, ""));
    const params = new URLSearchParams(query);
    if (symbol !== "AAPL") params.set("ticker", symbol);
    return `/markets/AAPL/${params.size ? `?${params}` : ""}`;
  }
  const match = /^\/review\/([^/?#]+)$/.exec(href);
  if (match?.[1].startsWith("atr-")) return "/review/example/";
  if (match && !["new", "packet", "example"].includes(match[1])) return `/review/packet/?id=${match[1]}`;
  return href;
}

export default function Link({ href, children, ...props }) {
  return <a href={liteHref(href)} {...props}>{children}</a>;
}
