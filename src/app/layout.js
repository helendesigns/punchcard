import localFont from "next/font/local";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const fontHandwriting = localFont({
  src: "../../public/Handwriting-Regular.otf",
  variable: "--font-handwriting",
  display: "swap",
});

const fontEriSerif = localFont({
  src: "../../public/Eri Ultra Light Serif.ttf",
  variable: "--font-eri-serif",
  display: "swap",
  weight: "200",
});

const fontBristol = localFont({
  src: "../../public/Bristol.otf",
  display: "swap",
  variable: "--font-bristol",
});

export const metadata = {
  title: "Punch card",
  description: "Daily punch card",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${fontHandwriting.variable} ${fontEriSerif.variable} ${fontBristol.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
