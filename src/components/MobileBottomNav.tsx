import React from "react";
import { FolderOpen, BookMarked, Languages, Sparkles, Menu } from "lucide-react";

type TabType = "library" | "books" | "ai" | "ask-ai" | "trash" | "corrector" | "media" | "notes" | "shadowing" | "verbs" | "writing-duel" | "live";

interface MobileBottomNavProps {
  activeTab: TabType;
  onSelectLibrary: () => void;
  onSelectVerbs: () => void;
  onSelectBooks: () => void;
  onSelectAI: () => void;
  onOpenMenu: () => void;
  isDarkTheme?: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = React.memo(({
  activeTab,
  onSelectLibrary,
  onSelectVerbs,
  onSelectBooks,
  onSelectAI,
  onOpenMenu,
  isDarkTheme = false,
}) => {
  const navItems = [
    {
      id: "library",
      label: "المكتبة",
      icon: FolderOpen,
      active: activeTab === "library",
      onClick: onSelectLibrary,
      activeColor: isDarkTheme ? "text-blue-400 bg-blue-500/15" : "text-blue-600 bg-blue-50",
    },
    {
      id: "verbs",
      label: "الأفعال",
      icon: Languages,
      active: activeTab === "verbs",
      onClick: onSelectVerbs,
      activeColor: isDarkTheme ? "text-amber-400 bg-amber-500/15" : "text-amber-600 bg-amber-50",
    },
    {
      id: "books",
      label: "الكتب",
      icon: BookMarked,
      active: activeTab === "books",
      onClick: onSelectBooks,
      activeColor: isDarkTheme ? "text-indigo-400 bg-indigo-500/15" : "text-indigo-600 bg-indigo-50",
    },
    {
      id: "ai",
      label: "المساعد",
      icon: Sparkles,
      active: activeTab === "ai",
      onClick: onSelectAI,
      activeColor: isDarkTheme ? "text-violet-400 bg-violet-500/15" : "text-violet-600 bg-violet-50",
    },
  ];

  const isSecondaryActive =
    activeTab === "ask-ai" ||
    activeTab === "corrector" ||
    activeTab === "media" ||
    activeTab === "notes" ||
    activeTab === "shadowing" ||
    activeTab === "writing-duel" ||
    activeTab === "live" ||
    activeTab === "trash";

  return (
    <nav
      className={`md:hidden shrink-0 backdrop-blur-md border-t px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] z-30 transition-colors duration-200 ${
        isDarkTheme
          ? "bg-[#0B0D10]/95 border-white/[0.08] shadow-[0_-4px_16px_rgba(0,0,0,0.45)]"
          : "bg-white/95 border-slate-200/90 shadow-[0_-4px_16px_rgba(15,23,42,0.05)]"
      }`}
      dir="rtl"
      aria-label="التنقل السريع للجوال"
    >
      <div className="grid grid-cols-5 gap-1 items-center max-w-md mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl transition-colors cursor-pointer ${
                item.active
                  ? `${item.activeColor} font-extrabold`
                  : isDarkTheme
                  ? "text-slate-400 hover:text-white hover:bg-white/[0.06] font-semibold"
                  : "text-slate-500 hover:text-slate-800 hover:bg-slate-50 font-semibold"
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="text-[10px] leading-tight truncate max-w-full">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl transition-colors cursor-pointer ${
            isSecondaryActive
              ? isDarkTheme
                ? "text-white bg-white/[0.12] font-extrabold"
                : "text-slate-900 bg-slate-100 font-extrabold"
              : isDarkTheme
              ? "text-slate-400 hover:text-white hover:bg-white/[0.06] font-semibold"
              : "text-slate-500 hover:text-slate-800 hover:bg-slate-50 font-semibold"
          }`}
        >
          <Menu className="w-[18px] h-[18px] shrink-0" />
          <span className="text-[10px] leading-tight">المزيد</span>
        </button>
      </div>
    </nav>
  );
});
