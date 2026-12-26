import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = { title: "Apna Medical Store", description: "Online pharmacy", manifest: "/manifest.webmanifest", icons: { icon: "/icon.svg" } };
export const viewport: Viewport = { themeColor: "#1d4ed8", width: "device-width", initialScale: 1 };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><Providers>{children}</Providers></body></html>;
}
