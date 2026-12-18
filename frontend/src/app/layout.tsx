import type { Metadata } from "next";
import { Manrope, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { ThemeProvider } from "@/lib/theme-context";

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-heading",
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://breiva.in"),
  title: {
    default: "Breiva — The AI Operating System for Marketing Agencies",
    template: "%s | Breiva",
  },
  description:
    "From the first client brief to the final delivered campaign, Breiva brings your agency's entire workflow into one intelligent workspace.",
  keywords: [
    "Breiva",
    "AI marketing agency software",
    "social media agency OS",
    "client approval portal",
    "Instagram scheduler for agencies",
    "AI campaign planning",
    "white label client reports",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "Breiva — The AI Operating System for Marketing Agencies",
    description:
      "Manage multiple clients, AI campaign planning, zero-login client approvals, scheduling, and white-label reports in one workspace.",
    url: "https://breiva.in",
    siteName: "Breiva",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Breiva — The AI Operating System for Marketing Agencies",
    description:
      "Manage multiple clients, AI campaign planning, zero-login client approvals, scheduling, and white-label reports in one workspace.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${manrope.variable} ${jetbrainsMono.variable}`}>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SoftwareApplication",
              name: "Breiva",
              applicationCategory: "BusinessApplication",
              operatingSystem: "Web",
              url: "https://breiva.in",
              description:
                "AI operating system for marketing agencies: multi-client workspaces, Mind brand memory, AI campaign planning, client review portals, social scheduling, and analytics.",
            }),
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var isMarketing = window.location.pathname === '/';
                if (isMarketing) {
                  document.documentElement.setAttribute('data-marketing', 'true');
                  document.documentElement.classList.remove('dark');
                  document.documentElement.classList.add('light');
                  document.documentElement.style.colorScheme = 'light';
                } else {
                  document.documentElement.removeAttribute('data-marketing');
                  var theme = localStorage.getItem('agencyos-theme') || 'light';
                  if (theme === 'dark') {
                    document.documentElement.classList.add('dark');
                    document.documentElement.classList.remove('light');
                    document.documentElement.style.colorScheme = 'dark';
                  } else {
                    document.documentElement.classList.remove('dark');
                    document.documentElement.classList.add('light');
                    document.documentElement.style.colorScheme = 'light';
                  }
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="font-sans antialiased bg-background text-foreground transition-colors duration-150 selection:bg-neutral-500/20">
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
