import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fairway AI — Golf Swing Lab",
  description: "Analyze a golf swing on your device: pose overlays, editable checkpoints, side-by-side video comparison and transparent 2D measurements.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
