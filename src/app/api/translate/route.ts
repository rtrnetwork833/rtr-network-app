import { NextResponse } from "next/server";
import { LANGUAGE_OPTIONS, type LanguageOption } from "@/lib/languages";
import { isTranslationText } from "@/lib/translation-strings";

const memoryCache = new Map<string, string>();
const requestLimits = new Map<string, { startedAt: number; count: number }>();
const MAX_BATCH_SIZE = 20;
const MAX_REQUESTS_PER_MINUTE = 30;

type TranslationResponse = {
  responseStatus?: number;
  responseData?: { translatedText?: string };
};

type GoogleTranslationResponse = {
  data?: { translations?: Array<{ translatedText?: string }> };
};

function protectRtrBrand(text: string) {
  const protectedTerms: string[] = [];
  const protectedText = text.replace(
    /\b(?:RTR\s+NETWORK|RTR|Cloudflare|Supabase|Base|Solana|SOLANA|Ethereum|USDC|USD|EVM|2FA|PINs?|Hyperliquid|Arbitrum)\b/gi,
    (term) => {
      const token = `XQ${protectedTerms.length}QX`;
      protectedTerms.push(term);
      return token;
    },
  );
  return {
    text: protectedText,
    restore(translated: string) {
      let restoredCount = 0;
      const restored = translated.replace(/XQ(\d+)QX/gi, (token, index: string) => {
        restoredCount += 1;
        return protectedTerms[Number(index)] ?? token;
      });
      if (restoredCount !== protectedTerms.length) {
        throw new Error("Translation provider changed a protected brand token.");
      }
      return restored;
    },
  };
}

async function translateText(text: string, languageCode: string) {
  const cacheKey = `${languageCode}:${text}`;
  const cached = memoryCache.get(cacheKey);
  if (cached) return cached;

  const protectedText = protectRtrBrand(text);
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", protectedText.text);
  url.searchParams.set("langpair", `en|${languageCode}`);

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`Translation provider returned HTTP ${response.status}.`);
  }

  const result = await response.json() as TranslationResponse;
  const translatedText = result.responseData?.translatedText;
  if (result.responseStatus !== 200 || typeof translatedText !== "string" || !translatedText.trim()) {
    throw new Error("Translation provider did not return a translated label.");
  }

  const restoredText = protectedText.restore(translatedText);
  memoryCache.set(cacheKey, restoredText);
  if (memoryCache.size > 2000) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  return restoredText;
}

async function translateWithGoogle(texts: string[], languageCode: string) {
  const apiKey = process.env.GOOGLE_TRANSLATE_API_KEY;
  if (!apiKey) throw new Error("GOOGLE_TRANSLATE_API_KEY is not configured.");

  const translated = new Map<string, string>();
  const missingTexts = texts.filter((text) => {
    const cached = memoryCache.get(`${languageCode}:${text}`);
    if (cached) translated.set(text, cached);
    return !cached;
  });
  if (!missingTexts.length) return translated;

  const protectedTexts = missingTexts.map((text) => protectRtrBrand(text));
  const url = new URL("https://translation.googleapis.com/language/translate/v2");
  url.searchParams.set("key", apiKey);
  const response = await fetch(url, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      q: protectedTexts.map(({ text }) => text),
      source: "en",
      target: languageCode,
      format: "text",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`Google Cloud Translation returned HTTP ${response.status}.`);
  }

  const result = await response.json() as GoogleTranslationResponse;
  const translations = result.data?.translations;
  if (!translations || translations.length !== missingTexts.length) {
    throw new Error("Google Cloud Translation returned an incomplete batch.");
  }

  for (const [index, item] of translations.entries()) {
    if (typeof item.translatedText !== "string" || !item.translatedText.trim()) {
      throw new Error("Google Cloud Translation returned an empty label.");
    }
    const restoredText = protectedTexts[index].restore(item.translatedText);
    memoryCache.set(`${languageCode}:${missingTexts[index]}`, restoredText);
    translated.set(missingTexts[index], restoredText);
  }
  return translated;
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  if (process.env.GOOGLE_TRANSLATE_API_KEY && !origin) {
    return NextResponse.json({ error: "A same-origin request is required." }, { status: 403 });
  }

  let body: { language?: unknown; texts?: unknown };
  try {
    body = await request.json() as { language?: unknown; texts?: unknown };
  } catch {
    return NextResponse.json({ error: "Provide a valid translation request." }, { status: 400 });
  }

  if (typeof body.language !== "string" || !Array.isArray(body.texts)) {
    return NextResponse.json({ error: "Choose a language and provide UI labels." }, { status: 400 });
  }
  const language: LanguageOption | undefined = LANGUAGE_OPTIONS.find((option) => option.value === body.language);
  const languageCode = language?.locale ?? language?.code;
  if (!language || !languageCode || languageCode.split("-")[0].toLowerCase() === "en") {
    return NextResponse.json({ error: "Choose a supported non-English language." }, { status: 400 });
  }
  if (
    body.texts.length === 0 ||
    body.texts.length > MAX_BATCH_SIZE ||
    body.texts.some((text) => typeof text !== "string" || !isTranslationText(text))
  ) {
    return NextResponse.json({ error: "The request contains unsupported UI labels." }, { status: 400 });
  }

  const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const requestLimit = requestLimits.get(clientIp);
  if (requestLimit && now - requestLimit.startedAt < 60_000) {
    if (requestLimit.count >= MAX_REQUESTS_PER_MINUTE) {
      return NextResponse.json({ error: "Translation request limit reached. Try again shortly." }, { status: 429 });
    }
    requestLimit.count += 1;
  } else {
    requestLimits.set(clientIp, { startedAt: now, count: 1 });
  }
  if (requestLimits.size > 1000) {
    for (const [ip, window] of requestLimits) {
      if (now - window.startedAt >= 60_000) requestLimits.delete(ip);
    }
  }

  const translations: Record<string, string> = {};
  let failedCount = 0;
  const texts = Array.from(new Set(body.texts as string[]));
  if (process.env.GOOGLE_TRANSLATE_API_KEY) {
    for (let index = 0; index < texts.length; index += MAX_BATCH_SIZE) {
      const batch = texts.slice(index, index + MAX_BATCH_SIZE);
      const missingTexts: string[] = [];
      for (const text of batch) {
        const cached = memoryCache.get(`${languageCode}:${text}`);
        if (cached) translations[text] = cached;
        else missingTexts.push(text);
      }
      if (!missingTexts.length) continue;
      try {
        const results = await translateWithGoogle(missingTexts, languageCode);
        for (const [source, translated] of results) translations[source] = translated;
      } catch (error) {
        failedCount += missingTexts.length;
        console.error("Google Cloud UI translation batch failed:", error);
      }
    }
  } else {
    for (let index = 0; index < texts.length; index += 5) {
      const batch = texts.slice(index, index + 5);
      const results = await Promise.all(batch.map(async (text) => {
        try {
          return [text, await translateText(text, languageCode)] as const;
        } catch (error) {
          failedCount += 1;
          console.error("Unable to translate an approved UI label:", error);
          return [text, null] as const;
        }
      }));
      for (const [source, translated] of results) {
        if (translated) translations[source] = translated;
      }
    }
  }

  if (Object.keys(translations).length === 0) {
    return NextResponse.json(
      { error: "Unable to translate interface labels right now. Please try again later." },
      { status: 502 },
    );
  }

  return NextResponse.json({ translations, failedCount });
}
