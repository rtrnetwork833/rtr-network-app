export const LANGUAGE_OPTIONS = [
  { value: "English", nativeName: "English", englishName: "English" },
  { value: "French", nativeName: "Français", englishName: "French" },
  { value: "Spanish", nativeName: "Español", englishName: "Spanish" },
  { value: "Arabic", nativeName: "العربية", englishName: "Arabic" },
  { value: "Portuguese", nativeName: "Português", englishName: "Portuguese" },
  { value: "German", nativeName: "Deutsch", englishName: "German" },
  { value: "Italian", nativeName: "Italiano", englishName: "Italian" },
  { value: "Dutch", nativeName: "Nederlands", englishName: "Dutch" },
  { value: "Russian", nativeName: "Русский", englishName: "Russian" },
  { value: "Chinese (Simplified)", nativeName: "中文 (简体)", englishName: "Chinese (Simplified)" },
  { value: "Chinese (Traditional)", nativeName: "中文 (繁體)", englishName: "Chinese (Traditional)" },
  { value: "Japanese", nativeName: "日本語", englishName: "Japanese" },
  { value: "Korean", nativeName: "한국어", englishName: "Korean" },
  { value: "Hindi", nativeName: "हिन्दी", englishName: "Hindi" },
  { value: "Bengali", nativeName: "বাংলা", englishName: "Bengali" },
  { value: "Urdu", nativeName: "اردو", englishName: "Urdu" },
  { value: "Turkish", nativeName: "Türkçe", englishName: "Turkish" },
  { value: "Vietnamese", nativeName: "Tiếng Việt", englishName: "Vietnamese" },
  { value: "Thai", nativeName: "ไทย", englishName: "Thai" },
  { value: "Indonesian", nativeName: "Bahasa Indonesia", englishName: "Indonesian" },
  { value: "Malay", nativeName: "Bahasa Melayu", englishName: "Malay" },
  { value: "Tagalog", nativeName: "Tagalog", englishName: "Tagalog" },
  { value: "Swahili", nativeName: "Kiswahili", englishName: "Swahili" },
  { value: "Hausa", nativeName: "Hausa", englishName: "Hausa" },
  { value: "Yoruba", nativeName: "Yorùbá", englishName: "Yoruba" },
  { value: "Igbo", nativeName: "Igbo", englishName: "Igbo" },
  { value: "Nigerian Pidgin", nativeName: "Nigerian Pidgin", englishName: "Nigerian Pidgin" },
  { value: "Amharic", nativeName: "አማርኛ", englishName: "Amharic" },
  { value: "Zulu", nativeName: "isiZulu", englishName: "Zulu" },
  { value: "Polish", nativeName: "Polski", englishName: "Polish" },
  { value: "Ukrainian", nativeName: "Українська", englishName: "Ukrainian" },
  { value: "Swedish", nativeName: "Svenska", englishName: "Swedish" },
] as const;

export type PreferredLanguage = (typeof LANGUAGE_OPTIONS)[number]["value"];

const legacyLanguageValues: Record<string, PreferredLanguage> = {
  Français: "French",
  Español: "Spanish",
  العربية: "Arabic",
  Português: "Portuguese",
};

const supportedLanguageValues = new Set<string>(LANGUAGE_OPTIONS.map(({ value }) => value));

export function isPreferredLanguage(value: unknown): value is PreferredLanguage {
  return typeof value === "string" && supportedLanguageValues.has(value);
}

export function normalizePreferredLanguage(value: string | null | undefined): PreferredLanguage {
  if (value && isPreferredLanguage(value)) return value;
  return value ? legacyLanguageValues[value] ?? "English" : "English";
}
