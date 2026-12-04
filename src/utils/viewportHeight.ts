/**
 * Synchronizes CSS custom properties (`--app-vh`, `--app-height`, `--app-offset-top`)
 * with the real visible browser viewport height (`visualViewport` / `window.innerHeight`).
 *
 * Fixes iPadOS / iOS Safari bottom clipping caused by `100vh` resolving to `100lvh`
 * (ignoring Safari's address bar, tab bar, bookmarks bar, and software keyboard),
 * as well as stale viewport dimensions after orientation changes or keyboard blur.
 */
export function syncAppViewportHeight(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  try {
    const vv = window.visualViewport;
    const isUnzoomed = !vv || Math.abs((vv.scale || 1) - 1) < 0.05;
    const rawHeight =
      isUnzoomed && vv && vv.height > 100
        ? vv.height
        : window.innerHeight || document.documentElement.clientHeight || 0;

    if (rawHeight > 100) {
      const roundedHeight = Math.round(rawHeight * 100) / 100;
      const rootStyle = document.documentElement.style;
      const nextHeight = `${roundedHeight}px`;
      if (rootStyle.getPropertyValue("--app-height") !== nextHeight) {
        rootStyle.setProperty("--app-vh", `${roundedHeight * 0.01}px`);
        rootStyle.setProperty("--app-height", nextHeight);
      }

      const offsetTop = isUnzoomed && vv && vv.offsetTop > 0 ? Math.round(vv.offsetTop) : 0;
      const nextOffset = `${offsetTop}px`;
      if (rootStyle.getPropertyValue("--app-offset-top") !== nextOffset) {
        rootStyle.setProperty("--app-offset-top", nextOffset);
      }
    }
  } catch {
    // Ignore read errors on restricted WebViews
  }
}

export function initViewportHeightFix(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  let rafId = 0;
  const timers: number[] = [];

  const clearTimers = () => {
    while (timers.length > 0) {
      const id = timers.pop();
      if (id !== undefined) window.clearTimeout(id);
    }
  };

  const scheduleSync = () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      syncAppViewportHeight();
    });
  };

  const scheduleDelayedSync = () => {
    scheduleSync();
    clearTimers();
    // iPadOS Safari frequently updates innerHeight / visualViewport asynchronously after rotation or keyboard dismissal
    timers.push(window.setTimeout(syncAppViewportHeight, 100));
    timers.push(window.setTimeout(syncAppViewportHeight, 280));
    timers.push(window.setTimeout(syncAppViewportHeight, 550));
  };

  const handleFocusOut = () => {
    scheduleDelayedSync();
    // Guard against iOS/iPadOS Safari leaving the root document scrolled after dismissing the keyboard
    timers.push(
      window.setTimeout(() => {
        try {
          if (!document.fullscreenElement && (window.scrollY !== 0 || window.scrollX !== 0)) {
            window.scrollTo(0, 0);
          }
          syncAppViewportHeight();
        } catch {
          // Ignore
        }
      }, 150)
    );
  };

  const handleWindowScroll = () => {
    try {
      const activeTag = document.activeElement?.tagName;
      const isEditing =
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;
      if (!isEditing && !document.fullscreenElement && (window.scrollY !== 0 || window.scrollX !== 0)) {
        window.scrollTo(0, 0);
      }
    } catch {
      // Ignore
    }
    scheduleSync();
  };

  syncAppViewportHeight();

  window.addEventListener("resize", scheduleSync, { passive: true });
  window.addEventListener("orientationchange", scheduleDelayedSync, { passive: true });
  window.addEventListener("pageshow", scheduleDelayedSync, { passive: true });
  window.addEventListener("focusin", scheduleSync, { passive: true });
  window.addEventListener("focusout", handleFocusOut, { passive: true });
  window.addEventListener("scroll", handleWindowScroll, { passive: true });
  document.addEventListener("visibilitychange", scheduleDelayedSync, { passive: true });

  const vv = window.visualViewport;
  if (vv) {
    vv.addEventListener("resize", scheduleSync, { passive: true });
    vv.addEventListener("scroll", scheduleSync, { passive: true });
  }

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    clearTimers();
    window.removeEventListener("resize", scheduleSync);
    window.removeEventListener("orientationchange", scheduleDelayedSync);
    window.removeEventListener("pageshow", scheduleDelayedSync);
    window.removeEventListener("focusin", scheduleSync);
    window.removeEventListener("focusout", handleFocusOut);
    window.removeEventListener("scroll", handleWindowScroll);
    document.removeEventListener("visibilitychange", scheduleDelayedSync);
    if (vv) {
      vv.removeEventListener("resize", scheduleSync);
      vv.removeEventListener("scroll", scheduleSync);
    }
  };
}
