"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createClient } from "@/lib/supabase/client";
import {
  LANGUAGE_OPTIONS,
  normalizePreferredLanguage,
  type LanguageOption,
  type PreferredLanguage,
} from "@/lib/languages";
import { isTranslationText, TRANSLATION_TEXT } from "@/lib/translation-strings";

const LANGUAGE_STORAGE_KEY = "rtr_preferred_language";
const LEGACY_TRANSLATION_CACHE_KEY = "rtr_translation_cache_v1";
const CORE_TEXT = [
  "Dashboard",
  "Upgrades",
  "Market",
  "Trading",
  "Game",
  "Portfolio",
  "TOTAL ACCRUED",
  "Send",
  "Active Nodes",
  "Preferred Language",
  "Account Settings",
  "Payment Settings",
  "Active",
  "Not Set",
  "Log in",
  "Create account",
] as const;

type CoreText = (typeof CORE_TEXT)[number];
type LanguageContextValue = {
  language: PreferredLanguage;
  setLanguage: (language: PreferredLanguage, persistProfile?: boolean) => Promise<void>;
  t: (text: string) => string;
  translationRevision: number;
};

const CORE_TRANSLATIONS: Partial<Record<PreferredLanguage, readonly string[]>> = {
  French: ["Tableau de bord", "Améliorations", "Marché", "Trading", "Jeu", "Portefeuille", "TOTAL CUMULÉ", "Envoyer", "Nœuds actifs", "Langue préférée", "Paramètres du compte", "Paramètres de paiement", "Actif", "Non défini", "Se connecter", "Créer un compte"],
  Spanish: ["Panel", "Mejoras", "Mercado", "Trading", "Juego", "Portafolio", "TOTAL ACUMULADO", "Enviar", "Nodos activos", "Idioma preferido", "Configuración de la cuenta", "Configuración de pagos", "Activo", "Sin configurar", "Iniciar sesión", "Crear cuenta"],
  Arabic: ["لوحة التحكم", "الترقيات", "السوق", "التداول", "اللعبة", "المحفظة", "الإجمالي المتراكم", "إرسال", "العُقد النشطة", "اللغة المفضلة", "إعدادات الحساب", "إعدادات الدفع", "نشط", "غير مضبوط", "تسجيل الدخول", "إنشاء حساب"],
  Portuguese: ["Painel", "Melhorias", "Mercado", "Negociação", "Jogo", "Portfólio", "TOTAL ACUMULADO", "Enviar", "Nós ativos", "Idioma preferido", "Configurações da conta", "Configurações de pagamento", "Ativo", "Não definido", "Entrar", "Criar conta"],
  German: ["Dashboard", "Upgrades", "Markt", "Handel", "Spiel", "Portfolio", "GESAMT ANGEHÄUFT", "Senden", "Aktive Nodes", "Bevorzugte Sprache", "Kontoeinstellungen", "Zahlungseinstellungen", "Aktiv", "Nicht festgelegt", "Anmelden", "Konto erstellen"],
  Russian: ["Панель", "Улучшения", "Рынок", "Торговля", "Игра", "Портфель", "ВСЕГО НАКОПЛЕНО", "Отправить", "Активные узлы", "Предпочитаемый язык", "Настройки аккаунта", "Настройки платежей", "Активен", "Не задан", "Войти", "Создать аккаунт"],
  "Chinese (Simplified)": ["仪表盘", "升级", "市场", "交易", "游戏", "投资组合", "累计总额", "发送", "活跃节点", "首选语言", "账户设置", "支付设置", "已启用", "未设置", "登录", "创建账户"],
  "Chinese (Traditional)": ["儀表板", "升級", "市場", "交易", "遊戲", "投資組合", "累計總額", "發送", "使用中節點", "偏好語言", "帳戶設定", "付款設定", "已啟用", "未設定", "登入", "建立帳戶"],
  Hindi: ["डैशबोर्ड", "अपग्रेड", "बाज़ार", "ट्रेडिंग", "खेल", "पोर्टफोलियो", "कुल अर्जित", "भेजें", "सक्रिय नोड", "पसंदीदा भाषा", "खाता सेटिंग", "भुगतान सेटिंग", "सक्रिय", "सेट नहीं", "लॉग इन", "खाता बनाएँ"],
  Hausa: ["Dashboard", "Haɓakawa", "Kasuwa", "Ciniki", "Wasa", "Jakar kadarori", "JIMILLAR DA AKA TARA", "Aika", "Nodes masu aiki", "Harshen da aka fi so", "Saitunan asusu", "Saitunan biyan kuɗi", "Aiki", "Ba a saita ba", "Shiga", "Ƙirƙiri asusu"],
  Yoruba: ["Dashboard", "Àtúnṣe", "Ọjà", "Ìṣòwò", "Eré", "Àpamọ́", "ÀKÓJỌPỌ̀", "Fi ránṣẹ́", "Àwọn Node tó ń ṣiṣẹ́", "Èdè ààyò", "Ètò àkọọ́lẹ̀", "Ètò ìsanwó", "Ń ṣiṣẹ́", "Kò tíì ṣètò", "Wọlé", "Ṣẹ̀dá àkọọ́lẹ̀"],
  Igbo: ["Dashboard", "Nkwalite", "Ahịa", "Azụmahịa", "Egwuregwu", "Pọtụfoliyo", "NGỌTA A KỌKỌTARA", "Zipu", "Nodes na-arụ ọrụ", "Asụsụ masịrị gị", "Ntọala akaụntụ", "Ntọala ịkwụ ụgwọ", "Na-arụ ọrụ", "Edebeghị", "Banye", "Mepụta akaụntụ"],
  Swahili: ["Dashibodi", "Maboresho", "Soko", "Biashara", "Mchezo", "Jalada la mali", "JUMLA ILIYOKUSANYWA", "Tuma", "Nodi zinazotumika", "Lugha unayopendelea", "Mipangilio ya akaunti", "Mipangilio ya malipo", "Inatumika", "Haijawekwa", "Ingia", "Fungua akaunti"],
  "Nigerian Pidgin": ["Dashboard", "Upgrade", "Market", "Trading", "Game", "Portfolio", "TOTAL WEY DON GATHER", "Send", "Nodes Wey Dey Active", "Language Wey You Prefer", "Account Settings", "Payment Settings", "Active", "Never Set Am", "Log in", "Create account"],
};

const rtlLanguageCodes = new Set(["ar", "ckb", "dv", "fa", "he", "iw", "ps", "ur", "yi"]);
const translationCache = new Map<string, string>();
const supabase = createClient();
const protectedTextPattern = /^(?:[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|0x[a-f0-9]{40}|[+-]?\d[\d:.,\s%/()-]*)$/i;
const protectedBrandTerms = new Set(["RTR", "RTR NETWORK", "USDC", "USD", "EVM", "SOLANA", "2FA", "PIN"]);

const LanguageContext = createContext<LanguageContextValue | null>(null);

function optionFor(language: PreferredLanguage): LanguageOption {
  return LANGUAGE_OPTIONS.find((option) => option.value === language) ?? LANGUAGE_OPTIONS[0];
}

function isEnglishLanguage(language: PreferredLanguage) {
  return (optionFor(language).locale ?? optionFor(language).code).split("-")[0].toLowerCase() === "en";
}

function applyLanguageToDocument(language: PreferredLanguage) {
  const option = optionFor(language);
  const languageCode = option.locale ?? option.code;
  document.documentElement.lang = languageCode;
  document.documentElement.dir = rtlLanguageCodes.has(languageCode.split("-")[0].toLowerCase()) ? "rtl" : "ltr";
}

function applyCachedLanguage(language: PreferredLanguage) {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch (error) {
    console.error("Unable to save preferred language locally:", error);
  }
  applyLanguageToDocument(language);
}

function translationStorageKey(language: PreferredLanguage) {
  return `rtr_i18n_cache_${optionFor(language).code.toLowerCase()}`;
}

function loadTranslationCache(language: PreferredLanguage) {
  try {
    const languageCache = localStorage.getItem(translationStorageKey(language));
    if (languageCache) {
      const parsed: unknown = JSON.parse(languageCache);
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        for (const [source, translated] of Object.entries(parsed)) {
          if (isTranslationText(source) && typeof translated === "string") {
            translationCache.set(`${language}:${source}`, translated);
          }
        }
      }
    }

    const legacyCache = localStorage.getItem(LEGACY_TRANSLATION_CACHE_KEY);
    if (legacyCache) {
      const parsed: unknown = JSON.parse(legacyCache);
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        const prefix = `${language}:`;
        for (const [key, translated] of Object.entries(parsed)) {
          const source = key.startsWith(prefix) ? key.slice(prefix.length) : "";
          if (source && isTranslationText(source) && typeof translated === "string") {
            translationCache.set(key, translated);
          }
        }
      }
    }
  } catch (error) {
    console.error("Unable to load cached translations:", error);
  }
}

function persistTranslationCache(language: PreferredLanguage) {
  const prefix = `${language}:`;
  const entries = Object.fromEntries(
    Array.from(translationCache.entries())
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => [key.slice(prefix.length), value]),
  );
  localStorage.setItem(translationStorageKey(language), JSON.stringify(entries));
}

function isProtectedTextNode(node: Text) {
  const parent = node.parentElement;
  if (!parent || parent.isContentEditable) return true;
  if (parent.closest('[data-no-translate], [translate="no"]')) return true;
  if (parent.closest("script, style, noscript, code, pre, textarea, input, select, option, svg")) return true;

  const text = node.nodeValue?.trim() ?? "";
  return !text ||
    protectedTextPattern.test(text) ||
    protectedBrandTerms.has(text.toUpperCase());
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<PreferredLanguage>("English");
  const [translationRevision, setTranslationRevision] = useState(0);
  const profileSyncRequestRef = useRef(0);
  const originalTextByNode = useRef(new WeakMap<Text, string>());
  const translatedTextByNode = useRef(new WeakMap<Text, string>());
  const scanDomRef = useRef<() => void>(() => {});

  const applyLanguage = useCallback((nextLanguage: PreferredLanguage) => {
    loadTranslationCache(nextLanguage);
    setLanguageState(nextLanguage);
    applyCachedLanguage(nextLanguage);
  }, []);

  const syncLanguageFromProfile = useCallback(async (accessToken: string, userId: string) => {
    const requestId = ++profileSyncRequestRef.current;
    const response = await fetch("/api/profile/settings", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) {
      console.error(`Unable to load the account language preference (HTTP ${response.status}).`);
      return;
    }
    const body = await response.json() as { profile?: { preferred_language?: string | null } | null };
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (
      requestId !== profileSyncRequestRef.current ||
      sessionData.session?.user.id !== userId
    ) return;
    const preferredLanguage = normalizePreferredLanguage(body.profile?.preferred_language);
    applyLanguage(preferredLanguage);
  }, [applyLanguage]);

  useEffect(() => {
    let active = true;
    const resetLanguage = () => {
      profileSyncRequestRef.current += 1;
      setLanguageState("English");
      applyLanguageToDocument("English");
      try {
        localStorage.removeItem(LANGUAGE_STORAGE_KEY);
      } catch (error) {
        console.error("Unable to clear the previous account's language preference:", error);
      }
    };
    try {
      const savedLanguage = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (savedLanguage !== null) {
        const preferredLanguage = normalizePreferredLanguage(savedLanguage);
        if (!savedLanguage || (preferredLanguage === "English" && savedLanguage !== "English")) {
          localStorage.removeItem(LANGUAGE_STORAGE_KEY);
        } else {
          loadTranslationCache(preferredLanguage);
          applyLanguageToDocument(preferredLanguage);
          window.setTimeout(() => {
            if (active) setLanguageState(preferredLanguage);
          }, 0);
        }
      }
    } catch (error) {
      console.error("Unable to load saved language preferences:", error);
    }

    const syncFromSession = async (accessToken: string | undefined, userId: string | undefined) => {
      if (!accessToken || !userId) return;
      try {
        await syncLanguageFromProfile(accessToken, userId);
      } catch (error) {
        console.error("Unable to load the account language preference:", error);
      }
    };
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        console.error("Unable to read the active Supabase session for language sync:", error);
        return;
      }
      if (active && data.session) {
        resetLanguage();
        void syncFromSession(data.session.access_token, data.session.user.id);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "SIGNED_OUT") {
        resetLanguage();
        return;
      }
      if (!session || event === "TOKEN_REFRESHED") return;
      if (event === "SIGNED_IN" || event === "USER_UPDATED") resetLanguage();
      window.setTimeout(() => {
        if (active) void syncFromSession(session.access_token, session.user.id);
      }, 0);
    });
    window.addEventListener("rtr-auth-reset", resetLanguage);
    return () => {
      active = false;
      window.removeEventListener("rtr-auth-reset", resetLanguage);
      subscription.unsubscribe();
    };
  }, [applyLanguage, syncLanguageFromProfile]);

  useEffect(() => {
    const cacheDictionary = () => {
      const dictionary = CORE_TRANSLATIONS[language];
      if (!dictionary) return;
      CORE_TEXT.forEach((english, index) => {
        const translated = dictionary[index];
        if (translated) translationCache.set(`${language}:${english}`, translated);
      });
      try {
        persistTranslationCache(language);
      } catch (error) {
        console.error("Unable to cache built-in translations:", error);
      }
    };
    cacheDictionary();
  }, [language]);

  useEffect(() => {
    if (isEnglishLanguage(language)) return;

    const builtInTexts = new Set<string>(
      CORE_TEXT.filter((text, index) => CORE_TRANSLATIONS[language]?.[index]),
    );
    const seenTexts = new Set<string>();
    const missingTexts = TRANSLATION_TEXT.filter((text) => {
      if (seenTexts.has(text)) return false;
      seenTexts.add(text);
      return !builtInTexts.has(text) && !translationCache.has(`${language}:${text}`);
    });
    if (missingTexts.length === 0) return;

    const controller = new AbortController();
    const translateMissingTexts = async () => {
      for (let index = 0; index < missingTexts.length; index += 20) {
        const texts = missingTexts.slice(index, index + 20);
        const response = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language, texts }),
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json() as {
          translations?: Record<string, string>;
          failedCount?: number;
          error?: string;
        };
        if (!response.ok || !result.translations) {
          throw new Error(result.error || "Unable to translate interface labels.");
        }
        if (result.failedCount) {
          console.warn(`${result.failedCount} interface labels could not be translated.`);
        }
        for (const [source, translated] of Object.entries(result.translations)) {
          if (isTranslationText(source) && typeof translated === "string") {
            translationCache.set(`${language}:${source}`, translated);
          }
        }
        try {
          persistTranslationCache(language);
        } catch (error) {
          console.error("Unable to cache translated interface labels:", error);
        }
        setTranslationRevision((revision) => revision + 1);
      }
    };

    void translateMissingTexts().catch((error: unknown) => {
      if (!controller.signal.aborted) {
        console.error("Unable to translate interface labels:", error);
      }
    });
    return () => controller.abort();
  }, [language]);

  const setLanguage = useCallback(async (nextLanguage: PreferredLanguage, persistProfile = true) => {
    profileSyncRequestRef.current += 1;
    applyLanguage(nextLanguage);
    if (!persistProfile) return;

    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error("Unable to read the active account session.");
    if (!data.session) return;

    const response = await fetch("/api/profile/settings", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${data.session.access_token}`,
      },
      body: JSON.stringify({ preferred_language: nextLanguage }),
      cache: "no-store",
    });
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      const errorMessage =
        typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
          ? body.error
          : "Unable to save your language preference.";
      throw new Error(errorMessage);
    }
  }, [applyLanguage]);

  const t = useCallback((text: string) => {
    if (isEnglishLanguage(language) || !isTranslationText(text)) return text;
    const key = `${language}:${text}`;
    const cached = translationCache.get(key);
    if (cached) return cached;
    const index = CORE_TEXT.indexOf(text as CoreText);
    return index >= 0 ? CORE_TRANSLATIONS[language]?.[index] ?? text : text;
  }, [language]);

  const scanDom = useCallback(() => {
    if (typeof document === "undefined") return;
    const root = document.querySelector("#app-root") ?? document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let currentNode = walker.nextNode();

    while (currentNode) {
      const textNode = currentNode as Text;
      const currentText = textNode.nodeValue ?? "";
      const previousSource = originalTextByNode.current.get(textNode);
      const previousTranslation = translatedTextByNode.current.get(textNode);
      const source = previousSource !== undefined &&
        (currentText === previousTranslation || currentText === previousSource)
        ? previousSource
        : currentText;

      if (isProtectedTextNode(textNode)) {
        if (previousSource !== undefined && currentText === previousTranslation) {
          textNode.nodeValue = previousSource;
        }
        originalTextByNode.current.delete(textNode);
        translatedTextByNode.current.delete(textNode);
        currentNode = walker.nextNode();
        continue;
      }

      const leadingWhitespace = source.match(/^\s*/)?.[0] ?? "";
      const trailingWhitespace = source.match(/\s*$/)?.[0] ?? "";
      const label = source.trim();
      if (!isTranslationText(label)) {
        originalTextByNode.current.delete(textNode);
        translatedTextByNode.current.delete(textNode);
        currentNode = walker.nextNode();
        continue;
      }

      originalTextByNode.current.set(textNode, source);
      if (isEnglishLanguage(language)) {
        if (currentText === previousTranslation) textNode.nodeValue = source;
        translatedTextByNode.current.delete(textNode);
      } else {
        const translated = translationCache.get(`${language}:${label}`);
        if (translated) {
          const translatedNodeText = `${leadingWhitespace}${translated}${trailingWhitespace}`;
          translatedTextByNode.current.set(textNode, translatedNodeText);
          if (currentText !== translatedNodeText) textNode.nodeValue = translatedNodeText;
        }
      }
      currentNode = walker.nextNode();
    }
  }, [language]);

  useEffect(() => {
    scanDomRef.current = scanDom;
    scanDom();
  }, [scanDom]);

  useEffect(() => {
    if (translationRevision > 0) scanDomRef.current();
  }, [translationRevision]);

  useEffect(() => {
    const root = document.querySelector("#app-root") ?? document.body;
    let scheduledFrame: number | null = null;
    const observer = new MutationObserver(() => {
      if (scheduledFrame !== null) return;
      scheduledFrame = window.requestAnimationFrame(() => {
        scheduledFrame = null;
        scanDomRef.current();
      });
    });
    observer.observe(root, { characterData: true, childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (scheduledFrame !== null) window.cancelAnimationFrame(scheduledFrame);
    };
  }, []);

  const value = useMemo(
    () => ({ language, setLanguage, t, translationRevision }),
    [language, setLanguage, t, translationRevision],
  );
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useTranslation must be used inside LanguageProvider.");
  return context;
}
