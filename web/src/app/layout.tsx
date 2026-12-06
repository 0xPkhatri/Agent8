import type { Metadata } from "next";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "WardVault — Dual-Walled Autonomous DeFi Custody",
  description:
    "Glass-Box Autonomous DeFi Agent Platform combining an air-gapped Isolation Ward (Wall 1), fail-closed Hedera WardVault.sol guardrails (Wall 2), live Blocky402 x402 signals, HCS audit black-box, and Sepolia ENSv2 identity.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="light" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] selection:bg-[var(--status-verified-soft)] selection:text-[var(--text-primary)]">
        {children}
      </body>
    </html>
  );
}
