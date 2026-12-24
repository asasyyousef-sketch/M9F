import React, { useState, useEffect } from "react";
import {
  FolderOpen,
  Settings,
  X,
  Database,
  Copy,
  Check,
  Sparkles,
  Trash2,
  PenTool,
  Film,
  PanelRightClose,
  PanelRightOpen,
  BookMarked,
  NotebookPen,
  Headphones,
  Languages,
  LogOut,
  Swords,
  MessageSquare,
  Radio
} from "lucide-react";
import { Folder as FolderType, Flashcard, DbStatus } from "../types";
import { useAuth } from "../context/AuthContext";
import {
  loadSecondarySectionsVisibility,
  SecondarySectionsVisibility
} from "../utils/sidebarSections";
import { PWAInstallButton } from "./PWAInstallBanner";

interface SidebarProps {
  folders: FolderType[];
  cards?: Flashcard[];
  activeFolderId: string;
  onSelectFolder: (id: string) => void;
  onHomeClick: () => void;
  onSettingsClick?: () => void;
  isOpen?: boolean;
  onClose?: () => void;
  dbStatus?: DbStatus;
  activeTab?: "library" | "books" | "ai" | "ask-ai" | "trash" | "corrector" | "media" | "notes" | "shadowing" | "verbs" | "writing-duel" | "live";
  onSelectBooks?: () => void;
  onSelectAI?: () => void;
  onSelectAskAI?: () => void;
  onSelectTrash?: () => void;
  onSelectCorrector?: () => void;
  onSelectMedia?: () => void;
  onSelectNotes?: () => void;
  onSelectShadowing?: () => void;
  onSelectVerbs?: () => void;
  onSelectWritingDuel?: () => void;
  onSelectLive?: () => void;
  liveInvitationsCount?: number;
  onDataReloaded?: (folders: any[], cards: any[]) => void;
  isDarkTheme?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = React.memo(({
  activeTab = "library",
  onSelectFolder,
  onHomeClick,
  onSettingsClick,
  isOpen = false,
  onClose,
  dbStatus,
  onSelectBooks,
  onSelectAI,
  onSelectAskAI,
  onSelectTrash,
  onSelectCorrector,
  onSelectMedia,
  onSelectNotes,
  onSelectShadowing,
  onSelectVerbs,
  onSelectWritingDuel,
  onSelectLive,
  liveInvitationsCount = 0,
  isDarkTheme = false
}) => {
  // Collapsible Mini-Rail state (Desktop only via md: classes)
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("sidebar_collapsed", String(next));
      } catch {}
      return next;
    });
  };

  // Secondary sidebar sections visibility (hidden by default; controlled from Settings)
  const [secondaryVisibility, setSecondaryVisibility] = useState<SecondarySectionsVisibility>(
    () => loadSecondarySectionsVisibility()
  );

  useEffect(() => {
    const syncVisibility = () => {
      setSecondaryVisibility(loadSecondarySectionsVisibility());
    };
    window.addEventListener("app_settings_changed", syncVisibility);
    window.addEventListener("storage", syncVisibility);
    return () => {
      window.removeEventListener("app_settings_changed", syncVisibility);
      window.removeEventListener("storage", syncVisibility);
    };
  }, []);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!isOpen || !onClose) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  const hasAnySecondaryMediaSection =
    secondaryVisibility.media || secondaryVisibility.notes || secondaryVisibility.shadowing;

  const { currentUser, logout } = useAuth();
  const [isSqlModalOpen, setIsSqlModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  // Shared helpers for unified, calm navigation buttons (only active tab carries bold color)
  const getNavBtnClass = (isActive: boolean, activeClasses: string) =>
    `w-full relative flex items-center gap-3 rounded-xl text-right transition-colors duration-150 text-[12.5px] cursor-pointer group ${
      isCollapsed ? "px-3 h-10 md:justify-center md:px-0 md:w-10 md:mx-auto" : "px-3 h-10"
    } ${
      isActive
        ? `${activeClasses} font-bold shadow-xs`
        : isDarkTheme
        ? "font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white"
        : "font-semibold text-slate-600 hover:bg-slate-100/85 hover:text-slate-900"
    }`;

  const getIconClass = (isActive: boolean, inactiveTint: string) =>
    `w-[18px] h-[18px] shrink-0 transition-colors ${
      isActive ? "text-white" : inactiveTint
    }`;

  const labelClass = isCollapsed ? "truncate whitespace-nowrap md:hidden" : "truncate whitespace-nowrap";

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isOpen && (
        <div
          className={`fixed inset-0 backdrop-blur-xs z-40 md:hidden transition-opacity duration-200 ${
            isDarkTheme ? "bg-black/65" : "bg-black/40"
          }`}
          onClick={onClose}
        />
      )}

      {/* Sidebar aside */}
      <aside
        className={`fixed inset-y-0 right-0 z-50 font-sans text-sm flex flex-col border-l shrink-0 h-full overflow-hidden transition-[width,transform] duration-200 ease-out md:translate-x-0 md:relative md:flex select-none ${
          isDarkTheme
            ? "bg-[#0B0D10] border-white/[0.08] text-slate-100"
            : "bg-white border-slate-200/90"
        } ${
          isOpen ? "translate-x-0 shadow-2xl" : "translate-x-full md:translate-x-0"
        } ${isCollapsed ? "w-64 md:w-[68px] md:min-w-[68px] md:max-w-[68px]" : "w-64 min-w-[16rem] max-w-[16rem]"}`}
        dir="rtl"
      >
        {/* ========================================================================= */}
        {/* 1. SIDEBAR HEADER (Unified h-14 height matching main workspace headers)   */}
        {/* ========================================================================= */}
        <div
          className={`h-14 flex items-center border-b shrink-0 px-3.5 ${
            isDarkTheme ? "border-white/[0.08]" : "border-slate-200/80"
          } ${isCollapsed ? "justify-between md:justify-center md:px-2" : "justify-between"}`}
        >
          <div
            onClick={onHomeClick}
            className={`flex items-center gap-2.5 cursor-pointer group min-w-0 ${
              isCollapsed ? "md:hidden" : ""
            }`}
          >
            <div
              className={`w-8 h-8 rounded-xl overflow-hidden shadow-2xs border flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${
                isDarkTheme ? "border-white/[0.12] bg-[#161920]" : "border-slate-200/80 bg-white"
              }`}
            >
              <img
                src="/ico.png"
                alt="مدرب اللغات"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <h1 className={`text-sm font-black tracking-tight leading-none truncate ${isDarkTheme ? "text-white" : "text-slate-900"}`}>
                مدرب اللغات
              </h1>
              <span className="text-[10px] text-slate-400 font-medium">المنصة التعليمية</span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Desktop Collapse / Expand Toggle */}
            <button
              type="button"
              onClick={toggleCollapsed}
              className={`hidden md:flex w-9 h-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                isDarkTheme
                  ? "text-slate-400 hover:text-white hover:bg-white/[0.08]"
                  : "text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              }`}
              title={isCollapsed ? "توسيع القائمة الجانبية" : "طي القائمة الجانبية"}
              aria-label={isCollapsed ? "توسيع القائمة الجانبية" : "طي القائمة الجانبية"}
            >
              {isCollapsed ? (
                <PanelRightOpen className="w-[18px] h-[18px]" />
              ) : (
                <PanelRightClose className="w-[18px] h-[18px]" />
              )}
            </button>

            {/* Mobile Close Button */}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                title="إغلاق القائمة"
                aria-label="إغلاق القائمة"
                className={`md:hidden w-9 h-9 flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  isDarkTheme
                    ? "text-slate-400 hover:text-white hover:bg-white/[0.08]"
                    : "text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 2. CATEGORIZED NAVIGATION ITEMS                                           */}
        {/* ========================================================================= */}
        <nav className="py-3 px-2.5 flex-1 overflow-y-auto overflow-x-hidden space-y-4 custom-scrollbar">

          {/* CATEGORY 1: التعلّم والمحتوى (CORE LEARNING) */}
          <div className="space-y-1">
            <div className={`px-3 pb-1 flex items-center justify-between ${isCollapsed ? "md:hidden" : ""}`}>
              <span className={`text-[11px] font-bold tracking-wide ${isDarkTheme ? "text-slate-500" : "text-slate-400"}`}>
                التعلّم والمحتوى
              </span>
            </div>

            {/* المكتبة */}
            <button
              type="button"
              onClick={() => {
                onSelectFolder("");
                onClose?.();
              }}
              title="المكتبة"
              className={getNavBtnClass(activeTab === "library", "bg-blue-600 text-white")}
            >
              <FolderOpen
                className={getIconClass(
                  activeTab === "library",
                  isDarkTheme ? "text-blue-400/85 group-hover:text-blue-400" : "text-blue-600/80 group-hover:text-blue-600"
                )}
              />
              <span className={labelClass}>المكتبة</span>
            </button>

            {/* الكتب الرقمية */}
            <button
              type="button"
              onClick={() => {
                onSelectBooks?.();
                onClose?.();
              }}
              title="الكتب الرقمية"
              className={getNavBtnClass(activeTab === "books", "bg-indigo-600 text-white")}
            >
              <BookMarked
                className={getIconClass(
                  activeTab === "books",
                  isDarkTheme ? "text-indigo-400/85 group-hover:text-indigo-400" : "text-indigo-600/80 group-hover:text-indigo-600"
                )}
              />
              <span className={labelClass}>الكتب الرقمية</span>
            </button>

            {/* تصريف الأفعال */}
            <button
              type="button"
              onClick={() => {
                onSelectVerbs?.();
                onClose?.();
              }}
              title="تصريف الأفعال"
              className={getNavBtnClass(activeTab === "verbs", "bg-amber-500 text-white")}
            >
              <Languages
                className={getIconClass(
                  activeTab === "verbs",
                  isDarkTheme ? "text-amber-400/85 group-hover:text-amber-400" : "text-amber-600/85 group-hover:text-amber-600"
                )}
              />
              <span className={labelClass}>تصريف الأفعال</span>
            </button>

            {/* تحدي الكتابة */}
            <button
              type="button"
              onClick={() => {
                onSelectWritingDuel?.();
                onClose?.();
              }}
              title="تحدي الكتابة"
              className={getNavBtnClass(activeTab === "writing-duel", "bg-orange-500 text-white")}
            >
              <Swords
                className={getIconClass(
                  activeTab === "writing-duel",
                  isDarkTheme ? "text-orange-400/85 group-hover:text-orange-400" : "text-orange-600/85 group-hover:text-orange-600"
                )}
              />
              <span className={labelClass}>تحدي الكتابة</span>
            </button>

            {/* لايف */}
            <button
              type="button"
              onClick={() => {
                onSelectLive?.();
                onClose?.();
              }}
              title="لايف"
              className={getNavBtnClass(activeTab === "live", "bg-violet-600 text-white")}
            >
              <Radio
                className={getIconClass(
                  activeTab === "live",
                  isDarkTheme ? "text-violet-400/85 group-hover:text-violet-400" : "text-violet-600/85 group-hover:text-violet-600"
                )}
              />
              <span className={labelClass}>لايف</span>
              {liveInvitationsCount > 0 && !isCollapsed && (
                <span className={`mr-auto text-[11px] font-bold tabular-nums ${
                  activeTab === "live"
                    ? "text-white/90"
                    : isDarkTheme
                    ? "text-violet-300"
                    : "text-violet-600"
                }`}>
                  {liveInvitationsCount > 99 ? "99+" : liveInvitationsCount}
                </span>
              )}
            </button>
          </div>

          <div className={`border-t mx-1.5 ${isDarkTheme ? "border-white/[0.07]" : "border-slate-100"}`} />

          {/* CATEGORY 2: الأدوات الذكية (SMART TOOLS) */}
          <div className="space-y-1">
            <div className={`px-3 pb-1 flex items-center justify-between ${isCollapsed ? "md:hidden" : ""}`}>
              <span className={`text-[11px] font-bold tracking-wide ${isDarkTheme ? "text-slate-500" : "text-slate-400"}`}>
                الأدوات الذكية
              </span>
            </div>

            {/* المساعد الذكي */}
            <button
              type="button"
              onClick={() => {
                onSelectAI?.();
                onClose?.();
              }}
              title="المساعد الذكي"
              className={getNavBtnClass(activeTab === "ai", "bg-violet-600 text-white")}
            >
              <Sparkles
                className={getIconClass(
                  activeTab === "ai",
                  isDarkTheme ? "text-violet-400/85 group-hover:text-violet-400" : "text-violet-600/80 group-hover:text-violet-600"
                )}
              />
              <span className={labelClass}>المساعد الذكي</span>
            </button>

            {/* المساعد اللغوي */}
            <button
              type="button"
              onClick={() => {
                onSelectAskAI?.();
                onClose?.();
              }}
              title="المساعد اللغوي"
              className={getNavBtnClass(activeTab === "ask-ai", "bg-sky-600 text-white")}
            >
              <MessageSquare
                className={getIconClass(
                  activeTab === "ask-ai",
                  isDarkTheme ? "text-sky-400/85 group-hover:text-sky-400" : "text-sky-600/80 group-hover:text-sky-600"
                )}
              />
              <span className={labelClass}>المساعد اللغوي</span>
            </button>

            {/* المصحح اللغوي (Secondary, visible only if enabled in Settings) */}
            {secondaryVisibility.corrector && (
              <button
                type="button"
                onClick={() => {
                  onSelectCorrector?.();
                  onClose?.();
                }}
                title="المصحح اللغوي"
                className={getNavBtnClass(activeTab === "corrector", "bg-emerald-600 text-white")}
              >
                <PenTool
                  className={getIconClass(
                    activeTab === "corrector",
                    isDarkTheme ? "text-emerald-400/85 group-hover:text-emerald-400" : "text-emerald-600/80 group-hover:text-emerald-600"
                  )}
                />
                <span className={labelClass}>المصحح اللغوي</span>
              </button>
            )}
          </div>

          {/* CATEGORY 3: الأقسام الثانوية (MEDIA & EXTRA PRACTICE) */}
          {hasAnySecondaryMediaSection && (
            <>
              <div className={`border-t mx-1.5 ${isDarkTheme ? "border-white/[0.07]" : "border-slate-100"}`} />
              <div className="space-y-1">
                <div className={`px-3 pb-1 flex items-center justify-between ${isCollapsed ? "md:hidden" : ""}`}>
                  <span className={`text-[11px] font-bold tracking-wide ${isDarkTheme ? "text-slate-500" : "text-slate-400"}`}>
                    الوسائط والممارسة
                  </span>
                </div>

                {/* مشغل الوسائط */}
                {secondaryVisibility.media && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectMedia?.();
                      onClose?.();
                    }}
                    title="مشغل الوسائط"
                    className={getNavBtnClass(activeTab === "media", "bg-cyan-600 text-white")}
                  >
                    <Film
                      className={getIconClass(
                        activeTab === "media",
                        isDarkTheme ? "text-cyan-400/85 group-hover:text-cyan-400" : "text-cyan-600/80 group-hover:text-cyan-600"
                      )}
                    />
                    <span className={labelClass}>مشغل الوسائط</span>
                  </button>
                )}

                {/* الكتابات */}
                {secondaryVisibility.notes && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectNotes?.();
                      onClose?.();
                    }}
                    title="الكتابات"
                    className={getNavBtnClass(activeTab === "notes", "bg-teal-600 text-white")}
                  >
                    <NotebookPen
                      className={getIconClass(
                        activeTab === "notes",
                        isDarkTheme ? "text-teal-400/85 group-hover:text-teal-400" : "text-teal-600/80 group-hover:text-teal-600"
                      )}
                    />
                    <span className={labelClass}>الكتابات</span>
                  </button>
                )}

                {/* استوديو الشادوينج */}
                {secondaryVisibility.shadowing && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectShadowing?.();
                      onClose?.();
                    }}
                    title="استوديو الشادوينج"
                    className={getNavBtnClass(activeTab === "shadowing", "bg-orange-600 text-white")}
                  >
                    <Headphones
                      className={getIconClass(
                        activeTab === "shadowing",
                        isDarkTheme ? "text-orange-400/85 group-hover:text-orange-400" : "text-orange-600/80 group-hover:text-orange-600"
                      )}
                    />
                    <span className={labelClass}>استوديو الشادوينج</span>
                  </button>
                )}
              </div>
            </>
          )}

          <div className={`border-t mx-1.5 ${isDarkTheme ? "border-white/[0.07]" : "border-slate-100"}`} />

          {/* CATEGORY 4: النظام (SYSTEM) */}
          <div className="space-y-1">
            <div className={`px-3 pb-1 flex items-center justify-between ${isCollapsed ? "md:hidden" : ""}`}>
              <span className={`text-[11px] font-bold tracking-wide ${isDarkTheme ? "text-slate-500" : "text-slate-400"}`}>
                النظام
              </span>
            </div>

            {/* سلة المهملات */}
            <button
              type="button"
              onClick={() => {
                onSelectTrash?.();
                onClose?.();
              }}
              title="سلة المهملات"
              className={getNavBtnClass(activeTab === "trash", "bg-rose-600 text-white")}
            >
              <Trash2
                className={getIconClass(
                  activeTab === "trash",
                  isDarkTheme ? "text-rose-400/85 group-hover:text-rose-400" : "text-rose-600/80 group-hover:text-rose-600"
                )}
              />
              <span className={labelClass}>سلة المهملات</span>
            </button>
          </div>
        </nav>

        {/* ========================================================================= */}
        {/* 4. SLEEK COMPACT FOOTER (UNIFIED ALIGNMENT & SPACING)                     */}
        {/* ========================================================================= */}
        <div
          className={`p-2.5 border-t space-y-1 shrink-0 ${
            isDarkTheme ? "border-white/[0.08] bg-[#08090C]/90" : "border-slate-200/80 bg-slate-50/60"
          }`}
        >
          {/* Supabase Status Pill */}
          {dbStatus && dbStatus.supabaseActive && (
            <div
              onClick={() => {
                if (!dbStatus.tablesExist) setIsSqlModalOpen(true);
              }}
              title={dbStatus.tablesExist ? "مزامنة سحابية نشطة" : "جداول Supabase مفقودة - اضغط للتهيئة"}
              className={`w-full h-9 px-3 rounded-xl border flex items-center justify-between text-xs ${
                !dbStatus.tablesExist ? "cursor-pointer" : ""
              } ${
                isCollapsed ? "md:justify-center md:px-0 md:w-10 md:mx-auto" : ""
              } ${
                isDarkTheme
                  ? "bg-[#14171D] border-white/[0.08] text-slate-300"
                  : "bg-white border-slate-200/90 text-slate-700"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`inline-flex rounded-full h-2 w-2 shrink-0 ${
                    dbStatus.tablesExist ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                <span className={`font-semibold text-[11.5px] truncate ${isCollapsed ? "md:hidden" : ""}`}>
                  {dbStatus.tablesExist ? "مزامنة سحابية نشطة" : "إعداد جداول Supabase"}
                </span>
              </div>

              {!dbStatus.tablesExist && (
                <span
                  className={`px-2 py-0.5 bg-amber-100 text-amber-900 font-bold text-[10px] rounded-lg shrink-0 ${
                    isCollapsed ? "md:hidden" : ""
                  }`}
                >
                  SQL
                </span>
              )}
            </div>
          )}

          {/* PWA Install Action */}
          <PWAInstallButton variant="sidebar" collapsed={isCollapsed} dark={isDarkTheme} />

          {/* Settings Button */}
          <button
            type="button"
            onClick={() => {
              onSettingsClick?.();
              onClose?.();
            }}
            title="إعدادات النظام"
            className={`w-full h-10 flex items-center gap-3 px-3 rounded-xl text-right transition-colors font-semibold text-[12.5px] cursor-pointer ${
              isDarkTheme
                ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
            } ${
              isCollapsed ? "md:justify-center md:px-0 md:w-10 md:mx-auto" : ""
            }`}
          >
            <Settings className={`w-[18px] h-[18px] shrink-0 ${isDarkTheme ? "text-slate-400" : "text-slate-500"}`} />
            <span className={labelClass}>إعدادات النظام</span>
          </button>

          {/* Logout Button */}
          {currentUser && (
            <button
              type="button"
              onClick={() => {
                logout();
                onClose?.();
              }}
              title="تسجيل الخروج"
              className={`w-full h-10 flex items-center gap-3 px-3 rounded-xl text-right transition-colors font-semibold text-[12.5px] cursor-pointer ${
                isDarkTheme
                  ? "text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                  : "text-rose-600 hover:text-rose-700 hover:bg-rose-50"
              } ${
                isCollapsed ? "md:justify-center md:px-0 md:w-10 md:mx-auto" : ""
              }`}
            >
              <LogOut className={`w-[18px] h-[18px] shrink-0 ${isDarkTheme ? "text-rose-400" : "text-rose-500"}`} />
              <span className={labelClass}>تسجيل الخروج</span>
            </button>
          )}
        </div>
      </aside>

      {/* SQL SCHEMA GENERATOR MODAL */}
      {isSqlModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-[9999]" dir="rtl">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[calc(var(--app-vh)*85)] overflow-hidden flex flex-col shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-sm text-slate-800">تهيئة قاعدة بيانات Supabase</h3>
              </div>
              <button 
                type="button"
                onClick={() => setIsSqlModalOpen(false)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-600">
              <p className="font-semibold text-slate-800">
                مرحباً! لحل مشكلة عدم وجود جداول (<span className="text-rose-600 font-mono text-[11px]">Could not find table public.decks</span>)، يرجى نسخ هذا الكود البرمجي ولصقه في لوحة تحكم Supabase الخاصة بك:
              </p>

              <div className="bg-blue-50/70 border border-blue-100 p-3 rounded-xl space-y-2">
                <span className="font-bold text-blue-900 block">خطوات الإعداد السريعة:</span>
                <ol className="list-decimal list-inside space-y-1 text-slate-700 leading-relaxed pr-2">
                  <li>افتح لوحة تحكم <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="text-blue-600 hover:underline font-bold">Supabase Dashboard</a> وانتقل إلى مشروعك.</li>
                  <li>من القائمة الجانبية اليسرى، انتقل إلى <strong>SQL Editor</strong>.</li>
                  <li>اضغط على <strong>New Query</strong> لفتح محرر جديد.</li>
                  <li>قم بلصق كود الـ SQL المنسوخ أدناه ثم اضغط على زر <strong>Run</strong> (أو اضغط CMD/Ctrl + Enter).</li>
                </ol>
              </div>

              {/* Code Container */}
              <div className="relative border border-slate-200 rounded-xl overflow-hidden bg-slate-900">
                <div className="flex items-center justify-between px-4 py-2 bg-slate-800 border-b border-slate-700 text-[10px] font-mono text-slate-400">
                  <span>supabase_schema.sql</span>
                  <button
                    type="button"
                    onClick={() => {
                      const sql = `
-- 1. Create decks table
CREATE TABLE IF NOT EXISTS public.decks (
  id TEXT PRIMARY KEY,
  "parentId" TEXT REFERENCES public.decks(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT NOT NULL,
  "coverImage" TEXT,
  "coverImagePosition" TEXT DEFAULT '50% 50%',
  "frontLang" TEXT NOT NULL,
  "backLang" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security (RLS)
ALTER TABLE public.decks ENABLE ROW LEVEL SECURITY;

-- Drop policies if they already exist to avoid errors
DROP POLICY IF EXISTS "Allow public read access" ON public.decks;
DROP POLICY IF EXISTS "Allow public write access" ON public.decks;

CREATE POLICY "Allow public read access" ON public.decks FOR SELECT USING (true);
CREATE POLICY "Allow public write access" ON public.decks FOR ALL USING (true);

-- 2. Create cards table
CREATE TABLE IF NOT EXISTS public.cards (
  id TEXT PRIMARY KEY,
  "folderId" TEXT REFERENCES public.decks(id) ON DELETE CASCADE NOT NULL,
  "frontText" TEXT NOT NULL,
  "frontLang" TEXT NOT NULL,
  "frontImage" TEXT,
  "frontImagePosition" TEXT DEFAULT '50% 50%',
  "frontAudioUrl" TEXT,
  "backText" TEXT NOT NULL,
  "backLang" TEXT NOT NULL,
  "backImage" TEXT,
  "backImagePosition" TEXT DEFAULT '50% 50%',
  "backAudioUrl" TEXT,
  "isArticleMode" BOOLEAN DEFAULT false,
  "correctArticle" TEXT DEFAULT '',
  "isPluralMode" BOOLEAN DEFAULT false,
  "pluralText" TEXT DEFAULT '',
  "pluralLang" TEXT DEFAULT 'de',
  "translationHint" TEXT,
  streak INTEGER DEFAULT 0 NOT NULL,
  difficulty TEXT DEFAULT 'medium',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security (RLS)
ALTER TABLE public.cards ENABLE ROW LEVEL SECURITY;

-- Drop policies if they already exist to avoid errors
DROP POLICY IF EXISTS "Allow public read access" ON public.cards;
DROP POLICY IF EXISTS "Allow public write access" ON public.cards;

CREATE POLICY "Allow public read access" ON public.cards FOR SELECT USING (true);
CREATE POLICY "Allow public write access" ON public.cards FOR ALL USING (true);

-- 3. MIGRATION FOR EXISTING TABLES
ALTER TABLE public.cards ADD COLUMN IF NOT EXISTS "isPluralMode" BOOLEAN DEFAULT false;
ALTER TABLE public.cards ADD COLUMN IF NOT EXISTS "pluralText" TEXT DEFAULT '';
ALTER TABLE public.cards ADD COLUMN IF NOT EXISTS "pluralLang" TEXT DEFAULT 'de';
`.trim();
                      navigator.clipboard.writeText(sql);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="flex items-center gap-1.5 px-2 py-1 hover:bg-slate-700 text-slate-200 rounded transition-colors cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">تم النسخ!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-slate-300" />
                        <span>نسخ الكود</span>
                      </>
                    )}
                  </button>
                </div>

                <pre className="p-4 text-[10px] font-mono text-slate-300 overflow-x-auto overflow-y-auto max-h-[160px] leading-relaxed text-left ltr select-all">
{`-- 1. Create decks table (folders)
CREATE TABLE IF NOT EXISTS public.decks (
  id TEXT PRIMARY KEY,
  "parentId" TEXT REFERENCES public.decks(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT NOT NULL,
  "coverImage" TEXT,
  "coverImagePosition" TEXT DEFAULT '50% 50%',
  "frontLang" TEXT NOT NULL,
  "backLang" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security (RLS)
ALTER TABLE public.decks ENABLE ROW LEVEL SECURITY;

-- Drop policies if they already exist to avoid errors
DROP POLICY IF EXISTS "Allow public read access" ON public.decks;
DROP POLICY IF EXISTS "Allow public write access" ON public.decks;

CREATE POLICY "Allow public read access" ON public.decks FOR SELECT USING (true);
CREATE POLICY "Allow public write access" ON public.decks FOR ALL USING (true);

-- 2. Create cards table (flashcards)
CREATE TABLE IF NOT EXISTS public.cards (
  id TEXT PRIMARY KEY,
  "folderId" TEXT REFERENCES public.decks(id) ON DELETE CASCADE NOT NULL,
  "frontText" TEXT NOT NULL,
  "frontLang" TEXT NOT NULL,
  "frontImage" TEXT,
  "frontImagePosition" TEXT DEFAULT '50% 50%',
  "frontAudioUrl" TEXT,
  "backText" TEXT NOT NULL,
  "backLang" TEXT NOT NULL,
  "backImage" TEXT,
  "backImagePosition" TEXT DEFAULT '50% 50%',
  "backAudioUrl" TEXT,
  "isArticleMode" BOOLEAN DEFAULT false,
  "correctArticle" TEXT DEFAULT '',
  "isPluralMode" BOOLEAN DEFAULT false,
  "pluralText" TEXT DEFAULT '',
  "pluralLang" TEXT DEFAULT 'de',
  "translationHint" TEXT,
  streak INTEGER DEFAULT 0 NOT NULL,
  difficulty TEXT DEFAULT 'medium',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security (RLS)
ALTER TABLE public.cards ENABLE ROW LEVEL SECURITY;

-- Drop policies if they already exist to avoid errors
DROP POLICY IF EXISTS "Allow public read access" ON public.cards;
DROP POLICY IF EXISTS "Allow public write access" ON public.cards;

CREATE POLICY "Allow public read access" ON public.cards FOR SELECT USING (true);
CREATE POLICY "Allow public write access" ON public.cards FOR ALL USING (true);

-- 3. MIGRATION FOR EXISTING TABLES
ALTER TABLE public.cards ADD COLUMN IF NOT EXISTS "isPluralMode" BOOLEAN DEFAULT false;
ALTER TABLE public.cards ADD COLUMN IF NOT EXISTS "pluralText" TEXT DEFAULT '';
ALTER TABLE public.cards ADD COLUMN IF NOT EXISTS "pluralLang" TEXT DEFAULT 'de';`}
                </pre>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setIsSqlModalOpen(false)}
                className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer transition-all"
              >
                إغلاق النافذة
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
});
