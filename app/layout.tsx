import type { Metadata } from "next";
import "./tailwind.css";
import "./globals.css";
import "./button-enhancements.css";
import "./dashboard-enhancements.css";
import "./live-learning-enhancements.css";
import PWARegister from "./pwa-register";

export const metadata: Metadata = {
  title: "MICAN SCHOOLS CONNECT",
  description:
    "One Network. Many Schools. One Connected Future. A global education platform by MICAN Technologies.",
  manifest: "/manifest.webmanifest",
  applicationName: "MICAN SCHOOLS CONNECT",
  appleWebApp: {
    capable: true,
    title: "MICAN SCHOOLS",
    statusBarStyle: "default",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <PWARegister />
        {children}
      </body>
    </html>
  );
}