import React from "react";
import { ReviewChatModal } from "./ReviewChatModal";

interface AskAIWorkspaceProps {
  onBackToLibrary: () => void;
}

export const AskAIWorkspace: React.FC<AskAIWorkspaceProps> = ({
  onBackToLibrary
}) => {
  return (
    <div className="flex-1 h-full w-full flex flex-col overflow-hidden min-h-0">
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
  );
};
