export default function Image({ fill, priority, className, alt, ...props }) {
  // The static site serves the original artwork directly; it has no image server.
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt={alt} {...props} className={`${fill ? "absolute inset-0 h-full w-full " : ""}${className || ""}`} fetchPriority={priority ? "high" : undefined} />;
}
