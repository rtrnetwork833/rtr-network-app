"use client";

import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { useTranslation } from "@/context/LanguageContext";
import {
  getNativeLanguageName,
  LANGUAGE_OPTIONS,
  type PreferredLanguage,
} from "@/lib/languages";

type LanguagePickerModalProps = {
  selectedLanguage: PreferredLanguage;
  onClose: () => void;
  onSelect: (language: PreferredLanguage) => void;
};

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
        return !normalizedQuery ||
          normalizeSearch(language.englishName).includes(normalizedQuery) ||
          normalizeSearch(nativeName).includes(normalizedQuery);
      });
  }, [query]);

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
          {languages.length ? languages.map((language) => (
            <button
              className={language.value === selectedLanguage ? "selected" : ""}
              type="button"
              key={language.value}
              onClick={() => onSelect(language.value)}
            >
              <span><strong>{getNativeLanguageName(language)}</strong><small>{language.englishName}</small></span>
              {language.value === selectedLanguage && <Check size={17} />}
            </button>
          )) : <p className="settings-muted">{t("No matching languages.")}</p>}
        </div>
      </section>
    </div>
  );
}
