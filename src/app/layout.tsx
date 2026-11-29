import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ArogyaVani — Ward 7 Clinical Visit Sheet",
  description:
    "Utilitarian voice-first NCD and palliative care clinical chart for Kerala ASHA workers, integrated with Wispr Flow.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("arogyavani.theme.v1")==="dark"){document.documentElement.classList.add("dark")}}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-full bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
        {children}
      </body>
    </html>
  );
}
