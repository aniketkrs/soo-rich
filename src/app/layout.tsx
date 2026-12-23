import type { Metadata } from "next";
import "./globals.css";
import "./sides.css";
export const metadata: Metadata = {
  title: "Soo Rich · Sleep Intent Engine",
  description:
    "Take the 60-second sleep check. Watch what happens next. From first sleep score to the fourth night — powered by transparent rules, careful AI, and human approval.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="dark"
    >
      <body className="font-sans antialiased text-[#FFF6E7] bg-[#0C0A21] min-h-screen flex flex-col">
        {children}
      </body>
    </html>
  );
}
