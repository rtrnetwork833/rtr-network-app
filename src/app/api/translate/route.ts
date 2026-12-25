import { NextResponse } from "next/server";
import { LANGUAGE_OPTIONS, type LanguageOption } from "@/lib/languages";
import { isTranslationText } from "@/lib/translation-strings";

const memoryCache = new Map<string, string>();
const MAX_BATCH_SIZE = 20;

type TranslationResponse = {
  responseStatus?: number;
  responseData?: { translatedText?: string };
};

function protectRtrBrand(text: string) {
  const protectedTerms: string[] = [];
  const protectedText = text.replace(
    /\b(?:RTR\s+NETWORK|RTR|Cloudflare|Supabase|Base|Solana|Ethereum|USDC|EVM|Hyperliquid|Arbitrum)\b/gi,
    (term) => {
      const token = `XQ${protectedTerms.length}QX`;
      protectedTerms.push(term);
      return token;
    },
  );
  return {
    text: protectedText,
    restore(translated: string) {
      return translated.replace(/XQ(\d+)QX/gi, (token, index: string) => {
        return protectedTerms[Number(index)] ?? token;
      });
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

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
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
  if (!language || language.value === "English") {
    return NextResponse.json({ error: "Choose a supported non-English language." }, { status: 400 });
  }
  if (
    body.texts.length === 0 ||
    body.texts.length > MAX_BATCH_SIZE ||
    body.texts.some((text) => typeof text !== "string" || !isTranslationText(text))
  ) {
    return NextResponse.json({ error: "The request contains unsupported UI labels." }, { status: 400 });
  }

  const languageCode = language.locale ?? language.code;
  const translations: Record<string, string> = {};
  let failedCount = 0;
  for (let index = 0; index < body.texts.length; index += 5) {
    const batch = body.texts.slice(index, index + 5) as string[];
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

  if (Object.keys(translations).length === 0) {
    return NextResponse.json(
      { error: "Unable to translate interface labels right now. Please try again later." },
      { status: 502 },
    );
  }

  return NextResponse.json({ translations, failedCount });
}
