import { normalizeNationalPhone } from "./countries";

export const PHONE_COUNTRY_CODES = [
  ["Nigeria", "+234"],
  ["United States", "+1"],
  ["Canada", "+1"],
  ["United Kingdom", "+44"],
  ["Ireland", "+353"],
  ["Australia", "+61"],
  ["New Zealand", "+64"],
  ["South Africa", "+27"],
  ["Ghana", "+233"],
  ["Kenya", "+254"],
  ["Uganda", "+256"],
  ["Tanzania", "+255"],
  ["Rwanda", "+250"],
  ["Egypt", "+20"],
  ["Morocco", "+212"],
  ["Algeria", "+213"],
  ["Ethiopia", "+251"],
  ["Cameroon", "+237"],
  ["Senegal", "+221"],
  ["Ivory Coast", "+225"],
  ["India", "+91"],
  ["Pakistan", "+92"],
  ["Bangladesh", "+880"],
  ["Sri Lanka", "+94"],
  ["China", "+86"],
  ["Hong Kong", "+852"],
  ["Japan", "+81"],
  ["South Korea", "+82"],
  ["Indonesia", "+62"],
  ["Malaysia", "+60"],
  ["Singapore", "+65"],
  ["Philippines", "+63"],
  ["Thailand", "+66"],
  ["Vietnam", "+84"],
  ["United Arab Emirates", "+971"],
  ["Saudi Arabia", "+966"],
  ["Israel", "+972"],
  ["Turkey", "+90"],
  ["Russia", "+7"],
  ["Ukraine", "+380"],
  ["France", "+33"],
  ["Germany", "+49"],
  ["Spain", "+34"],
  ["Italy", "+39"],
  ["Netherlands", "+31"],
  ["Belgium", "+32"],
  ["Switzerland", "+41"],
  ["Austria", "+43"],
  ["Sweden", "+46"],
  ["Norway", "+47"],
  ["Denmark", "+45"],
  ["Finland", "+358"],
  ["Poland", "+48"],
  ["Portugal", "+351"],
  ["Greece", "+30"],
  ["Romania", "+40"],
  ["Czechia", "+420"],
  ["Hungary", "+36"],
  ["Brazil", "+55"],
  ["Mexico", "+52"],
  ["Argentina", "+54"],
  ["Chile", "+56"],
  ["Colombia", "+57"],
  ["Peru", "+51"],
  ["Venezuela", "+58"],
  ["Jamaica", "+1"],
  ["Puerto Rico", "+1"],
  ["Iceland", "+354"],
  ["Qatar", "+974"],
  ["Kuwait", "+965"],
  ["Oman", "+968"],
  ["Bahrain", "+973"],
  ["Nepal", "+977"],
  ["Afghanistan", "+93"],
  ["Iran", "+98"],
  ["Iraq", "+964"],
  ["Cambodia", "+855"],
  ["Myanmar", "+95"],
  ["Laos", "+856"],
  ["Taiwan", "+886"],
  ["Kazakhstan", "+7"],
  ["Uzbekistan", "+998"],
  ["Georgia", "+995"],
  ["Armenia", "+374"],
  ["Azerbaijan", "+994"],
] as const;

export type PhoneCountryCode = (typeof PHONE_COUNTRY_CODES)[number][1];

export function normalizePhoneNumber(phone: unknown, countryCode: unknown) {
  const normalizedCountryCode =
    typeof countryCode === "string" && /^\+\d{1,4}$/.test(countryCode)
      ? countryCode
      : "";

  if (!normalizedCountryCode) return null;

  const nationalNumber = normalizeNationalPhone(phone, normalizedCountryCode);
  if (!nationalNumber) return null;

  return {
    phoneE164: `${normalizedCountryCode}${nationalNumber}`,
    rtrAccountNumber: nationalNumber,
  };
}
