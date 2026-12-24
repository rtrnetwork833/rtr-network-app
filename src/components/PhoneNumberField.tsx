"use client";

import { PHONE_COUNTRY_CODES } from "@/lib/phone-number";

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
  return (
    <div className="phone-field">
      <label htmlFor={`${id}-input`}>Phone / RTR Account Number</label>
      <div className="phone-input-row">
        <select
          aria-label="Country calling code"
          value={countryCode}
          onChange={(event) => onCountryCodeChange(event.target.value)}
        >
          {[...new Map(PHONE_COUNTRY_CODES.map(([country, code]) => [country, code])).entries()].map(([country, code]) => (
            <option key={country} value={code}>{country} ({code})</option>
          ))}
        </select>
        <input
          id={`${id}-input`}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={15}
          pattern="[0-9]{7,15}"
          value={phone}
          onChange={(event) => onPhoneChange(event.target.value.replace(/\D/g, "").slice(0, 15))}
          placeholder="8012345678"
          required
        />
      </div>
      {helperNote && <span className="phone-helper-note">{helperNote}</span>}
    </div>
  );
}
