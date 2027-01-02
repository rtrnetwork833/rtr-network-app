// Global country dataset for the phone / RTR account number selector.
// `trunkPrefixes` lists domestic prefixes stripped before E.164
// normalization (e.g. "0" in +234 0801... -> +234 801...). Countries where a
// leading 0 is part of the national number (Italy) or that use a different
// trunk prefix override this; the default is ["0"].

export type PhoneCountry = {
  iso: string;
  name: string;
  dialCode: string;
  placeholder: string;
  trunkPrefixes?: readonly string[];
};

export const COUNTRIES: readonly PhoneCountry[] = [
  // Africa
  { iso: "NG", name: "Nigeria", dialCode: "+234", placeholder: "8012345678" },
  { iso: "GH", name: "Ghana", dialCode: "+233", placeholder: "241234567" },
  { iso: "KE", name: "Kenya", dialCode: "+254", placeholder: "712345678" },
  { iso: "ZA", name: "South Africa", dialCode: "+27", placeholder: "821234567" },
  { iso: "EG", name: "Egypt", dialCode: "+20", placeholder: "1001234567" },
  { iso: "MA", name: "Morocco", dialCode: "+212", placeholder: "612345678" },
  { iso: "DZ", name: "Algeria", dialCode: "+213", placeholder: "551234567" },
  { iso: "TN", name: "Tunisia", dialCode: "+216", placeholder: "20123456" },
  { iso: "LY", name: "Libya", dialCode: "+218", placeholder: "912345678" },
  { iso: "SD", name: "Sudan", dialCode: "+249", placeholder: "911234567" },
  { iso: "SS", name: "South Sudan", dialCode: "+211", placeholder: "912345678" },
  { iso: "ET", name: "Ethiopia", dialCode: "+251", placeholder: "911234567" },
  { iso: "SO", name: "Somalia", dialCode: "+252", placeholder: "612345678" },
  { iso: "DJ", name: "Djibouti", dialCode: "+253", placeholder: "77123456" },
  { iso: "ER", name: "Eritrea", dialCode: "+291", placeholder: "7123456" },
  { iso: "CM", name: "Cameroon", dialCode: "+237", placeholder: "670123456" },
  { iso: "TD", name: "Chad", dialCode: "+235", placeholder: "63123456" },
  { iso: "CF", name: "Central African Republic", dialCode: "+236", placeholder: "700123456" },
  { iso: "CG", name: "Republic of the Congo", dialCode: "+242", placeholder: "061234567" },
  { iso: "CD", name: "DR Congo", dialCode: "+243", placeholder: "810123456" },
  { iso: "GA", name: "Gabon", dialCode: "+241", placeholder: "060123456" },
  { iso: "GQ", name: "Equatorial Guinea", dialCode: "+240", placeholder: "222123456" },
  { iso: "ST", name: "São Tomé & Príncipe", dialCode: "+239", placeholder: "9812345" },
  { iso: "CV", name: "Cabo Verde", dialCode: "+238", placeholder: "9912345" },
  { iso: "SN", name: "Senegal", dialCode: "+221", placeholder: "771234567" },
  { iso: "GM", name: "Gambia", dialCode: "+220", placeholder: "7123456" },
  { iso: "GW", name: "Guinea-Bissau", dialCode: "+245", placeholder: "955123456" },
  { iso: "GN", name: "Guinea", dialCode: "+224", placeholder: "620123456" },
  { iso: "SL", name: "Sierra Leone", dialCode: "+232", placeholder: "76123456" },
  { iso: "LR", name: "Liberia", dialCode: "+231", placeholder: "77012345" },
  { iso: "CI", name: "Ivory Coast", dialCode: "+225", placeholder: "0501234567" },
  { iso: "ML", name: "Mali", dialCode: "+223", placeholder: "70123456" },
  { iso: "BF", name: "Burkina Faso", dialCode: "+226", placeholder: "70123456" },
  { iso: "NE", name: "Niger", dialCode: "+227", placeholder: "90123456" },
  { iso: "TG", name: "Togo", dialCode: "+228", placeholder: "90123456" },
  { iso: "BJ", name: "Benin", dialCode: "+229", placeholder: "97012345" },
  { iso: "MR", name: "Mauritania", dialCode: "+222", placeholder: "22123456" },
  { iso: "TZ", name: "Tanzania", dialCode: "+255", placeholder: "712345678" },
  { iso: "UG", name: "Uganda", dialCode: "+256", placeholder: "701234567" },
  { iso: "RW", name: "Rwanda", dialCode: "+250", placeholder: "788123456" },
  { iso: "BI", name: "Burundi", dialCode: "+257", placeholder: "79123456" },
  { iso: "KM", name: "Comoros", dialCode: "+269", placeholder: "3212345" },
  { iso: "MU", name: "Mauritius", dialCode: "+230", placeholder: "52551234" },
  { iso: "SC", name: "Seychelles", dialCode: "+248", placeholder: "2512345" },
  { iso: "MG", name: "Madagascar", dialCode: "+261", placeholder: "320123456" },
  { iso: "ZW", name: "Zimbabwe", dialCode: "+263", placeholder: "771234567" },
  { iso: "ZM", name: "Zambia", dialCode: "+260", placeholder: "977123456" },
  { iso: "MW", name: "Malawi", dialCode: "+265", placeholder: "991234567" },
  { iso: "MZ", name: "Mozambique", dialCode: "+258", placeholder: "841234567" },
  { iso: "AO", name: "Angola", dialCode: "+244", placeholder: "923123456" },
  { iso: "NA", name: "Namibia", dialCode: "+264", placeholder: "811234567" },
  { iso: "BW", name: "Botswana", dialCode: "+267", placeholder: "71123456" },
  { iso: "SZ", name: "Eswatini", dialCode: "+268", placeholder: "76123456" },
  { iso: "LS", name: "Lesotho", dialCode: "+266", placeholder: "50123456" },

  // Middle East & Asia
  { iso: "SA", name: "Saudi Arabia", dialCode: "+966", placeholder: "512345678" },
  { iso: "AE", name: "United Arab Emirates", dialCode: "+971", placeholder: "501234567" },
  { iso: "QA", name: "Qatar", dialCode: "+974", placeholder: "33123456" },
  { iso: "KW", name: "Kuwait", dialCode: "+965", placeholder: "99123456" },
  { iso: "BH", name: "Bahrain", dialCode: "+973", placeholder: "36123456" },
  { iso: "OM", name: "Oman", dialCode: "+968", placeholder: "91234567" },
  { iso: "YE", name: "Yemen", dialCode: "+967", placeholder: "771234567" },
  { iso: "IQ", name: "Iraq", dialCode: "+964", placeholder: "7701234567" },
  { iso: "IR", name: "Iran", dialCode: "+98", placeholder: "9123456789" },
  { iso: "AF", name: "Afghanistan", dialCode: "+93", placeholder: "701234567" },
  { iso: "PK", name: "Pakistan", dialCode: "+92", placeholder: "3012345678" },
  { iso: "IN", name: "India", dialCode: "+91", placeholder: "9876543210" },
  { iso: "BD", name: "Bangladesh", dialCode: "+880", placeholder: "1712345678" },
  { iso: "LK", name: "Sri Lanka", dialCode: "+94", placeholder: "771234567" },
  { iso: "NP", name: "Nepal", dialCode: "+977", placeholder: "9812345678" },
  { iso: "BT", name: "Bhutan", dialCode: "+975", placeholder: "17123456" },
  { iso: "MV", name: "Maldives", dialCode: "+960", placeholder: "7712345" },
  { iso: "MM", name: "Myanmar", dialCode: "+95", placeholder: "912345678" },
  { iso: "KH", name: "Cambodia", dialCode: "+855", placeholder: "91234567" },
  { iso: "LA", name: "Laos", dialCode: "+856", placeholder: "20202020" },
  { iso: "VN", name: "Vietnam", dialCode: "+84", placeholder: "901234567" },
  { iso: "TH", name: "Thailand", dialCode: "+66", placeholder: "812345678" },
  { iso: "MY", name: "Malaysia", dialCode: "+60", placeholder: "123456789" },
  { iso: "SG", name: "Singapore", dialCode: "+65", placeholder: "81234567" },
  { iso: "ID", name: "Indonesia", dialCode: "+62", placeholder: "81234567890" },
  { iso: "PH", name: "Philippines", dialCode: "+63", placeholder: "9171234567" },
  { iso: "BN", name: "Brunei", dialCode: "+673", placeholder: "7123456" },
  { iso: "TL", name: "Timor-Leste", dialCode: "+670", placeholder: "77123456" },
  { iso: "MN", name: "Mongolia", dialCode: "+976", placeholder: "88123456" },
  { iso: "CN", name: "China", dialCode: "+86", placeholder: "13812345678" },
  { iso: "HK", name: "Hong Kong", dialCode: "+852", placeholder: "51234567" },
  { iso: "MO", name: "Macau", dialCode: "+853", placeholder: "66123456" },
  { iso: "TW", name: "Taiwan", dialCode: "+886", placeholder: "912345678" },
  { iso: "JP", name: "Japan", dialCode: "+81", placeholder: "9012345678" },
  { iso: "KR", name: "South Korea", dialCode: "+82", placeholder: "1012345678" },
  { iso: "IL", name: "Israel", dialCode: "+972", placeholder: "501234567" },
  { iso: "PS", name: "Palestine", dialCode: "+970", placeholder: "599123456" },
  { iso: "JO", name: "Jordan", dialCode: "+962", placeholder: "791234567" },
  { iso: "LB", name: "Lebanon", dialCode: "+961", placeholder: "70123456" },
  { iso: "SY", name: "Syria", dialCode: "+963", placeholder: "944567890" },
  { iso: "TR", name: "Turkey", dialCode: "+90", placeholder: "5012345678" },
  { iso: "CY", name: "Cyprus", dialCode: "+357", placeholder: "99123456" },
  { iso: "GE", name: "Georgia", dialCode: "+995", placeholder: "555123456" },
  { iso: "AM", name: "Armenia", dialCode: "+374", placeholder: "77123456" },
  { iso: "AZ", name: "Azerbaijan", dialCode: "+994", placeholder: "501234567" },
  { iso: "KZ", name: "Kazakhstan", dialCode: "+7", placeholder: "7012345678", trunkPrefixes: ["8"] },
  { iso: "UZ", name: "Uzbekistan", dialCode: "+998", placeholder: "901234567" },
  { iso: "TM", name: "Turkmenistan", dialCode: "+993", placeholder: "66123456" },
  { iso: "KG", name: "Kyrgyzstan", dialCode: "+996", placeholder: "700123456" },
  { iso: "TJ", name: "Tajikistan", dialCode: "+992", placeholder: "917123456" },

  // Europe
  { iso: "GB", name: "United Kingdom", dialCode: "+44", placeholder: "7700900077" },
  { iso: "IE", name: "Ireland", dialCode: "+353", placeholder: "851234567" },
  { iso: "FR", name: "France", dialCode: "+33", placeholder: "612345678" },
  { iso: "DE", name: "Germany", dialCode: "+49", placeholder: "15123456789" },
  { iso: "IT", name: "Italy", dialCode: "+39", placeholder: "3123456789", trunkPrefixes: [] },
  { iso: "ES", name: "Spain", dialCode: "+34", placeholder: "612345678" },
  { iso: "PT", name: "Portugal", dialCode: "+351", placeholder: "912345678" },
  { iso: "NL", name: "Netherlands", dialCode: "+31", placeholder: "612345678" },
  { iso: "BE", name: "Belgium", dialCode: "+32", placeholder: "470123456" },
  { iso: "CH", name: "Switzerland", dialCode: "+41", placeholder: "791234567" },
  { iso: "AT", name: "Austria", dialCode: "+43", placeholder: "6641234567" },
  { iso: "SE", name: "Sweden", dialCode: "+46", placeholder: "701234567" },
  { iso: "NO", name: "Norway", dialCode: "+47", placeholder: "41234567" },
  { iso: "DK", name: "Denmark", dialCode: "+45", placeholder: "20123456" },
  { iso: "FI", name: "Finland", dialCode: "+358", placeholder: "401234567" },
  { iso: "PL", name: "Poland", dialCode: "+48", placeholder: "512345678" },
  { iso: "CZ", name: "Czechia", dialCode: "+420", placeholder: "601234567" },
  { iso: "HU", name: "Hungary", dialCode: "+36", placeholder: "201234567", trunkPrefixes: ["06"] },
  { iso: "RO", name: "Romania", dialCode: "+40", placeholder: "712345678" },
  { iso: "BG", name: "Bulgaria", dialCode: "+359", placeholder: "877123456" },
  { iso: "GR", name: "Greece", dialCode: "+30", placeholder: "6912345678" },
  { iso: "HR", name: "Croatia", dialCode: "+385", placeholder: "912345678" },
  { iso: "RS", name: "Serbia", dialCode: "+381", placeholder: "641234567" },
  { iso: "SI", name: "Slovenia", dialCode: "+386", placeholder: "40123456" },
  { iso: "SK", name: "Slovakia", dialCode: "+421", placeholder: "912345678" },
  { iso: "EE", name: "Estonia", dialCode: "+372", placeholder: "51234567" },
  { iso: "LV", name: "Latvia", dialCode: "+371", placeholder: "21234567" },
  { iso: "LT", name: "Lithuania", dialCode: "+370", placeholder: "61234567" },
  { iso: "BY", name: "Belarus", dialCode: "+375", placeholder: "291234567" },
  { iso: "MD", name: "Moldova", dialCode: "+373", placeholder: "69123456" },
  { iso: "AL", name: "Albania", dialCode: "+355", placeholder: "691234567" },
  { iso: "MK", name: "North Macedonia", dialCode: "+389", placeholder: "70123456" },
  { iso: "BA", name: "Bosnia & Herzegovina", dialCode: "+387", placeholder: "61123456" },
  { iso: "ME", name: "Montenegro", dialCode: "+382", placeholder: "68123456" },
  { iso: "UA", name: "Ukraine", dialCode: "+380", placeholder: "501234567" },
  { iso: "RU", name: "Russia", dialCode: "+7", placeholder: "9123456789", trunkPrefixes: ["8"] },
  { iso: "IS", name: "Iceland", dialCode: "+354", placeholder: "6112345" },
  { iso: "MT", name: "Malta", dialCode: "+356", placeholder: "99123456" },
  { iso: "LU", name: "Luxembourg", dialCode: "+352", placeholder: "621234567" },
  { iso: "MC", name: "Monaco", dialCode: "+377", placeholder: "612345678" },
  { iso: "AD", name: "Andorra", dialCode: "+376", placeholder: "312345" },
  { iso: "LI", name: "Liechtenstein", dialCode: "+423", placeholder: "66123456" },
  { iso: "SM", name: "San Marino", dialCode: "+378", placeholder: "660123456" },
  { iso: "VA", name: "Vatican City", dialCode: "+39", placeholder: "066987654", trunkPrefixes: [] },

  // Americas
  { iso: "US", name: "United States", dialCode: "+1", placeholder: "2025550143", trunkPrefixes: ["1"] },
  { iso: "CA", name: "Canada", dialCode: "+1", placeholder: "4165550143", trunkPrefixes: ["1"] },
  { iso: "MX", name: "Mexico", dialCode: "+52", placeholder: "5512345678", trunkPrefixes: ["01", "044", "045", "050"] },
  { iso: "BR", name: "Brazil", dialCode: "+55", placeholder: "11987654321" },
  { iso: "AR", name: "Argentina", dialCode: "+54", placeholder: "91123456789" },
  { iso: "CO", name: "Colombia", dialCode: "+57", placeholder: "3123456789" },
  { iso: "CL", name: "Chile", dialCode: "+56", placeholder: "912345678" },
  { iso: "PE", name: "Peru", dialCode: "+51", placeholder: "912345678" },
  { iso: "VE", name: "Venezuela", dialCode: "+58", placeholder: "4123456789" },
  { iso: "EC", name: "Ecuador", dialCode: "+593", placeholder: "991234567" },
  { iso: "UY", name: "Uruguay", dialCode: "+598", placeholder: "91234567" },
  { iso: "PY", name: "Paraguay", dialCode: "+595", placeholder: "981234567" },
  { iso: "BO", name: "Bolivia", dialCode: "+591", placeholder: "71234567" },
  { iso: "CR", name: "Costa Rica", dialCode: "+506", placeholder: "83123456" },
  { iso: "PA", name: "Panama", dialCode: "+507", placeholder: "6123456" },
  { iso: "GT", name: "Guatemala", dialCode: "+502", placeholder: "51234567" },
  { iso: "HN", name: "Honduras", dialCode: "+504", placeholder: "91234567" },
  { iso: "SV", name: "El Salvador", dialCode: "+503", placeholder: "70123456" },
  { iso: "NI", name: "Nicaragua", dialCode: "+505", placeholder: "81234567" },
  { iso: "DO", name: "Dominican Republic", dialCode: "+1", placeholder: "8095551234", trunkPrefixes: ["1"] },
  { iso: "CU", name: "Cuba", dialCode: "+53", placeholder: "51234567" },
  { iso: "JM", name: "Jamaica", dialCode: "+1", placeholder: "8765551234", trunkPrefixes: ["1"] },
  { iso: "HT", name: "Haiti", dialCode: "+509", placeholder: "34123456" },
  { iso: "TT", name: "Trinidad & Tobago", dialCode: "+1868", placeholder: "3512345" },
  { iso: "BB", name: "Barbados", dialCode: "+1246", placeholder: "2501234" },
  { iso: "BS", name: "Bahamas", dialCode: "+1242", placeholder: "3591234" },
  { iso: "GY", name: "Guyana", dialCode: "+592", placeholder: "6091234" },
  { iso: "SR", name: "Suriname", dialCode: "+597", placeholder: "8512345" },
  { iso: "GF", name: "French Guiana", dialCode: "+594", placeholder: "694123456" },
  { iso: "MQ", name: "Martinique", dialCode: "+596", placeholder: "696123456" },
  { iso: "GP", name: "Guadeloupe", dialCode: "+590", placeholder: "690123456" },
  { iso: "RE", name: "Réunion", dialCode: "+262", placeholder: "692123456" },
  { iso: "YT", name: "Mayotte", dialCode: "+262", placeholder: "639123456" },
  { iso: "BL", name: "St. Barthélemy", dialCode: "+590", placeholder: "690123456" },

  // Oceania
  { iso: "AU", name: "Australia", dialCode: "+61", placeholder: "412345678" },
  { iso: "NZ", name: "New Zealand", dialCode: "+64", placeholder: "211234567" },
  { iso: "FJ", name: "Fiji", dialCode: "+679", placeholder: "7012345" },
  { iso: "PG", name: "Papua New Guinea", dialCode: "+675", placeholder: "7012345" },
  { iso: "WS", name: "Samoa", dialCode: "+685", placeholder: "7212345" },
  { iso: "TO", name: "Tonga", dialCode: "+676", placeholder: "7712345" },
  { iso: "VU", name: "Vanuatu", dialCode: "+678", placeholder: "5012345" },
  { iso: "SB", name: "Solomon Islands", dialCode: "+677", placeholder: "7512345" },
  { iso: "NC", name: "New Caledonia", dialCode: "+687", placeholder: "7512345" },
  { iso: "PF", name: "French Polynesia", dialCode: "+689", placeholder: "87123456" },

  // Territories & dependencies
  { iso: "PR", name: "Puerto Rico", dialCode: "+1", placeholder: "7875551234", trunkPrefixes: ["1"] },
  { iso: "GU", name: "Guam", dialCode: "+1", placeholder: "6715551234", trunkPrefixes: ["1"] },
  { iso: "AS", name: "American Samoa", dialCode: "+1", placeholder: "6845551234", trunkPrefixes: ["1"] },
  { iso: "MP", name: "Northern Mariana Islands", dialCode: "+1", placeholder: "6705551234", trunkPrefixes: ["1"] },
  { iso: "KI", name: "Kiribati", dialCode: "+686", placeholder: "71012345" },
  { iso: "FM", name: "Micronesia", dialCode: "+691", placeholder: "3501234" },
  { iso: "MH", name: "Marshall Islands", dialCode: "+692", placeholder: "2351234" },
  { iso: "PW", name: "Palau", dialCode: "+680", placeholder: "6201234" },
  { iso: "NR", name: "Nauru", dialCode: "+674", placeholder: "5551234" },
  { iso: "NU", name: "Niue", dialCode: "+683", placeholder: "4012" },
  { iso: "NF", name: "Norfolk Island", dialCode: "+672", placeholder: "312345" },
  { iso: "WF", name: "Wallis & Futuna", dialCode: "+681", placeholder: "401234" },
  { iso: "TK", name: "Tokelau", dialCode: "+690", placeholder: "12345" },
  { iso: "CK", name: "Cook Islands", dialCode: "+682", placeholder: "21234" },
  { iso: "PN", name: "Pitcairn Islands", dialCode: "+64", placeholder: "6112345" },
  { iso: "FO", name: "Faroe Islands", dialCode: "+298", placeholder: "212345" },
  { iso: "GL", name: "Greenland", dialCode: "+299", placeholder: "221234" },
  { iso: "EH", name: "Western Sahara", dialCode: "+212", placeholder: "612345678" },
  { iso: "IO", name: "British Indian Ocean Territory", dialCode: "+246", placeholder: "12345" },
  { iso: "CX", name: "Christmas Island", dialCode: "+61", placeholder: "412345678" },
  { iso: "CC", name: "Cocos Islands", dialCode: "+61", placeholder: "412345678" },
  { iso: "TF", name: "French Southern Territories", dialCode: "+262", placeholder: "692123456" },
  { iso: "TC", name: "Turks & Caicos Islands", dialCode: "+1", placeholder: "6495551234", trunkPrefixes: ["1"] },
  { iso: "VG", name: "British Virgin Islands", dialCode: "+1", placeholder: "2845551234", trunkPrefixes: ["1"] },
  { iso: "VI", name: "U.S. Virgin Islands", dialCode: "+1", placeholder: "3405551234", trunkPrefixes: ["1"] },
  { iso: "AI", name: "Anguilla", dialCode: "+1", placeholder: "2645551234", trunkPrefixes: ["1"] },
  { iso: "MS", name: "Montserrat", dialCode: "+1", placeholder: "6645551234", trunkPrefixes: ["1"] },
  { iso: "KN", name: "St. Kitts & Nevis", dialCode: "+1", placeholder: "8695551234", trunkPrefixes: ["1"] },
  { iso: "LC", name: "St. Lucia", dialCode: "+1", placeholder: "7585551234", trunkPrefixes: ["1"] },
  { iso: "VC", name: "St. Vincent & Grenadines", dialCode: "+1", placeholder: "7845551234", trunkPrefixes: ["1"] },
  { iso: "GD", name: "Grenada", dialCode: "+1", placeholder: "4735551234", trunkPrefixes: ["1"] },
  { iso: "AG", name: "Antigua & Barbuda", dialCode: "+1", placeholder: "2685551234", trunkPrefixes: ["1"] },
  { iso: "DM", name: "Dominica", dialCode: "+1", placeholder: "7675551234", trunkPrefixes: ["1"] },
  { iso: "AW", name: "Aruba", dialCode: "+297", placeholder: "5601234" },
  { iso: "CW", name: "Curaçao", dialCode: "+599", placeholder: "9512345" },
  { iso: "SX", name: "Sint Maarten", dialCode: "+1", placeholder: "7215551234", trunkPrefixes: ["1"] },
  { iso: "BQ", name: "Caribbean Netherlands", dialCode: "+599", placeholder: "3181234" },
  { iso: "BM", name: "Bermuda", dialCode: "+1", placeholder: "4415551234", trunkPrefixes: ["1"] },
  { iso: "FK", name: "Falkland Islands", dialCode: "+500", placeholder: "51234" },
  { iso: "GS", name: "South Georgia", dialCode: "+500", placeholder: "12345" },
  { iso: "PM", name: "St. Pierre & Miquelon", dialCode: "+508", placeholder: "551234" },
  { iso: "SH", name: "St. Helena", dialCode: "+290", placeholder: "12345" },
  { iso: "AC", name: "Ascension Island", dialCode: "+247", placeholder: "12345" },
  { iso: "TA", name: "Tristan da Cunha", dialCode: "+290", placeholder: "12345" },
  { iso: "SJ", name: "Svalbard & Jan Mayen", dialCode: "+47", placeholder: "41234567" },
  { iso: "AX", name: "Åland Islands", dialCode: "+358", placeholder: "401234567" },
  { iso: "GG", name: "Guernsey", dialCode: "+44", placeholder: "7781123456" },
  { iso: "JE", name: "Jersey", dialCode: "+44", placeholder: "7781123456" },
  { iso: "IM", name: "Isle of Man", dialCode: "+44", placeholder: "7781123456" },
  { iso: "GI", name: "Gibraltar", dialCode: "+350", placeholder: "57123456" },
];

export function countryFlag(iso: string): string {
  const letters = iso.toUpperCase().replace(/[^A-Z]/g, "");
  if (letters.length !== 2) return "";
  return [...letters].map((ch) => String.fromCodePoint(127397 + ch.charCodeAt(0))).join("");
}

export function findCountryByDialCode(dialCode: string): PhoneCountry | undefined {
  return COUNTRIES.find((country) => country.dialCode === dialCode);
}

export function findCountryByIso(iso: string): PhoneCountry | undefined {
  const upper = iso.toUpperCase();
  return COUNTRIES.find((country) => country.iso === upper);
}

function trunkPrefixesFor(dialCode: string): readonly string[] {
  return findCountryByDialCode(dialCode)?.trunkPrefixes ?? ["0"];
}

// Strip a pasted international prefix (+234 / 234) and the country's domestic
// trunk prefix(es), returning the national significant number — or null when
// the result cannot be a valid phone number.
export function normalizeNationalPhone(phone: unknown, dialCode: unknown): string | null {
  const digits = typeof phone === "string" ? phone.replace(/\D/g, "") : "";
  if (typeof dialCode !== "string" || !dialCode.startsWith("+")) return null;

  let national = digits;
  const dialDigits = dialCode.slice(1);
  if (dialDigits && national.startsWith(dialDigits) && national.length > dialDigits.length + 6) {
    national = national.slice(dialDigits.length);
  }

  const prefixes = [...trunkPrefixesFor(dialCode)].sort((a, b) => b.length - a.length);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const match = prefixes.find((prefix) => national.startsWith(prefix));
    if (!match) break;
    national = national.slice(match.length);
  }

  if (national.length < 7 || national.length > 15) return null;
  return national;
}

// Best-effort country detection for browsers/local dev where the geo API
// returns null. Uses the IANA timezone first, then the locale region.
const TIMEZONE_COUNTRY: Record<string, string> = {
  "Africa/Abidjan": "CI", "Africa/Accra": "GH", "Africa/Addis_Ababa": "ET",
  "Africa/Algiers": "DZ", "Africa/Asmara": "ER", "Africa/Bamako": "ML",
  "Africa/Bangui": "CF", "Africa/Banjul": "GM", "Africa/Bissau": "GW",
  "Africa/Blantyre": "MW", "Africa/Brazzaville": "CG", "Africa/Bujumbura": "BI",
  "Africa/Cairo": "EG", "Africa/Casablanca": "MA", "Africa/Ceuta": "ES",
  "Africa/Conakry": "GN", "Africa/Dakar": "SN", "Africa/Dar_es_Salaam": "TZ",
  "Africa/Djibouti": "DJ", "Africa/Douala": "CM", "Africa/El_Aaiun": "EH",
  "Africa/Freetown": "SL", "Africa/Gaborone": "BW", "Africa/Harare": "ZW",
  "Africa/Johannesburg": "ZA", "Africa/Juba": "SS", "Africa/Kampala": "UG",
  "Africa/Khartoum": "SD", "Africa/Kigali": "RW", "Africa/Kinshasa": "CD",
  "Africa/Lagos": "NG", "Africa/Libreville": "GA", "Africa/Lome": "TG",
  "Africa/Luanda": "AO", "Africa/Lubumbashi": "CD", "Africa/Lusaka": "ZM",
  "Africa/Malabo": "GQ", "Africa/Maputo": "MZ", "Africa/Maseru": "LS",
  "Africa/Mbabane": "SZ", "Africa/Mogadishu": "SO", "Africa/Monrovia": "LR",
  "Africa/Nairobi": "KE", "Africa/Ndjamena": "TD", "Africa/Niamey": "NE",
  "Africa/Nouakchott": "MR", "Africa/Ouagadougou": "BF", "Africa/Porto-Novo": "BJ",
  "Africa/Sao_Tome": "ST", "Africa/Tripoli": "LY", "Africa/Tunis": "TN",
  "Africa/Windhoek": "NA",
  "America/Adak": "US", "America/Anchorage": "US", "America/Argentina/Buenos_Aires": "AR",
  "America/Asuncion": "PY", "America/Bahia": "BR", "America/Bogota": "CO",
  "America/Caracas": "VE", "America/Chicago": "US", "America/Denver": "US",
  "America/Detroit": "US", "America/Edmonton": "CA", "America/Fortaleza": "BR",
  "America/Glace_Bay": "CA", "America/Goose_Bay": "CA", "America/Grand_Turk": "TC",
  "America/Halifax": "CA", "America/Havana": "CU", "America/Hermosillo": "MX",
  "America/Indianapolis": "US", "America/Jamaica": "JM", "America/Juneau": "US",
  "America/La_Paz": "BO", "America/Lima": "PE", "America/Los_Angeles": "US",
  "America/Managua": "NI", "America/Manaus": "BR", "America/Martinique": "MQ",
  "America/Matamoros": "MX", "America/Mazatlan": "MX", "America/Menominee": "US",
  "America/Mexico_City": "MX", "America/Moncton": "CA", "America/Monterrey": "MX",
  "America/Montevideo": "UY", "America/New_York": "US", "America/Noronha": "BR",
  "America/North_Dakota/Center": "US", "America/North_Dakota/New_Salem": "US",
  "America/Panama": "PA", "America/Phoenix": "US", "America/Port-au-Prince": "HT",
  "America/Porto_Velho": "BR", "America/Puerto_Rico": "PR", "America/Rankin_Inlet": "CA",
  "America/Recife": "BR", "America/Regina": "CA", "America/Rio_Branco": "BR",
  "America/Santiago": "CL", "America/Santo_Domingo": "DO", "America/Sao_Paulo": "BR",
  "America/Scoresbysund": "GL", "America/St_Johns": "CA", "America/Swift_Current": "CA",
  "America/Tegucigalpa": "HN", "America/Thule": "GL", "America/Tijuana": "MX",
  "America/Toronto": "CA", "America/Vancouver": "CA", "America/Whitehorse": "CA",
  "America/Winnipeg": "CA", "America/Yakutat": "US",
  "Asia/Aden": "YE", "Asia/Almaty": "KZ", "Asia/Amman": "JO", "Asia/Anadyr": "RU",
  "Asia/Aqtau": "KZ", "Asia/Aqtobe": "KZ", "Asia/Ashgabat": "TM", "Asia/Atyrau": "KZ",
  "Asia/Baghdad": "IQ", "Asia/Bahrain": "BH", "Asia/Baku": "AZ", "Asia/Bangkok": "TH",
  "Asia/Barnaul": "RU", "Asia/Beirut": "LB", "Asia/Bishkek": "KG", "Asia/Brunei": "BN",
  "Asia/Chita": "RU", "Asia/Choibalsan": "MN", "Asia/Colombo": "LK", "Asia/Damascus": "SY",
  "Asia/Dhaka": "BD", "Asia/Dili": "TL", "Asia/Dubai": "AE", "Asia/Dushanbe": "TJ",
  "Asia/Famagusta": "CY", "Asia/Gaza": "PS", "Asia/Harbin": "CN", "Asia/Hebron": "PS",
  "Asia/Ho_Chi_Minh": "VN", "Asia/Hong_Kong": "HK", "Asia/Hovd": "MN", "Asia/Irkutsk": "RU",
  "Asia/Istanbul": "TR", "Asia/Jakarta": "ID", "Asia/Jayapura": "ID", "Asia/Jerusalem": "IL",
  "Asia/Kabul": "AF", "Asia/Kamchatka": "RU", "Asia/Karachi": "PK", "Asia/Kathmandu": "NP",
  "Asia/Khandyga": "RU", "Asia/Kolkata": "IN", "Asia/Krasnoyarsk": "RU", "Asia/Kuala_Lumpur": "MY",
  "Asia/Kuching": "MY", "Asia/Kuwait": "KW", "Asia/Macau": "MO", "Asia/Magadan": "RU",
  "Asia/Makassar": "ID", "Asia/Manila": "PH", "Asia/Muscat": "OM", "Asia/Nicosia": "CY",
  "Asia/Novokuznetsk": "RU", "Asia/Novosibirsk": "RU", "Asia/Omsk": "RU", "Asia/Oral": "KZ",
  "Asia/Phnom_Penh": "KH", "Asia/Pontianak": "ID", "Asia/Pyongyang": "KP",
  "Asia/Qatar": "QA", "Asia/Qostanay": "KZ", "Asia/Qyzylorda": "KZ", "Asia/Riyadh": "SA",
  "Asia/Sakhalin": "RU", "Asia/Samarkand": "UZ", "Asia/Seoul": "KR", "Asia/Shanghai": "CN",
  "Asia/Singapore": "SG", "Asia/Srednekolymsk": "RU", "Asia/Taipei": "TW", "Asia/Tashkent": "UZ",
  "Asia/Tbilisi": "GE", "Asia/Tehran": "IR", "Asia/Thimphu": "BT", "Asia/Tokyo": "JP",
  "Asia/Tomsk": "RU", "Asia/Ulaanbaatar": "MN", "Asia/Urumqi": "CN", "Asia/Ust-Nera": "RU",
  "Asia/Vientiane": "LA", "Asia/Vladivostok": "RU", "Asia/Yakutsk": "RU", "Asia/Yangon": "MM",
  "Asia/Yekaterinburg": "RU", "Asia/Yerevan": "AM",
  "Atlantic/Azores": "PT", "Atlantic/Canary": "ES", "Atlantic/Cape_Verde": "CV",
  "Atlantic/Faroe": "FO", "Atlantic/Madeira": "PT", "Atlantic/Reykjavik": "IS",
  "Atlantic/South_Georgia": "GS", "Atlantic/Stanley": "FK",
  "Australia/Adelaide": "AU", "Australia/Brisbane": "AU", "Australia/Broken_Hill": "AU",
  "Australia/Darwin": "AU", "Australia/Eucla": "AU", "Australia/Hobart": "AU",
  "Australia/Lindeman": "AU", "Australia/Lord_Howe": "AU", "Australia/Melbourne": "AU",
  "Australia/Perth": "AU", "Australia/Sydney": "AU",
  "Europe/Amsterdam": "NL", "Europe/Andorra": "AD", "Europe/Astrakhan": "RU",
  "Europe/Athens": "GR", "Europe/Belgrade": "RS", "Europe/Berlin": "DE",
  "Europe/Bratislava": "SK", "Europe/Brussels": "BE", "Europe/Bucharest": "RO",
  "Europe/Budapest": "HU", "Europe/Busingen": "DE", "Europe/Chisinau": "MD",
  "Europe/Copenhagen": "DK", "Europe/Dublin": "IE", "Europe/Gibraltar": "GI",
  "Europe/Guernsey": "GB", "Europe/Helsinki": "FI", "Europe/Isle_of_Man": "GB",
  "Europe/Istanbul": "TR", "Europe/Jersey": "GB", "Europe/Kaliningrad": "RU",
  "Europe/Kiev": "UA", "Europe/Kirov": "RU", "Europe/Lisbon": "PT", "Europe/Ljubljana": "SI",
  "Europe/London": "GB", "Europe/Luxembourg": "LU", "Europe/Madrid": "ES",
  "Europe/Malta": "MT", "Europe/Mariehamn": "FI", "Europe/Minsk": "BY",
  "Europe/Monaco": "MC", "Europe/Moscow": "RU", "Europe/Nicosia": "CY",
  "Europe/Oslo": "NO", "Europe/Paris": "FR", "Europe/Podgorica": "ME",
  "Europe/Prague": "CZ", "Europe/Riga": "LV", "Europe/Rome": "IT",
  "Europe/Samara": "RU", "Europe/San_Marino": "SM", "Europe/Sarajevo": "BA",
  "Europe/Saratov": "RU", "Europe/Simferopol": "RU", "Europe/Skopje": "MK",
  "Europe/Sofia": "BG", "Europe/Stockholm": "SE", "Europe/Tallinn": "EE",
  "Europe/Tirane": "AL", "Europe/Ulyanovsk": "RU", "Europe/Uzhgorod": "UA",
  "Europe/Vaduz": "LI", "Europe/Vatican": "VA", "Europe/Vienna": "AT",
  "Europe/Vilnius": "LT", "Europe/Volgograd": "RU", "Europe/Warsaw": "PL",
  "Europe/Zagreb": "HR", "Europe/Zaporozhye": "UA", "Europe/Zurich": "CH",
  "Indian/Antananarivo": "MG", "Indian/Chagos": "IO", "Indian/Christmas": "CX",
  "Indian/Cocos": "CC", "Indian/Comoro": "KM", "Indian/Kerguelen": "TF",
  "Indian/Mahe": "SC", "Indian/Maldives": "MV", "Indian/Mauritius": "MU",
  "Indian/Mayotte": "YT", "Indian/Reunion": "RE",
  "Pacific/Apia": "WS", "Pacific/Auckland": "NZ", "Pacific/Bougainville": "PG",
  "Pacific/Chatham": "NZ", "Pacific/Chuuk": "FM", "Pacific/Easter": "CL",
  "Pacific/Efate": "VU", "Pacific/Fakaofo": "TK", "Pacific/Fiji": "FJ",
  "Pacific/Funafuti": "TV", "Pacific/Galapagos": "EC", "Pacific/Gambier": "PF",
  "Pacific/Guadalcanal": "SB", "Pacific/Guam": "GU", "Pacific/Honolulu": "US",
  "Pacific/Kanton": "KI", "Pacific/Kiritimati": "KI", "Pacific/Kosrae": "FM",
  "Pacific/Kwajalein": "MH", "Pacific/Majuro": "MH", "Pacific/Marquesas": "PF",
  "Pacific/Midway": "UM", "Pacific/Nauru": "NR", "Pacific/Niue": "NU",
  "Pacific/Norfolk": "NF", "Pacific/Noumea": "NC", "Pacific/Pago_Pago": "AS",
  "Pacific/Palau": "PW", "Pacific/Pitcairn": "PN", "Pacific/Pohnpei": "FM",
  "Pacific/Port_Moresby": "PG", "Pacific/Rarotonga": "CK", "Pacific/Saipan": "MP",
  "Pacific/Tahiti": "PF", "Pacific/Tarawa": "KI", "Pacific/Tongatapu": "TO",
  "Pacific/Wake": "UM", "Pacific/Wallis": "WF",
};

export function inferCountryIsoFromClient(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    const fromZone = TIMEZONE_COUNTRY[timeZone];
    if (fromZone && findCountryByIso(fromZone)) return fromZone;

    const locale = typeof navigator !== "undefined" ? navigator.language ?? "" : "";
    const region = new Intl.Locale(locale).region?.toUpperCase() ?? "";
    if (region.length === 2 && findCountryByIso(region)) return region;

    const fallback = locale.match(/[-_]([A-Za-z]{2})\b/)?.[1]?.toUpperCase() ?? "";
    return fallback.length === 2 && findCountryByIso(fallback) ? fallback : null;
  } catch {
    return null;
  }
}
