import React, { useEffect, useState } from "react";
import { ReviewChatModal } from "./ReviewChatModal";

interface AskAIWorkspaceProps {
  onBackToLibrary: () => void;
  isDarkTheme?: boolean;
}

export const AskAIWorkspace: React.FC<AskAIWorkspaceProps> = ({
  onBackToLibrary,
  isDarkTheme
}) => {
  const [localDark, setLocalDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("settings_review_chat_theme_v2") !== "light";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const syncTheme = () => {
      try {
        setLocalDark(localStorage.getItem("settings_review_chat_theme_v2") !== "light");
      } catch {}
    };
    window.addEventListener("app_settings_changed", syncTheme);
    window.addEventListener("storage", syncTheme);
    return () => {
      window.removeEventListener("app_settings_changed", syncTheme);
      window.removeEventListener("storage", syncTheme);
    };
  }, []);

  const useDark = typeof isDarkTheme === "boolean" ? isDarkTheme : localDark;

  return (
    <div
      className={`flex-1 h-full w-full flex flex-col items-center justify-center overflow-hidden min-h-0 p-0 sm:p-4 md:p-6 transition-colors ${
        useDark ? "bg-[#0e1013]" : "bg-[#f2f6fc]"
      }`}
    >
      <div className="w-full max-w-2xl h-full sm:max-h-[860px] flex flex-col overflow-hidden min-h-0">
        <ReviewChatModal
          isOpen={true}
          embedded={true}
          isFreeMode={true}
          onClose={onBackToLibrary}
          card={{
            id: "free_ask_ai_session",
            frontText: "",
            backText: "",
            frontLang: "de",
            backLang: "ar"
          }}
          folderInfo={{
            name: "المساعد اللغوي",
            description: "محادثة لغوية حرة ومباشرة",
            targetLanguage: "de",
            sourceLanguage: "ar"
          }}
        />
      </div>
    </div>
  );
};
