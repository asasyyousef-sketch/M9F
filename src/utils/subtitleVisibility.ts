export interface SubtitleVisibilityState {
  primaryOn: boolean;
  secondaryOn: boolean;
  hasPrimary: boolean;
  hasSecondary: boolean;
}

export interface SubtitleVisibilityResult {
  primaryOn: boolean;
  secondaryOn: boolean;
  overlayOn: boolean;
}

export type SubtitleVisibilityAction =
  | "swipe_up"
  | "swipe_down"
  | "toggle_primary"
  | "toggle_secondary"
  | "toggle_overlay";

/**
 * Normalizes display visibility against actually bound tracks.
 * Guarantees that an unbound track can NEVER be marked visible
 * and overlayOn is strictly equal to (primaryOn || secondaryOn).
 */
export function normalizeSubtitleVisibility(
  rawPrimary: boolean,
  rawSecondary: boolean,
  hasPrimary: boolean,
  hasSecondary: boolean
): SubtitleVisibilityResult {
  const primaryOn = Boolean(hasPrimary && rawPrimary);
  const secondaryOn = Boolean(hasSecondary && rawSecondary);
  return {
    primaryOn,
    secondaryOn,
    overlayOn: primaryOn || secondaryOn
  };
}

/**
 * Pure, deterministic state transition for subtitle display visibility.
 * Strictly NEVER modifies track bindings (primaryTrackId / secondaryTrackId)
 * and NEVER leaves a hidden track silently armed.
 */
export function computeNextSubtitleVisibility(
  state: SubtitleVisibilityState,
  action: SubtitleVisibilityAction
): SubtitleVisibilityResult {
  const current = normalizeSubtitleVisibility(
    state.primaryOn,
    state.secondaryOn,
    state.hasPrimary,
    state.hasSecondary
  );

  switch (action) {
    case "swipe_up": {
      if (state.hasPrimary && !current.primaryOn) {
        // 1st swipe UP from hidden -> show PRIMARY ONLY (never resurrect secondary!)
        return normalizeSubtitleVisibility(true, current.secondaryOn, state.hasPrimary, state.hasSecondary);
      }
      if (state.hasSecondary && !current.secondaryOn) {
        // 2nd swipe UP (or 1st swipe if only secondary is bound) -> show SECONDARY
        return normalizeSubtitleVisibility(current.primaryOn, true, state.hasPrimary, state.hasSecondary);
      }
      return current;
    }

    case "swipe_down": {
      if (current.secondaryOn) {
        // 1st swipe DOWN -> hide SECONDARY only (keep primary if it was on)
        return normalizeSubtitleVisibility(current.primaryOn, false, state.hasPrimary, state.hasSecondary);
      }
      if (current.primaryOn) {
        // 2nd swipe DOWN -> hide PRIMARY (all hidden)
        return normalizeSubtitleVisibility(false, false, state.hasPrimary, state.hasSecondary);
      }
      return { primaryOn: false, secondaryOn: false, overlayOn: false };
    }

    case "toggle_primary": {
      if (!state.hasPrimary) {
        return current;
      }
      return normalizeSubtitleVisibility(!current.primaryOn, current.secondaryOn, state.hasPrimary, state.hasSecondary);
    }

    case "toggle_secondary": {
      if (!state.hasSecondary) {
        return current;
      }
      return normalizeSubtitleVisibility(current.primaryOn, !current.secondaryOn, state.hasPrimary, state.hasSecondary);
    }

    case "toggle_overlay": {
      if (current.overlayOn) {
        return { primaryOn: false, secondaryOn: false, overlayOn: false };
      }
      if (state.hasPrimary) {
        return normalizeSubtitleVisibility(true, false, state.hasPrimary, state.hasSecondary);
      }
      if (state.hasSecondary) {
        return normalizeSubtitleVisibility(false, true, state.hasPrimary, state.hasSecondary);
      }
      return { primaryOn: false, secondaryOn: false, overlayOn: false };
    }
  }
}
