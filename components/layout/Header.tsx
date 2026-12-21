"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { GlitchImage } from "@/components/retro/GlitchImage";
import { TypewriterText } from "@/components/retro/TypewriterText";
import { CVDownloadButton } from "@/components/shared/CVDownloadButton";
import { NoSSR } from "@/components/shared/NoSSR";
import { ThemeToggle } from "@/components/shared/ThemeToggle";
import type { Profile } from "@/lib/i18n/content-loader";

const RadioIcon = dynamic(
  () => import("@/components/shared/RadioIcon").then((m) => m.RadioIcon),
  { ssr: false },
);

/* the animated radio icon pulls in lottie-web (~300 KB), so it waits for
   the visitor's first interaction instead of competing with the first paint */
function LazyRadioIcon() {
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    const events = [
      "pointermove",
      "pointerdown",
      "touchstart",
      "keydown",
      "scroll",
    ];
    const go = () => setWanted(true);
    for (const e of events)
      window.addEventListener(e, go, { once: true, passive: true });
    return () => {
      for (const e of events) window.removeEventListener(e, go);
    };
  }, []);
  if (wanted) return <RadioIcon size={24} />;
  return <span aria-hidden="true" className="inline-block h-6 w-6" />;
}

interface HeaderProps {
  profile: Profile;
  translations: {
    downloadCV: string;
  };
  language?: string;
}

export function Header({
  profile: profileData,
  translations,
  language,
}: HeaderProps) {
  const { name, position, about, company, cv, imageUrl, callsign } =
    profileData.personalInfo;

  return (
    <header className="relative overflow-hidden">
      {/* Subtle accent glow at the top of the hero */}
      <div className="absolute inset-0 bg-gradient-to-b from-accent/5 to-transparent dark:from-accent/10 dark:to-transparent" />

      {/* Content */}
      <div className="relative container mx-auto px-4 md:px-6 py-4 md:py-8">
        {/* Top bar: compact retro panel, square pixel corners */}
        <div className="flex justify-end items-center gap-2 mb-6 md:mb-8">
          <div className="flex items-center gap-1 glass-subtle px-1.5 py-1">
            <ThemeToggle />
            <div className="w-0.5 h-5 bg-border" />
            <LanguageSwitcher />
          </div>
        </div>

        {/* Main content */}
        <div className="grid md:grid-cols-2 gap-8 items-center">
          <div className="space-y-5 min-w-0">
            <h1 className="text-4xl md:text-6xl font-bold text-foreground">
              <NoSSR fallback={name}>
                <TypewriterText text={name} speed={90} />
              </NoSSR>
            </h1>
            {callsign && (
              <div className="inline-flex items-center gap-2 text-lg md:text-xl text-muted-foreground font-mono glass-subtle px-4 py-2">
                <LazyRadioIcon />
                {callsign}
              </div>
            )}
            {/* text-lg on mobile: long localized titles (e.g. German
                "Softwareentwickler") must fit without hyphenating —
                names/titles only ever break at spaces */}
            <h2 className="text-lg md:text-3xl font-semibold text-foreground">
              {position}
              {company && company.trim() !== "" && (
                <span className="text-sm md:text-2xl text-muted-foreground">
                  {" "}
                  @{company}
                </span>
              )}
            </h2>
            <p
              data-nosnippet
              className="text-lg md:text-xl text-muted-foreground leading-relaxed"
            >
              {about}
            </p>
            {cv?.url && cv?.fileName && (
              <div data-nosnippet>
                <CVDownloadButton
                  url={cv.url}
                  fileName={cv.fileName}
                  label={translations.downloadCV}
                  language={language}
                  className="mt-4"
                />
              </div>
            )}
          </div>
          <div className="flex justify-center">
            {/* Profile photo in a solid retro frame; hover distorts it like
                a magnet held near a CRT screen */}
            <div className="relative">
              <div className="relative w-[280px] h-[280px] md:w-[320px] md:h-[320px] overflow-hidden glass">
                <GlitchImage
                  src={imageUrl}
                  alt={`${name} - ${position} profile photo`}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
