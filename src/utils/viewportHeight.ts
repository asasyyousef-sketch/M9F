/**
 * Lightweight Safari / iPadOS keyboard-dismissal scroll guard.
 *
 * Dynamic `visualViewport` height/offsetTop measuring (`--app-height` / `--app-vh` / `--app-offset-top`)
 * has been intentionally removed because resizing the root container when the iOS/iPadOS software
 * keyboard opens causes Safari to miscalculate scroll offsets, push inputs off-screen, and expose
 * blank white gaps. Pure CSS `100dvh` / `1dvh` handles Safari toolbars natively without shrinking
 * on keyboard focus.
 */
export function initViewportHeightFix(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  // Clear any stale inline viewport CSS variables if present
  try {
    const rootStyle = document.documentElement.style;
    rootStyle.removeProperty("--app-vh");
    rootStyle.removeProperty("--app-height");
    rootStyle.removeProperty("--app-offset-top");
  } catch {
    // Ignore
  }

  let blurTimer: number | null = null;

  const handleFocusOut = () => {
    if (blurTimer !== null) {
      window.clearTimeout(blurTimer);
    }
    // Only reset root window scroll after the software keyboard has actually dismissed
    // and focus did not move to another editable field.
    blurTimer = window.setTimeout(() => {
      blurTimer = null;
      try {
        const active = document.activeElement as HTMLElement | null;
        const stillEditing =
          Boolean(active) &&
          (active!.tagName === "INPUT" ||
            active!.tagName === "TEXTAREA" ||
            active!.tagName === "SELECT" ||
            active!.isContentEditable);

        if (!stillEditing && !document.fullscreenElement && (window.scrollY !== 0 || window.scrollX !== 0)) {
          window.scrollTo(0, 0);
        }
      } catch {
        // Ignore
      }
    }, 150);
  };

  window.addEventListener("focusout", handleFocusOut, { passive: true });

  return () => {
    if (blurTimer !== null) {
      window.clearTimeout(blurTimer);
    }
    window.removeEventListener("focusout", handleFocusOut);
  };
}
