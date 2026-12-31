import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Providers from "./providers";
import PullToRefresh from "@/components/PullToRefresh";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RTR NETWORK",
  description: "A secure mobile-first cloud mining dashboard.",
  metadataBase: new URL("https://rtrnetwork.com"),
  manifest: "/manifest.json",
  icons: { icon: "/logo.png", shortcut: "/logo.png", apple: "/logo.png" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <link rel="icon" href="/logo.png" />
        <link rel="preconnect" href="https://challenges.cloudflare.com" />
        <link rel="dns-prefetch" href="https://challenges.cloudflare.com" />
        <meta name="rtr-build" content={process.env.NEXT_PUBLIC_BUILD_TIMESTAMP} />
      </head>
      <body className="min-h-full flex flex-col">
        <div id="app-root">
          <Providers>
            <PullToRefresh>{children}</PullToRefresh>
          </Providers>
        </div>
      </body>
    </html>
  );
}
