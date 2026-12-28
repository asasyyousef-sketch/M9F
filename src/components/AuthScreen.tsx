import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { User, KeyRound, AlertCircle, Loader2, Eye, EyeOff, X, ChevronLeft } from "lucide-react";

const getInitial = (name?: string, username?: string) => {
  const source = (name || username || "?").trim();
  return source.charAt(0).toUpperCase();
};

export const AuthScreen: React.FC = () => {
  const {
    currentUser,
    hasAdmin,
    savedProfiles,
    pendingProfilePrompt,
    login,
    register,
    setupAdmin,
    loginWithProfile,
    saveCurrentAsProfile,
    dismissProfilePrompt,
    removeSavedProfile,
    isLoading,
  } = useAuth();

  const [isSignUp, setIsSignUp] = useState(hasAdmin === false);
  const [showForm, setShowForm] = useState(savedProfiles.length === 0);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingProfileId, setLoadingProfileId] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (savedProfiles.length === 0) {
      setShowForm(true);
    } else if (!username && !formError) {
      setShowForm(false);
    }
  }, [savedProfiles.length]);

  useEffect(() => {
    if (hasAdmin === false) {
      setIsSignUp(true);
      setShowForm(true);
    }
  }, [hasAdmin]);

  if (isLoading) {
    return (
      <div
        className="fixed top-[var(--app-offset-top,0px)] inset-x-0 h-[var(--app-height)] bg-[#121316] text-white flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] z-50 font-['IBM_Plex_Sans_Arabic','Tajawal',system-ui,sans-serif] select-none"
        dir="rtl"
      >
        <div className="flex flex-col items-center gap-4 animate-fadeIn">
          <div className="w-12 h-12 rounded-xl bg-[#181B20] border border-white/[0.08] overflow-hidden flex items-center justify-center">
            <img src="/ico.png" alt="مدرب اللغات" className="w-full h-full object-contain" />
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-[#5EC6F2] shrink-0" />
            <span>جاري التحقق...</span>
          </div>
        </div>
      </div>
    );
  }

  // Minimal post-login prompt: "حفظ الحساب كبروفايل؟"
  if (pendingProfilePrompt && currentUser) {
    const handleSaveProfile = async () => {
      setSavingProfile(true);
      await saveCurrentAsProfile();
      setSavingProfile(false);
    };

    return (
      <div
        className="fixed top-[var(--app-offset-top,0px)] inset-x-0 h-[var(--app-height)] bg-[#121316] text-white flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] z-50 font-['IBM_Plex_Sans_Arabic','Tajawal',system-ui,sans-serif] select-none overflow-y-auto"
        dir="rtl"
      >
        <div className="w-full max-w-[340px] bg-[#16181D] border border-white/[0.08] rounded-2xl p-6 shadow-2xl text-center space-y-5 my-auto animate-fadeIn">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#5EC6F2]/15 border border-[#5EC6F2]/30 text-[#5EC6F2] flex items-center justify-center text-xl font-bold">
            {getInitial(currentUser.name, currentUser.username)}
          </div>

          <div className="space-y-1">
            <p className="text-base font-bold text-white truncate">
              {currentUser.name || currentUser.username}
            </p>
            <p className="text-xs font-mono text-slate-400 truncate" dir="ltr">
              @{currentUser.username}
            </p>
          </div>

          <p className="text-sm font-medium text-slate-200">
            حفظ الحساب كبروفايل؟
          </p>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={savingProfile}
              onClick={handleSaveProfile}
              className="flex-1 h-10 rounded-xl bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D] font-bold text-xs transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center"
            >
              {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : "حفظ"}
            </button>
            <button
              type="button"
              disabled={savingProfile}
              onClick={dismissProfilePrompt}
              className="flex-1 h-10 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#D1D5DB] font-semibold text-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              لا
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setFormError("أدخل اسم المستخدم وكلمة المرور");
      return;
    }

    if (isSignUp) {
      if (password.length < 4) {
        setFormError("كلمة المرور 4 أحرف على الأقل");
        return;
      }
      if (password !== confirmPassword) {
        setFormError("كلمة المرور غير متطابقة");
        return;
      }

      setSubmitting(true);
      const res =
        hasAdmin === false
          ? await setupAdmin(cleanUsername, password)
          : await register(cleanUsername, password);
      setSubmitting(false);

      if (!res.success && res.error) {
        setFormError(res.error);
      }
    } else {
      setSubmitting(true);
      const res = await login(cleanUsername, password);
      setSubmitting(false);

      if (!res.success && res.error) {
        setFormError(res.error);
      }
    }
  };

  const handleProfileClick = async (profile: { id: string; username: string }) => {
    setFormError(null);
    setLoadingProfileId(profile.id);
    const res = await loginWithProfile(profile.id);
    setLoadingProfileId(null);

    if (!res.success) {
      setUsername(profile.username);
      setPassword("");
      setIsSignUp(false);
      setShowForm(true);
      if (res.error) setFormError(res.error);
    }
  };

  const showingProfiles = savedProfiles.length > 0 && !showForm && hasAdmin !== false;

  return (
    <div
      className="fixed top-[var(--app-offset-top,0px)] inset-x-0 h-[var(--app-height)] bg-[#121316] text-white flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] z-50 font-['IBM_Plex_Sans_Arabic','Tajawal',system-ui,sans-serif] select-none overflow-y-auto"
      dir="rtl"
    >
      <div className="w-full max-w-[356px] bg-[#16181D] border border-white/[0.08] rounded-2xl shadow-2xl p-6 sm:p-7 relative my-auto animate-fadeIn">
        {/* Compact Brand Mark & Single Heading */}
        <div className="flex flex-col items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-[#181B20] border border-white/[0.08] overflow-hidden flex items-center justify-center">
            <img src="/ico.png" alt="" className="w-full h-full object-contain" />
          </div>
          <h1 className="text-lg font-bold text-white">
            {showingProfiles
              ? "دخول"
              : isSignUp
              ? "حساب جديد"
              : "تسجيل الدخول"}
          </h1>
        </div>

        {/* Inline Error */}
        {formError && (
          <div className="mb-4 px-3 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-200 text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span className="truncate">{formError}</span>
          </div>
        )}

        {showingProfiles ? (
          <div className="space-y-3">
            <div className="space-y-2">
              {savedProfiles.map((profile) => {
                const isBusy = loadingProfileId === profile.id;
                return (
                  <div
                    key={profile.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (!loadingProfileId) handleProfileClick(profile);
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === "Enter" || e.key === " ") && !loadingProfileId) {
                        e.preventDefault();
                        handleProfileClick(profile);
                      }
                    }}
                    className={`group w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#181B20] hover:bg-[#1E2229] border border-white/[0.08] hover:border-[#5EC6F2]/40 transition-all cursor-pointer ${
                      isBusy ? "opacity-75 pointer-events-none" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-[#5EC6F2]/15 text-[#5EC6F2] flex items-center justify-center font-bold text-sm shrink-0">
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          getInitial(profile.name, profile.username)
                        )}
                      </div>
                      <div className="min-w-0 text-right">
                        <p className="text-sm font-semibold text-white truncate leading-tight">
                          {profile.name || profile.username}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5" dir="ltr">
                          @{profile.username}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeSavedProfile(profile.id);
                        }}
                        title="إزالة"
                        aria-label="إزالة البروفايل"
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <ChevronLeft className="w-4 h-4 text-slate-500 group-hover:text-[#5EC6F2] transition-colors" />
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setUsername("");
                setPassword("");
                setIsSignUp(false);
                setShowForm(true);
              }}
              className="w-full h-10 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#D1D5DB] text-xs font-semibold transition-colors cursor-pointer mt-2"
            >
              حساب آخر
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {/* Username Input */}
            <div className="relative flex items-center">
              <User className="w-4 h-4 text-slate-400 absolute right-3.5 pointer-events-none" />
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="اسم المستخدم"
                className="w-full h-11 bg-[#181B20] focus:bg-[#1B1E24] border border-white/[0.08] focus:border-[#5EC6F2]/70 rounded-xl pr-10 pl-3 text-sm text-white placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-[#5EC6F2]/15 transition-all"
              />
            </div>

            {/* Password Input */}
            <div className="relative flex items-center">
              <KeyRound className="w-4 h-4 text-slate-400 absolute right-3.5 pointer-events-none" />
              <input
                type={showPassword ? "text" : "password"}
                required
                autoComplete={isSignUp ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="كلمة المرور"
                className="w-full h-11 bg-[#181B20] focus:bg-[#1B1E24] border border-white/[0.08] focus:border-[#5EC6F2]/70 rounded-xl pr-10 pl-10 text-sm text-white placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-[#5EC6F2]/15 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "إخفاء" : "إظهار"}
                className="absolute left-3 text-slate-500 hover:text-slate-200 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {/* Confirm Password (only in sign up mode) */}
            {isSignUp && (
              <div className="relative flex items-center">
                <KeyRound className="w-4 h-4 text-slate-400 absolute right-3.5 pointer-events-none" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="تأكيد كلمة المرور"
                  className="w-full h-11 bg-[#181B20] focus:bg-[#1B1E24] border border-white/[0.08] focus:border-[#5EC6F2]/70 rounded-xl pr-10 pl-3 text-sm text-white placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-[#5EC6F2]/15 transition-all"
                />
              </div>
            )}

            {/* Submit Button */}
            <div className="pt-1.5">
              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 bg-[#5EC6F2] hover:bg-[#77D2F7] active:scale-[0.99] text-[#0E171D] font-bold text-sm rounded-xl transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#0E171D]" />
                ) : (
                  <span>{isSignUp ? "إنشاء" : "دخول"}</span>
                )}
              </button>
            </div>

            {savedProfiles.length > 0 && hasAdmin !== false && (
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setShowForm(false);
                }}
                className="w-full pt-1 text-center text-xs font-medium text-slate-400 hover:text-[#5EC6F2] transition-colors cursor-pointer"
              >
                البروفايلات المحفوظة
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
