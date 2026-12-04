import { liteHref } from "./link";

export function useRouter() {
  return { push: href => window.location.assign(liteHref(href)) };
}
export function usePathname() {
  return typeof window === "undefined" ? "/" : window.location.pathname;
}
