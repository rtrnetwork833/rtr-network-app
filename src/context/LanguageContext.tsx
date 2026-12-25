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
  isPreferredLanguage,
  LANGUAGE_OPTIONS,
  normalizePreferredLanguage,
  type LanguageOption,
  type PreferredLanguage,
} from "@/lib/languages";

const LANGUAGE_STORAGE_KEY = "rtr_preferred_language";
const TRANSLATION_CACHE_KEY = "rtr_translation_cache_v1";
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
  "Add / Change Your Payment PIN",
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
};

const CORE_TRANSLATIONS: Partial<Record<PreferredLanguage, readonly string[]>> = {
  French: ["Tableau de bord", "Améliorations", "Marché", "Trading", "Jeu", "Portefeuille", "TOTAL CUMULÉ", "Envoyer", "Nœuds actifs", "Langue préférée", "Paramètres du compte", "Ajouter / modifier votre PIN de paiement", "Actif", "Non défini", "Se connecter", "Créer un compte"],
  Spanish: ["Panel", "Mejoras", "Mercado", "Trading", "Juego", "Portafolio", "TOTAL ACUMULADO", "Enviar", "Nodos activos", "Idioma preferido", "Configuración de la cuenta", "Añadir / cambiar PIN de pago", "Activo", "Sin configurar", "Iniciar sesión", "Crear cuenta"],
  Arabic: ["لوحة التحكم", "الترقيات", "السوق", "التداول", "اللعبة", "المحفظة", "الإجمالي المتراكم", "إرسال", "العُقد النشطة", "اللغة المفضلة", "إعدادات الحساب", "إضافة / تغيير رقم PIN للدفع", "نشط", "غير مضبوط", "تسجيل الدخول", "إنشاء حساب"],
  Portuguese: ["Painel", "Melhorias", "Mercado", "Negociação", "Jogo", "Portfólio", "TOTAL ACUMULADO", "Enviar", "Nós ativos", "Idioma preferido", "Configurações da conta", "Adicionar / alterar PIN de pagamento", "Ativo", "Não definido", "Entrar", "Criar conta"],
  German: ["Dashboard", "Upgrades", "Markt", "Handel", "Spiel", "Portfolio", "GESAMT ANGEHÄUFT", "Senden", "Aktive Nodes", "Bevorzugte Sprache", "Kontoeinstellungen", "Zahlungs-PIN hinzufügen / ändern", "Aktiv", "Nicht festgelegt", "Anmelden", "Konto erstellen"],
  Russian: ["Панель", "Улучшения", "Рынок", "Торговля", "Игра", "Портфель", "ВСЕГО НАКОПЛЕНО", "Отправить", "Активные узлы", "Предпочитаемый язык", "Настройки аккаунта", "Добавить / изменить PIN-код платежей", "Активен", "Не задан", "Войти", "Создать аккаунт"],
  "Chinese (Simplified)": ["仪表盘", "升级", "市场", "交易", "游戏", "投资组合", "累计总额", "发送", "活跃节点", "首选语言", "账户设置", "添加 / 更改支付 PIN", "已启用", "未设置", "登录", "创建账户"],
  "Chinese (Traditional)": ["儀表板", "升級", "市場", "交易", "遊戲", "投資組合", "累計總額", "發送", "使用中節點", "偏好語言", "帳戶設定", "新增 / 變更付款 PIN", "已啟用", "未設定", "登入", "建立帳戶"],
  Hindi: ["डैशबोर्ड", "अपग्रेड", "बाज़ार", "ट्रेडिंग", "खेल", "पोर्टफोलियो", "कुल अर्जित", "भेजें", "सक्रिय नोड", "पसंदीदा भाषा", "खाता सेटिंग", "पेमेंट PIN जोड़ें / बदलें", "सक्रिय", "सेट नहीं", "लॉग इन", "खाता बनाएँ"],
  Hausa: ["Dashboard", "Haɓakawa", "Kasuwa", "Ciniki", "Wasa", "Jakar kadarori", "JIMILLAR DA AKA TARA", "Aika", "Nodes masu aiki", "Harshen da aka fi so", "Saitunan asusu", "Ƙara / canza PIN na biyan kuɗi", "Aiki", "Ba a saita ba", "Shiga", "Ƙirƙiri asusu"],
  Yoruba: ["Dashboard", "Àtúnṣe", "Ọjà", "Ìṣòwò", "Eré", "Àpamọ́", "ÀKÓJỌPỌ̀", "Fi ránṣẹ́", "Àwọn Node tó ń ṣiṣẹ́", "Èdè ààyò", "Ètò àkọọ́lẹ̀", "Fi kún / yí PIN ìsanwó padà", "Ń ṣiṣẹ́", "Kò tíì ṣètò", "Wọlé", "Ṣẹ̀dá àkọọ́lẹ̀"],
  Igbo: ["Dashboard", "Nkwalite", "Ahịa", "Azụmahịa", "Egwuregwu", "Pọtụfoliyo", "NGỌTA A KỌKỌTARA", "Zipu", "Nodes na-arụ ọrụ", "Asụsụ masịrị gị", "Ntọala akaụntụ", "Tinye / gbanwee PIN ịkwụ ụgwọ", "Na-arụ ọrụ", "Edebeghị", "Banye", "Mepụta akaụntụ"],
  Swahili: ["Dashibodi", "Maboresho", "Soko", "Biashara", "Mchezo", "Jalada la mali", "JUMLA ILIYOKUSANYWA", "Tuma", "Nodi zinazotumika", "Lugha unayopendelea", "Mipangilio ya akaunti", "Ongeza / badilisha PIN ya malipo", "Inatumika", "Haijawekwa", "Ingia", "Fungua akaunti"],
  "Nigerian Pidgin": ["Dashboard", "Upgrade", "Market", "Trading", "Game", "Portfolio", "TOTAL WEY DON GATHER", "Send", "Nodes Wey Dey Active", "Language Wey You Prefer", "Account Settings", "Add / Change Your Payment PIN", "Active", "Never Set Am", "Log in", "Create account"],
};

const rtlLanguages = new Set(["Arabic", "Urdu", "Hebrew", "Persian", "Pashto", "Yiddish"]);
const translationCache = new Map<string, string>();
const supabase = createClient();

const LanguageContext = createContext<LanguageContextValue | null>(null);

function optionFor(language: PreferredLanguage): LanguageOption {
  return LANGUAGE_OPTIONS.find((option) => option.value === language) ?? LANGUAGE_OPTIONS[0];
}

function applyLanguageToDocument(language: PreferredLanguage) {
  const option = optionFor(language);
  document.documentElement.lang = option.locale ?? option.code;
  document.documentElement.dir = rtlLanguages.has(language) ? "rtl" : "ltr";
  document.cookie = `googtrans=/en/${option.code};path=/;SameSite=Lax`;

  const selector = document.querySelector<HTMLSelectElement>(".goog-te-combo");
  if (selector && Array.from(selector.options).some((item) => item.value === option.code)) {
    selector.value = option.code;
    selector.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

function applyCachedLanguage(language: PreferredLanguage) {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch (error) {
    console.error("Unable to save preferred language locally:", error);
  }
  applyLanguageToDocument(language);
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<PreferredLanguage>("English");
  const currentLanguage = useRef<PreferredLanguage>("English");

  const applyLanguage = useCallback((nextLanguage: PreferredLanguage) => {
    currentLanguage.current = nextLanguage;
    setLanguageState(nextLanguage);
    applyCachedLanguage(nextLanguage);
  }, []);

  const syncLanguageFromProfile = useCallback(async (accessToken: string) => {
    const response = await fetch("/api/profile/settings", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) return;
    const body = await response.json() as { profile?: { preferred_language?: string | null } | null };
    const preferredLanguage = normalizePreferredLanguage(body.profile?.preferred_language);
    applyLanguage(preferredLanguage);
  }, [applyLanguage]);

  useEffect(() => {
    let active = true;
    try {
      const savedLanguage = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (savedLanguage) {
        const preferredLanguage = normalizePreferredLanguage(savedLanguage);
        currentLanguage.current = preferredLanguage;
        applyLanguageToDocument(preferredLanguage);
        window.setTimeout(() => {
          if (active) setLanguageState(preferredLanguage);
        }, 0);
      }
      const cached = localStorage.getItem(TRANSLATION_CACHE_KEY);
      if (cached) {
        const parsed: unknown = JSON.parse(cached);
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
          for (const [key, value] of Object.entries(parsed)) {
            if (typeof value === "string") translationCache.set(key, value);
          }
        }
      }
    } catch (error) {
      console.error("Unable to load saved language preferences:", error);
    }

    const syncFromSession = async (accessToken?: string) => {
      if (!accessToken) return;
      try {
        await syncLanguageFromProfile(accessToken);
      } catch (error) {
        console.error("Unable to load the account language preference:", error);
      }
    };
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        console.error("Unable to read the active Supabase session for language sync:", error);
        return;
      }
      if (active) void syncFromSession(data.session?.access_token);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || !session || event === "TOKEN_REFRESHED") return;
      const userPreference = session.user.user_metadata?.preferred_language;
      if (isPreferredLanguage(userPreference)) {
        applyLanguage(userPreference);
      } else {
        window.setTimeout(() => {
          if (active) void syncFromSession(session.access_token);
        }, 0);
      }
    });
    return () => {
      active = false;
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
        const entries = Array.from(translationCache.entries()).slice(-500);
        localStorage.setItem(TRANSLATION_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
      } catch (error) {
        console.error("Unable to cache built-in translations:", error);
      }
    };
    cacheDictionary();
  }, [language]);

  useEffect(() => {
    const applyWidgetLanguage = () => {
      const option = optionFor(currentLanguage.current);
      const selector = document.querySelector<HTMLSelectElement>(".goog-te-combo");
      if (!selector || !Array.from(selector.options).some((item) => item.value === option.code)) return false;
      if (selector.value !== option.code) {
        selector.value = option.code;
        selector.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return true;
    };

    const observer = new MutationObserver(() => {
      if (applyWidgetLanguage()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("rtr-google-translate-ready", applyWidgetLanguage);
    applyWidgetLanguage();
    return () => {
      observer.disconnect();
      window.removeEventListener("rtr-google-translate-ready", applyWidgetLanguage);
    };
  }, [language]);

  const setLanguage = useCallback(async (nextLanguage: PreferredLanguage, persistProfile = true) => {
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
    const key = `${language}:${text}`;
    const cached = translationCache.get(key);
    if (cached) return cached;
    const index = CORE_TEXT.indexOf(text as CoreText);
    return index >= 0 ? CORE_TRANSLATIONS[language]?.[index] ?? text : text;
  }, [language]);

  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useTranslation must be used inside LanguageProvider.");
  return context;
}
