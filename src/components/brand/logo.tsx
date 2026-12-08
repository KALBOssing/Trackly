import { cn } from "@/lib/utils";

/**
 * The Trackly badge lives at /public/assets/aistudio/TRACKLY_LOGO_c0ef6d73.png.
 * Every page uses <Logo />, so changing it here updates the whole app.
 */
const LOGO_SRC = "/assets/aistudio/TRACKLY_LOGO_c0ef6d73.png";
const BRAND_NAME = "Trackly";

export function LogoMark({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={LOGO_SRC}
      alt="Trackly"
      referrerPolicy="no-referrer"
      className={cn("h-9 w-9 shrink-0 rounded-full object-cover shadow-sm ring-1 ring-border/40", className)}
    />
  );
}

export function Logo({
  className,
  markClassName,
  textClassName,
  showName = true,
}: {
  className?: string;
  markClassName?: string;
  textClassName?: string;
  showName?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 whitespace-nowrap shrink-0", className)}>
      <LogoMark className={markClassName} />
      {showName && (
        <span className={cn("font-display text-lg font-semibold tracking-tight", textClassName)}>{BRAND_NAME}</span>
      )}
    </span>
  );
}
