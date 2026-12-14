import type { Metadata, Viewport } from "next";
import { Toaster } from "@/components/ui/sonner";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "Business Manager",
  description: "Kunden, Angebote, Rechnungen und Werkstatt für 3D-Druck, Lasergravur und Webdesign",
  appleWebApp: { title: "Business" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();
  const organizationId = session?.user?.organizationId;
  const org = organizationId
    ? await prisma.organization.findUnique({
        where: { id: organizationId },
        select: { themeColor: true, themeMode: true },
      })
    : null;
  const themeColor = org?.themeColor ?? "blue";
  const themeMode = org?.themeMode ?? "SYSTEM";
  const forcedClass = themeMode === "DARK" ? "dark" : themeMode === "LIGHT" ? "light" : "";

  return (
    <html
      lang="de"
      data-theme={themeColor}
      className={`h-full antialiased ${forcedClass}`}
    >
      <head>
        {themeMode === "SYSTEM" && (
          <script
            // Verhindert Flackern: setzt .dark vor dem ersten Paint, falls das OS Dunkelmodus meldet.
            dangerouslySetInnerHTML={{
              __html:
                "try{if(window.matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.classList.add('dark')}}catch(e){}",
            }}
          />
        )}
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
