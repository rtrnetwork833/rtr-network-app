"use client";

import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { useTranslation } from "@/context/LanguageContext";
import {
  getLanguageCountryName,
  getNativeLanguageName,
  LANGUAGE_OPTIONS,
  type PreferredLanguage,
} from "@/lib/languages";

type LanguagePickerModalProps = {
  selectedLanguage: PreferredLanguage;
  onClose: () => void;
  onSelect: (language: PreferredLanguage) => void;
};

const POPULAR_LANGUAGE_VALUES: readonly PreferredLanguage[] = [
  "English",
  "French",
  "Spanish",
  "Arabic",
  "Portuguese",
  "Hausa",
  "Yoruba",
  "Igbo",
  "Nigerian Pidgin",
  "Swahili",
  "Chinese (Simplified)",
  "Chinese (Traditional)",
  "Hindi",
  "German",
  "Russian",
  "Japanese",
  "Korean",
];

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
}

export default function LanguagePickerModal({
  selectedLanguage,
  onClose,
  onSelect,
}: LanguagePickerModalProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const languages = useMemo(() => {
    const normalizedQuery = normalizeSearch(query.trim());
    return [...LANGUAGE_OPTIONS]
      .sort((left, right) => left.englishName.localeCompare(right.englishName))
      .filter((language) => {
        const nativeName = getNativeLanguageName(language);
        const countryName = getLanguageCountryName(language);
        return !normalizedQuery ||
          normalizeSearch(language.englishName).includes(normalizedQuery) ||
          normalizeSearch(nativeName).includes(normalizedQuery) ||
          normalizeSearch(language.code).includes(normalizedQuery) ||
          normalizeSearch(countryName).includes(normalizedQuery);
      });
  }, [query]);
  const popularLanguages = useMemo(
    () => query.trim()
      ? []
      : POPULAR_LANGUAGE_VALUES
        .map((value) => languages.find((language) => language.value === value))
        .filter((language) => language !== undefined),
    [languages, query],
  );
  const popularValues = useMemo(
    () => new Set(popularLanguages.map((language) => language.value)),
    [popularLanguages],
  );
  const otherLanguages = languages.filter((language) => !popularValues.has(language.value));

  const renderLanguage = (language: (typeof LANGUAGE_OPTIONS)[number]) => (
    <button
      className={language.value === selectedLanguage ? "selected" : ""}
      type="button"
      key={language.value}
      onClick={() => onSelect(language.value)}
    >
      <span>
        <strong>{getNativeLanguageName(language)}</strong>
        <small>{language.englishName} <span className="language-picker-code">{language.code}</span></small>
      </span>
      {language.value === selectedLanguage && <Check size={17} />}
    </button>
  );

  return (
    <div className="language-picker-backdrop" role="presentation">
      <section
        className="language-picker-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="language-picker-title"
      >
        <header>
          <div>
            <span className="eyebrow">{t("LANGUAGE PREFERENCE")}</span>
            <h2 id="language-picker-title">{t("Choose a language")}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={t("Close language picker")}>
            <X size={18} />
          </button>
        </header>
        <label className="language-picker-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search languages")}
            autoFocus
          />
        </label>
        <div className="language-picker-list">
          {popularLanguages.length > 0 && (
            <>
              <p className="language-picker-section">{t("Popular Languages")}</p>
              {popularLanguages.map(renderLanguage)}
            </>
          )}
          {otherLanguages.length > 0 && (
            <>
              {popularLanguages.length > 0 && <p className="language-picker-section">{t("All Languages")}</p>}
              {otherLanguages.map(renderLanguage)}
            </>
          )}
          {!languages.length && <p className="settings-muted">{t("No matching languages.")}</p>}
        </div>
      </section>
    </div>
  );
}
