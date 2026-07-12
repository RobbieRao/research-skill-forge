import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

type Language = "zh" | "en";
type Dictionary = Record<string, string>;

const zh: Dictionary = {
  dashboard: "总览",
  upstreams: "上游库",
  fusion: "融合实验室",
  personal: "我的 Skills",
  updates: "更新中心",
  settings: "设置",
  syncAll: "检查全部更新",
  importSkill: "导入 Skill",
  resolve: "处理争议",
  current: "已是最新",
  changed: "有更新",
  scanning: "扫描中",
  error: "需要处理",
};

const en: Dictionary = {
  dashboard: "Dashboard",
  upstreams: "Upstream Library",
  fusion: "Fusion Lab",
  personal: "My Skills",
  updates: "Update Center",
  settings: "Settings",
  syncAll: "Check all updates",
  importSkill: "Import Skill",
  resolve: "Resolve decisions",
  current: "Current",
  changed: "Update available",
  scanning: "Scanning",
  error: "Needs attention",
};

const LanguageContext = createContext<{
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: string) => string;
}>({ language: "zh", setLanguage: () => undefined, t: (key) => key });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const detected: Language = navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
  const [language, setLanguageState] = useState<Language>(
    (localStorage.getItem("rsf-language") as Language | null) || detected,
  );
  const setLanguage = (next: Language) => {
    localStorage.setItem("rsf-language", next);
    setLanguageState(next);
  };
  const value = useMemo(() => ({
    language,
    setLanguage,
    t: (key: string) => (language === "zh" ? zh : en)[key] || key,
  }), [language]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
