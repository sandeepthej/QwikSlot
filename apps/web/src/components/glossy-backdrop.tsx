'use client';

interface GlossyBackdropProps {
  imageSrc: string;
}

/**
 * Fixed full-bleed animated glass backdrop for owner, admin, and public pages.
 * Renders behind page content (-z-10) so zero layout structure needs changing.
 */
export function GlossyBackdrop({ imageSrc }: GlossyBackdropProps) {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-slate-100 dark:bg-slate-950">
      <img
        src={imageSrc}
        alt=""
        fetchPriority="high"
        className="h-full w-full scale-[1.02] object-cover object-center brightness-[1.02] contrast-[1.03] saturate-[1.05] transition-[filter] duration-500 dark:brightness-[0.36] dark:contrast-[1.12] dark:saturate-[1.1]"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-white/60 via-white/45 to-white/70 transition-colors duration-500 dark:from-slate-950/70 dark:via-slate-950/55 dark:to-slate-950/80" />
      <div className="ambient-orb absolute -top-24 left-[12%] h-80 w-80 rounded-full bg-teal-300/30 blur-3xl dark:bg-teal-400/20" />
      <div className="ambient-orb-slow absolute -bottom-24 right-[10%] h-80 w-80 rounded-full bg-emerald-300/25 blur-3xl dark:bg-cyan-400/15" />
    </div>
  );
}

