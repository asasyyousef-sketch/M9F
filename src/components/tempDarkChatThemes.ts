// [TEMP DARK THEME STUDIO - REMOVE AFTER FINALIZING]
// Complete 5 dark-mode presets + per-element customization options using pure static Tailwind class strings.

export interface TempDarkSelection {
  presetId: string;
  surfaceId: string;
  userBubbleId: string;
  buttonAccentId: string;
  headingBoldId: string;
  bodyTextId: string;
  quoteWordId: string;
  subAccentId: string;
  tableImageId: string;
}

export interface SurfaceOption {
  id: string;
  label: string;
  swatchClass: string;
  outerBg: string;
  shellBg: string;
  shellBorder: string;
  cardBg: string;
  cardHoverBg: string;
  cardBorder: string;
  drawerBg: string;
  subtleBorder: string;
  mutedText: string;
  dimText: string;
}

export interface UserBubbleOption {
  id: string;
  label: string;
  swatchClass: string;
  bubbleClass: string;
}

export interface ButtonAccentOption {
  id: string;
  label: string;
  swatchClass: string;
  primaryBtnClass: string;
  disabledBtnClass: string;
  accentTextClass: string;
  accentBorderClass: string;
  accentFocusBorderClass: string;
  accentSoftCardClass: string;
  toggleActiveClass: string;
  toggleInactiveClass: string;
  pillActiveClass: string;
}

export interface HeadingBoldOption {
  id: string;
  label: string;
  swatchClass: string;
  h1Class: string;
  h2AndBoldClass: string;
}

export interface BodyTextOption {
  id: string;
  label: string;
  swatchClass: string;
  bodyClass: string;
  secondaryClass: string;
}

export interface QuoteWordOption {
  id: string;
  label: string;
  swatchClass: string;
  quoteTextClass: string;
  quoteActiveClass: string;
  doubleQuoteClass: string;
}

export interface SubAccentOption {
  id: string;
  label: string;
  swatchClass: string;
  h3Class: string;
  codeClass: string;
  bulletClass: string;
}

export interface TableImageOption {
  id: string;
  label: string;
  swatchClass: string;
  tableBoxClass: string;
  tableHeadClass: string;
  tableHeadCellBorderClass: string;
  tableDividerClass: string;
  tableRowAltClass: string;
  tableCellClass: string;
  imageCardClass: string;
  imageThumbClass: string;
  imageKeywordClass: string;
  imageCaptionClass: string;
  imageListenBtnClass: string;
}

export interface DarkStylePreset {
  id: string;
  name: string;
  subtitle: string;
  badgeDotA: string;
  badgeDotB: string;
  selection: Omit<TempDarkSelection, "presetId">;
}

export const TEMP_DARK_SURFACE_OPTIONS: SurfaceOption[] = [
  {
    id: "charcoal",
    label: "فحمي نقي",
    swatchClass: "bg-[#121417]",
    outerBg: "bg-[#0B0D10]",
    shellBg: "bg-[#121417]",
    shellBorder: "border-white/[0.08]",
    cardBg: "bg-[#1B1E23]",
    cardHoverBg: "hover:bg-[#23272E]",
    cardBorder: "border-white/[0.08]",
    drawerBg: "bg-[#16191D]",
    subtleBorder: "border-white/[0.08]",
    mutedText: "text-[#9AA3AF]",
    dimText: "text-[#7D8590]"
  },
  {
    id: "midnight",
    label: "ليلي كحلي",
    swatchClass: "bg-[#0B101B]",
    outerBg: "bg-[#070A12]",
    shellBg: "bg-[#0B101B]",
    shellBorder: "border-[#60A5FA]/15",
    cardBg: "bg-[#121A2B]",
    cardHoverBg: "hover:bg-[#192338]",
    cardBorder: "border-[#60A5FA]/15",
    drawerBg: "bg-[#0F1625]",
    subtleBorder: "border-[#60A5FA]/15",
    mutedText: "text-[#94A3B8]",
    dimText: "text-[#64748B]"
  },
  {
    id: "obsidian",
    label: "أسود زجاجي",
    swatchClass: "bg-[#09090B]",
    outerBg: "bg-[#050507]",
    shellBg: "bg-[#09090B]",
    shellBorder: "border-white/10",
    cardBg: "bg-[#141417]",
    cardHoverBg: "hover:bg-[#1C1C21]",
    cardBorder: "border-white/10",
    drawerBg: "bg-[#101013]",
    subtleBorder: "border-white/10",
    mutedText: "text-zinc-400",
    dimText: "text-zinc-500"
  },
  {
    id: "emerald-slate",
    label: "زمردي داكن",
    swatchClass: "bg-[#0C1311]",
    outerBg: "bg-[#070C0A]",
    shellBg: "bg-[#0C1311]",
    shellBorder: "border-emerald-400/15",
    cardBg: "bg-[#131D1A]",
    cardHoverBg: "hover:bg-[#1A2723]",
    cardBorder: "border-emerald-400/15",
    drawerBg: "bg-[#101815]",
    subtleBorder: "border-emerald-400/15",
    mutedText: "text-[#94ABA3]",
    dimText: "text-[#647B73]"
  },
  {
    id: "velvet-indigo",
    label: "بنفسجي ليلي",
    swatchClass: "bg-[#111019]",
    outerBg: "bg-[#0A0910]",
    shellBg: "bg-[#111019]",
    shellBorder: "border-indigo-300/15",
    cardBg: "bg-[#191724]",
    cardHoverBg: "hover:bg-[#222030]",
    cardBorder: "border-indigo-300/15",
    drawerBg: "bg-[#15131F]",
    subtleBorder: "border-indigo-300/15",
    mutedText: "text-[#A4A1B8]",
    dimText: "text-[#736F88]"
  }
];

export const TEMP_DARK_USER_BUBBLE_OPTIONS: UserBubbleOption[] = [
  {
    id: "sky-solid",
    label: "سماوي صريح",
    swatchClass: "bg-[#67C6EE]",
    bubbleClass: "bg-[#67C6EE] text-[#0E171D]"
  },
  {
    id: "blue-glass",
    label: "أزرق زجاجي",
    swatchClass: "bg-[#3B82F6]",
    bubbleClass: "bg-[#3B82F6]/20 border border-[#60A5FA]/35 text-white"
  },
  {
    id: "dark-elevated",
    label: "رمادي داكن أنيق",
    swatchClass: "bg-zinc-700",
    bubbleClass: "bg-zinc-800 border border-white/15 text-white"
  },
  {
    id: "emerald-solid",
    label: "زمردي صريح",
    swatchClass: "bg-[#34D399]",
    bubbleClass: "bg-[#34D399] text-[#052016]"
  },
  {
    id: "indigo-glass",
    label: "بنفسجي زجاجي",
    swatchClass: "bg-[#818CF8]",
    bubbleClass: "bg-[#818CF8]/22 border border-[#A5B4FC]/40 text-white"
  },
  {
    id: "gold-solid",
    label: "ذهبي دافئ",
    swatchClass: "bg-[#FBBF24]",
    bubbleClass: "bg-[#FBBF24] text-[#1F1503]"
  }
];

export const TEMP_DARK_BUTTON_ACCENT_OPTIONS: ButtonAccentOption[] = [
  {
    id: "sky",
    label: "سماوي",
    swatchClass: "bg-[#67C6EE]",
    primaryBtnClass: "bg-[#67C6EE] hover:bg-[#7ED1F3] text-[#0E171D]",
    disabledBtnClass: "bg-[#252A32] text-[#636B76]",
    accentTextClass: "text-[#67C6EE]",
    accentBorderClass: "border-[#67C6EE]/40",
    accentFocusBorderClass: "focus-within:border-[#67C6EE]/70",
    accentSoftCardClass: "bg-[#1B1E23] border-[#67C6EE]/30",
    toggleActiveClass: "bg-[#67C6EE]",
    toggleInactiveClass: "bg-[#2C313A]",
    pillActiveClass: "bg-[#23272E] border-[#67C6EE]/50 text-[#67C6EE]"
  },
  {
    id: "sapphire",
    label: "أزرق ملكي",
    swatchClass: "bg-[#60A5FA]",
    primaryBtnClass: "bg-[#60A5FA] hover:bg-[#93C5FD] text-[#09111E]",
    disabledBtnClass: "bg-[#1B2436] text-[#5C6D88]",
    accentTextClass: "text-[#60A5FA]",
    accentBorderClass: "border-[#60A5FA]/40",
    accentFocusBorderClass: "focus-within:border-[#60A5FA]/70",
    accentSoftCardClass: "bg-[#121A2B] border-[#60A5FA]/35",
    toggleActiveClass: "bg-[#60A5FA]",
    toggleInactiveClass: "bg-[#232F46]",
    pillActiveClass: "bg-[#192338] border-[#60A5FA]/50 text-[#60A5FA]"
  },
  {
    id: "mono-white",
    label: "أبيض ناصع",
    swatchClass: "bg-[#F4F4F5]",
    primaryBtnClass: "bg-[#F4F4F5] hover:bg-white text-zinc-950",
    disabledBtnClass: "bg-zinc-800 text-zinc-500",
    accentTextClass: "text-white",
    accentBorderClass: "border-white/35",
    accentFocusBorderClass: "focus-within:border-white/60",
    accentSoftCardClass: "bg-[#141417] border-white/25",
    toggleActiveClass: "bg-white",
    toggleInactiveClass: "bg-zinc-700",
    pillActiveClass: "bg-zinc-800 border-white/35 text-white"
  },
  {
    id: "emerald",
    label: "زمردي",
    swatchClass: "bg-[#34D399]",
    primaryBtnClass: "bg-[#34D399] hover:bg-[#6EE7B7] text-[#052016]",
    disabledBtnClass: "bg-[#1A2823] text-[#567168]",
    accentTextClass: "text-[#34D399]",
    accentBorderClass: "border-[#34D399]/40",
    accentFocusBorderClass: "focus-within:border-[#34D399]/70",
    accentSoftCardClass: "bg-[#131D1A] border-[#34D399]/30",
    toggleActiveClass: "bg-[#34D399]",
    toggleInactiveClass: "bg-[#22332D]",
    pillActiveClass: "bg-[#1A2723] border-[#34D399]/50 text-[#34D399]"
  },
  {
    id: "indigo",
    label: "نيلي ناعم",
    swatchClass: "bg-[#A5B4FC]",
    primaryBtnClass: "bg-[#A5B4FC] hover:bg-[#C7D2FE] text-[#0F0E1A]",
    disabledBtnClass: "bg-[#242133] text-[#666280]",
    accentTextClass: "text-[#A5B4FC]",
    accentBorderClass: "border-[#A5B4FC]/40",
    accentFocusBorderClass: "focus-within:border-[#A5B4FC]/70",
    accentSoftCardClass: "bg-[#191724] border-[#A5B4FC]/30",
    toggleActiveClass: "bg-[#A5B4FC]",
    toggleInactiveClass: "bg-[#2C2840]",
    pillActiveClass: "bg-[#222030] border-[#A5B4FC]/50 text-[#A5B4FC]"
  },
  {
    id: "amber",
    label: "ذهبي دافئ",
    swatchClass: "bg-[#FBBF24]",
    primaryBtnClass: "bg-[#FBBF24] hover:bg-[#FCD34D] text-[#1F1503]",
    disabledBtnClass: "bg-[#2B2518] text-[#7A6B4A]",
    accentTextClass: "text-[#FBBF24]",
    accentBorderClass: "border-[#FBBF24]/40",
    accentFocusBorderClass: "focus-within:border-[#FBBF24]/70",
    accentSoftCardClass: "bg-[#1B1E23] border-[#FBBF24]/30",
    toggleActiveClass: "bg-[#FBBF24]",
    toggleInactiveClass: "bg-[#332E22]",
    pillActiveClass: "bg-[#23272E] border-[#FBBF24]/50 text-[#FBBF24]"
  }
];

export const TEMP_DARK_HEADING_BOLD_OPTIONS: HeadingBoldOption[] = [
  {
    id: "white",
    label: "أبيض ناصع",
    swatchClass: "bg-[#FFFFFF]",
    h1Class: "text-white",
    h2AndBoldClass: "text-[#FFFFFF]"
  },
  {
    id: "ice",
    label: "أبيض ثلجي",
    swatchClass: "bg-[#F1F5F9]",
    h1Class: "text-[#F8FAFC]",
    h2AndBoldClass: "text-[#F1F5F9]"
  },
  {
    id: "sky",
    label: "سماوي واضح",
    swatchClass: "bg-[#7DD3FC]",
    h1Class: "text-white",
    h2AndBoldClass: "text-[#7DD3FC]"
  },
  {
    id: "mint",
    label: "نعناعي واضح",
    swatchClass: "bg-[#6EE7B7]",
    h1Class: "text-white",
    h2AndBoldClass: "text-[#6EE7B7]"
  },
  {
    id: "cream-gold",
    label: "ذهبي فاتح",
    swatchClass: "bg-[#FDE68A]",
    h1Class: "text-white",
    h2AndBoldClass: "text-[#FDE68A]"
  }
];

export const TEMP_DARK_BODY_TEXT_OPTIONS: BodyTextOption[] = [
  {
    id: "slate-200",
    label: "رمادي ناصع",
    swatchClass: "bg-[#E2E8F0]",
    bodyClass: "text-[#E2E8F0]",
    secondaryClass: "text-[#CBD5E1]"
  },
  {
    id: "bright-white",
    label: "أبيض مريح",
    swatchClass: "bg-[#F3F4F6]",
    bodyClass: "text-[#F3F4F6]",
    secondaryClass: "text-[#D1D5DB]"
  },
  {
    id: "zinc-200",
    label: "فضي متوازن",
    swatchClass: "bg-[#E4E4E7]",
    bodyClass: "text-[#E4E4E7]",
    secondaryClass: "text-zinc-300"
  },
  {
    id: "slate-300",
    label: "رمادي هادئ",
    swatchClass: "bg-[#CBD5E1]",
    bodyClass: "text-[#CBD5E1]",
    secondaryClass: "text-[#94A3B8]"
  }
];

export const TEMP_DARK_QUOTE_WORD_OPTIONS: QuoteWordOption[] = [
  {
    id: "sky",
    label: "سماوي فاتح",
    swatchClass: "bg-[#7DD3FC]",
    quoteTextClass: "text-[#7DD3FC] hover:text-[#BAE6FD]",
    quoteActiveClass: "text-[#BAE6FD]",
    doubleQuoteClass: "text-[#7DD3FC]"
  },
  {
    id: "soft-blue",
    label: "أزرق هادئ",
    swatchClass: "bg-[#93C5FD]",
    quoteTextClass: "text-[#93C5FD] hover:text-[#BFDBFE]",
    quoteActiveClass: "text-[#BFDBFE]",
    doubleQuoteClass: "text-[#93C5FD]"
  },
  {
    id: "white",
    label: "أبيض ناصع",
    swatchClass: "bg-[#FFFFFF]",
    quoteTextClass: "text-[#FFFFFF] hover:text-zinc-200",
    quoteActiveClass: "text-white",
    doubleQuoteClass: "text-[#FFFFFF]"
  },
  {
    id: "mint",
    label: "نعناعي",
    swatchClass: "bg-[#6EE7B7]",
    quoteTextClass: "text-[#6EE7B7] hover:text-[#A7F3D0]",
    quoteActiveClass: "text-[#A7F3D0]",
    doubleQuoteClass: "text-[#6EE7B7]"
  },
  {
    id: "gold",
    label: "ذهبي واضح",
    swatchClass: "bg-[#FCD34D]",
    quoteTextClass: "text-[#FCD34D] hover:text-[#FDE68A]",
    quoteActiveClass: "text-[#FDE68A]",
    doubleQuoteClass: "text-[#FCD34D]"
  },
  {
    id: "lavender",
    label: "بنفسجي هادئ",
    swatchClass: "bg-[#C4B5FD]",
    quoteTextClass: "text-[#C4B5FD] hover:text-[#DDD6FE]",
    quoteActiveClass: "text-[#DDD6FE]",
    doubleQuoteClass: "text-[#C4B5FD]"
  },
  {
    id: "peach",
    label: "مشمشي دافئ",
    swatchClass: "bg-[#FDBA74]",
    quoteTextClass: "text-[#FDBA74] hover:text-[#FED7AA]",
    quoteActiveClass: "text-[#FED7AA]",
    doubleQuoteClass: "text-[#FDBA74]"
  }
];

export const TEMP_DARK_SUB_ACCENT_OPTIONS: SubAccentOption[] = [
  {
    id: "sky",
    label: "سماوي",
    swatchClass: "bg-[#7DD3FC]",
    h3Class: "text-[#7DD3FC]",
    codeClass: "text-[#7DD3FC]",
    bulletClass: "text-[#7DD3FC]/80"
  },
  {
    id: "soft-blue",
    label: "أزرق هادئ",
    swatchClass: "bg-[#60A5FA]",
    h3Class: "text-[#93C5FD]",
    codeClass: "text-[#93C5FD]",
    bulletClass: "text-[#60A5FA]/80"
  },
  {
    id: "silver",
    label: "فضي محايد",
    swatchClass: "bg-[#D4D4D8]",
    h3Class: "text-white",
    codeClass: "text-zinc-200",
    bulletClass: "text-zinc-400"
  },
  {
    id: "teal",
    label: "تيل زمردي",
    swatchClass: "bg-[#5EEAD4]",
    h3Class: "text-[#5EEAD4]",
    codeClass: "text-[#6EE7B7]",
    bulletClass: "text-[#34D399]/80"
  },
  {
    id: "indigo",
    label: "نيلي",
    swatchClass: "bg-[#A5B4FC]",
    h3Class: "text-[#A5B4FC]",
    codeClass: "text-[#C4B5FD]",
    bulletClass: "text-[#A5B4FC]/80"
  },
  {
    id: "gold",
    label: "ذهبي",
    swatchClass: "bg-[#FCD34D]",
    h3Class: "text-[#FCD34D]",
    codeClass: "text-[#FDE68A]",
    bulletClass: "text-[#FBBF24]/80"
  }
];

export const TEMP_DARK_TABLE_IMAGE_OPTIONS: TableImageOption[] = [
  {
    id: "charcoal-clean",
    label: "فحمي محايد",
    swatchClass: "bg-[#1a1c21]",
    tableBoxClass: "border-zinc-800 bg-[#1a1c21]",
    tableHeadClass: "bg-zinc-900/90 text-zinc-100 border-zinc-800",
    tableHeadCellBorderClass: "border-zinc-800",
    tableDividerClass: "divide-zinc-800/80",
    tableRowAltClass: "bg-zinc-900/35 hover:bg-zinc-800/50",
    tableCellClass: "text-zinc-200 border-zinc-800/70",
    imageCardClass: "bg-[#14171B] border-white/[0.08] hover:border-white/[0.16]",
    imageThumbClass: "bg-[#121417] border-white/10",
    imageKeywordClass: "text-zinc-100",
    imageCaptionClass: "text-zinc-400",
    imageListenBtnClass: "bg-[#1B1E23] hover:bg-[#23272E] text-[#67C6EE] border-white/[0.08]"
  },
  {
    id: "midnight-blue",
    label: "أزرق ليلي",
    swatchClass: "bg-[#101829]",
    tableBoxClass: "border-[#60A5FA]/20 bg-[#0F1624]",
    tableHeadClass: "bg-[#162036] text-slate-100 border-[#60A5FA]/20",
    tableHeadCellBorderClass: "border-[#60A5FA]/15",
    tableDividerClass: "divide-[#60A5FA]/10",
    tableRowAltClass: "bg-[#141D30]/60 hover:bg-[#19253D]",
    tableCellClass: "text-slate-200 border-[#60A5FA]/10",
    imageCardClass: "bg-[#0F1624] border-[#60A5FA]/20 hover:border-[#60A5FA]/35",
    imageThumbClass: "bg-[#0B101B] border-[#60A5FA]/20",
    imageKeywordClass: "text-white",
    imageCaptionClass: "text-slate-400",
    imageListenBtnClass: "bg-[#162036] hover:bg-[#1D2A45] text-[#60A5FA] border-[#60A5FA]/20"
  },
  {
    id: "obsidian-mono",
    label: "أسود زجاجي",
    swatchClass: "bg-[#111114]",
    tableBoxClass: "border-white/10 bg-[#101013]",
    tableHeadClass: "bg-[#18181C] text-white border-white/10",
    tableHeadCellBorderClass: "border-white/10",
    tableDividerClass: "divide-white/[0.07]",
    tableRowAltClass: "bg-white/[0.03] hover:bg-white/[0.06]",
    tableCellClass: "text-zinc-200 border-white/[0.07]",
    imageCardClass: "bg-[#101013] border-white/10 hover:border-white/25",
    imageThumbClass: "bg-[#09090B] border-white/15",
    imageKeywordClass: "text-white",
    imageCaptionClass: "text-zinc-400",
    imageListenBtnClass: "bg-[#18181C] hover:bg-[#222228] text-white border-white/15"
  },
  {
    id: "emerald-slate",
    label: "زمردي هادئ",
    swatchClass: "bg-[#101A17]",
    tableBoxClass: "border-emerald-400/20 bg-[#0F1815]",
    tableHeadClass: "bg-[#15231E] text-emerald-50 border-emerald-400/20",
    tableHeadCellBorderClass: "border-emerald-400/15",
    tableDividerClass: "divide-emerald-400/10",
    tableRowAltClass: "bg-emerald-950/30 hover:bg-emerald-950/50",
    tableCellClass: "text-slate-200 border-emerald-400/10",
    imageCardClass: "bg-[#0F1815] border-emerald-400/20 hover:border-emerald-400/35",
    imageThumbClass: "bg-[#0B1210] border-emerald-400/20",
    imageKeywordClass: "text-white",
    imageCaptionClass: "text-[#94ABA3]",
    imageListenBtnClass: "bg-[#15231E] hover:bg-[#1C2E27] text-[#34D399] border-emerald-400/20"
  },
  {
    id: "velvet-indigo",
    label: "بنفسجي دافئ",
    swatchClass: "bg-[#161422]",
    tableBoxClass: "border-indigo-300/20 bg-[#14121F]",
    tableHeadClass: "bg-[#1E1B2E] text-indigo-50 border-indigo-300/20",
    tableHeadCellBorderClass: "border-indigo-300/15",
    tableDividerClass: "divide-indigo-300/10",
    tableRowAltClass: "bg-indigo-950/25 hover:bg-indigo-950/45",
    tableCellClass: "text-slate-200 border-indigo-300/10",
    imageCardClass: "bg-[#14121F] border-indigo-300/20 hover:border-indigo-300/35",
    imageThumbClass: "bg-[#100E18] border-indigo-300/20",
    imageKeywordClass: "text-white",
    imageCaptionClass: "text-[#A4A1B8]",
    imageListenBtnClass: "bg-[#1E1B2E] hover:bg-[#27233B] text-[#A5B4FC] border-indigo-300/20"
  }
];

export const TEMP_DARK_STYLE_PRESETS: DarkStylePreset[] = [
  {
    id: "charcoal-sky",
    name: "1. الفحمي السماوي النقي",
    subtitle: "فحمي نظيف + أبيض ناصع + سماوي متوازن",
    badgeDotA: "bg-[#1B1E23]",
    badgeDotB: "bg-[#67C6EE]",
    selection: {
      surfaceId: "charcoal",
      userBubbleId: "sky-solid",
      buttonAccentId: "sky",
      headingBoldId: "white",
      bodyTextId: "slate-200",
      quoteWordId: "sky",
      subAccentId: "sky",
      tableImageId: "charcoal-clean"
    }
  },
  {
    id: "midnight-sapphire",
    name: "2. الليل الأزرق العميق",
    subtitle: "خلفية كحلية عميقة + رسالة زجاجية + أزرق ملكي",
    badgeDotA: "bg-[#0B101B]",
    badgeDotB: "bg-[#60A5FA]",
    selection: {
      surfaceId: "midnight",
      userBubbleId: "blue-glass",
      buttonAccentId: "sapphire",
      headingBoldId: "white",
      bodyTextId: "slate-200",
      quoteWordId: "soft-blue",
      subAccentId: "soft-blue",
      tableImageId: "midnight-blue"
    }
  },
  {
    id: "obsidian-mono",
    name: "3. الأسود الزجاجي الناصع",
    subtitle: "أبيض وأسود نقي بدون تشتيت لوني",
    badgeDotA: "bg-[#09090B]",
    badgeDotB: "bg-[#FFFFFF]",
    selection: {
      surfaceId: "obsidian",
      userBubbleId: "dark-elevated",
      buttonAccentId: "mono-white",
      headingBoldId: "white",
      bodyTextId: "zinc-200",
      quoteWordId: "white",
      subAccentId: "silver",
      tableImageId: "obsidian-mono"
    }
  },
  {
    id: "emerald-focus",
    name: "4. الزمردي المريح للعين",
    subtitle: "تباين مريح للقراءة الطويلة بلمسة نعناعية",
    badgeDotA: "bg-[#0C1311]",
    badgeDotB: "bg-[#34D399]",
    selection: {
      surfaceId: "emerald-slate",
      userBubbleId: "emerald-solid",
      buttonAccentId: "emerald",
      headingBoldId: "white",
      bodyTextId: "slate-200",
      quoteWordId: "mint",
      subAccentId: "teal",
      tableImageId: "emerald-slate"
    }
  },
  {
    id: "velvet-gold",
    name: "5. البنفسجي الليلي والذهبي",
    subtitle: "أسطح ليلية دافئة + تمييز ذهبي ناصع للكلمات",
    badgeDotA: "bg-[#111019]",
    badgeDotB: "bg-[#FCD34D]",
    selection: {
      surfaceId: "velvet-indigo",
      userBubbleId: "indigo-glass",
      buttonAccentId: "indigo",
      headingBoldId: "white",
      bodyTextId: "bright-white",
      quoteWordId: "gold",
      subAccentId: "indigo",
      tableImageId: "velvet-indigo"
    }
  }
];

export const DEFAULT_TEMP_DARK_SELECTION: TempDarkSelection = {
  presetId: TEMP_DARK_STYLE_PRESETS[0].id,
  ...TEMP_DARK_STYLE_PRESETS[0].selection
};

export interface ResolvedDarkTheme {
  selection: TempDarkSelection;
  surface: SurfaceOption;
  userBubble: UserBubbleOption;
  buttonAccent: ButtonAccentOption;
  headingBold: HeadingBoldOption;
  bodyText: BodyTextOption;
  quoteWord: QuoteWordOption;
  subAccent: SubAccentOption;
  tableImage: TableImageOption;
}

export function resolveDarkTheme(sel: TempDarkSelection): ResolvedDarkTheme {
  const surface = TEMP_DARK_SURFACE_OPTIONS.find((x) => x.id === sel.surfaceId) || TEMP_DARK_SURFACE_OPTIONS[0];
  const userBubble = TEMP_DARK_USER_BUBBLE_OPTIONS.find((x) => x.id === sel.userBubbleId) || TEMP_DARK_USER_BUBBLE_OPTIONS[0];
  const buttonAccent = TEMP_DARK_BUTTON_ACCENT_OPTIONS.find((x) => x.id === sel.buttonAccentId) || TEMP_DARK_BUTTON_ACCENT_OPTIONS[0];
  const headingBold = TEMP_DARK_HEADING_BOLD_OPTIONS.find((x) => x.id === sel.headingBoldId) || TEMP_DARK_HEADING_BOLD_OPTIONS[0];
  const bodyText = TEMP_DARK_BODY_TEXT_OPTIONS.find((x) => x.id === sel.bodyTextId) || TEMP_DARK_BODY_TEXT_OPTIONS[0];
  const quoteWord = TEMP_DARK_QUOTE_WORD_OPTIONS.find((x) => x.id === sel.quoteWordId) || TEMP_DARK_QUOTE_WORD_OPTIONS[0];
  const subAccent = TEMP_DARK_SUB_ACCENT_OPTIONS.find((x) => x.id === sel.subAccentId) || TEMP_DARK_SUB_ACCENT_OPTIONS[0];
  const tableImage = TEMP_DARK_TABLE_IMAGE_OPTIONS.find((x) => x.id === sel.tableImageId) || TEMP_DARK_TABLE_IMAGE_OPTIONS[0];

  return {
    selection: sel,
    surface,
    userBubble,
    buttonAccent,
    headingBold,
    bodyText,
    quoteWord,
    subAccent,
    tableImage
  };
}
