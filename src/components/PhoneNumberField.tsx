"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { COUNTRIES, countryFlag, type PhoneCountry } from "@/lib/countries";

type PhoneNumberFieldProps = {
  countryCode: string;
  onCountryCodeChange: (countryCode: string) => void;
  phone: string;
  onPhoneChange: (phone: string) => void;
  helperNote?: string;
  id: string;
};

export default function PhoneNumberField({
  countryCode,
  onCountryCodeChange,
  phone,
  onPhoneChange,
  helperNote,
  id,
}: PhoneNumberFieldProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pickedIso, setPickedIso] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(() => {
    const picked = pickedIso
      ? COUNTRIES.find((country) => country.iso === pickedIso && country.dialCode === countryCode)
      : undefined;
    return picked ?? COUNTRIES.find((country) => country.dialCode === countryCode) ?? COUNTRIES[0];
  }, [pickedIso, countryCode]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (country) =>
        country.name.toLowerCase().includes(q) ||
        country.iso.toLowerCase().includes(q) ||
        country.dialCode.includes(q),
    );
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function choose(country: PhoneCountry) {
    setPickedIso(country.iso);
    onCountryCodeChange(country.dialCode);
    setOpen(false);
    setQuery("");
  }

  return (
    <div className="phone-field" ref={rootRef}>
      <label htmlFor={`${id}-input`}>Phone / RTR Account Number</label>
      <div className="phone-input-row">
        <button
          type="button"
          className="phone-country-btn"
          aria-label="Country calling code"
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="phone-country-flag" aria-hidden="true">{countryFlag(selected.iso)}</span>
          <span className="phone-country-dial">{selected.dialCode}</span>
          <svg className="phone-country-chevron" width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
            <path d="M2 3.5 5 6.5 8 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <input
          id={`${id}-input`}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={15}
          pattern="[0-9]{7,15}"
          value={phone}
          onChange={(event) => onPhoneChange(event.target.value.replace(/\D/g, "").slice(0, 15))}
          placeholder={selected.placeholder}
          required
        />
      </div>
      {open && (
        <div className="phone-country-menu" role="listbox" aria-label="Country calling code">
          <input
            className="phone-country-search"
            type="search"
            placeholder="Search country or code"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoFocus
          />
          <ul className="phone-country-list">
            {filtered.map((country) => (
              <li key={country.iso}>
                <button
                  type="button"
                  role="option"
                  aria-selected={country.iso === selected.iso && country.dialCode === countryCode}
                  className={country.iso === selected.iso && country.dialCode === countryCode ? "phone-country-option is-selected" : "phone-country-option"}
                  onClick={() => choose(country)}
                >
                  <span className="phone-country-flag" aria-hidden="true">{countryFlag(country.iso)}</span>
                  <span className="phone-country-name">{country.name}</span>
                  <span className="phone-country-dial">{country.dialCode}</span>
                </button>
              </li>
            ))}
            {filtered.length === 0 && <li className="phone-country-empty">No countries found</li>}
          </ul>
        </div>
      )}
      {helperNote && <span className="phone-helper-note">{helperNote}</span>}
    </div>
  );
}
