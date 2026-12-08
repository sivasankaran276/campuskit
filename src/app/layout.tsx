import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { Providers } from "@/components/Providers";
import { AUTHOR_NAME, LINKEDIN_URL } from "@/lib/siteConfig";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f6f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0d" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL("https://campuskit-gules.vercel.app"),
  title: {
    default: "CampusKit",
    template: "%s · CampusKit",
  },
  description:
    "Privacy-first student & engineering utilities. Zero uploads, offline PWA, 29 local tools.",
  authors: [{ name: AUTHOR_NAME, url: LINKEDIN_URL }],
  creator: AUTHOR_NAME,
  openGraph: {
    type: "website",
    siteName: "CampusKit",
    title: "CampusKit",
    description:
      "Privacy-first student & engineering utilities. Zero uploads.",
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "CampusKit",
    description:
      "Privacy-first student & engineering utilities. Zero uploads.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${jetBrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans selection:bg-accent/15 selection:text-foreground">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
