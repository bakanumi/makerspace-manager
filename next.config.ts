import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // XSD-Prüfung der E-Rechnung lädt WebAssembly und Schema-Dateien aus node_modules
  serverExternalPackages: ["@stackforge-eu/factur-x", "libxml2-wasm"],
  // Schriften der PDFs werden erst zur Laufzeit über den Pfad geladen
  outputFileTracingIncludes: {
    "/*": ["./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans*.ttf"],
  },
  experimental: {
    // Eingangsrechnungen werden per Server Action hochgeladen (Standard wäre 1 MB)
    serverActions: { bodySizeLimit: "12mb" },
  },
};

export default nextConfig;
