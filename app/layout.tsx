import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import ThemeProvider from "@/components/ThemeProvider";
import AuthProvider from "@/components/AuthProvider";
import { auth } from "@/lib/auth";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  themeColor: "#6366f1",
};

export const metadata: Metadata = {
  title: "Nexify - AI Coding Tutor",
  description:
    "An AI-powered coding tutor that helps developers understand, debug, and improve their code.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Nexify",
  },
};

// Applies the saved theme before first paint (prevents a dark→light flash).
const THEME_SCRIPT = `try{if(localStorage.getItem('nexify-theme')==='light')document.documentElement.classList.remove('dark')}catch(e){}`;

// The service worker is only registered in production builds; in development
// any previously registered worker is removed so it cannot serve stale chunks.
const SW_SCRIPT =
  process.env.NODE_ENV === "production"
    ? `if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js')})}`
    : `if('serviceWorker' in navigator){navigator.serviceWorker.getRegistrations().then(function(r){r.forEach(function(x){x.unregister()})})}`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Passing the session to SessionProvider avoids a client-side session fetch
  // (and a signed-out flash in the navbar) on first load.
  const session = await auth().catch(() => null);

  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <link rel="apple-touch-icon" href="/icons/icon-192.png" />
        <meta name="mobile-web-app-capable" content="yes" />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <AuthProvider session={session}>
          <ThemeProvider>
            <Navbar />
            <main className="pt-16">{children}</main>
          </ThemeProvider>
        </AuthProvider>
        <script dangerouslySetInnerHTML={{ __html: SW_SCRIPT }} />
      </body>
    </html>
  );
}
