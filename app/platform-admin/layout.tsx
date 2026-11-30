import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "MICAN Admin",
  description: "Private administration app for MICAN Schools Connect.",
  applicationName: "MICAN Admin",
  manifest: "/admin.webmanifest",
  appleWebApp: {
    capable: true,
    title: "MICAN Admin",
    statusBarStyle: "black-translucent",
  },
};

export default function PlatformAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}