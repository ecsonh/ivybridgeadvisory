import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Student Portal | IvyBridge Advisory",
  description: "Private admissions workspace",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
