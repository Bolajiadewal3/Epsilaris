import React from "react";
import { FiExternalLink } from "react-icons/fi";
import { TbLayoutBoard } from "react-icons/tb";

const PLAYBOOK_URL = "https://playbook.aremu.art";

/**
 * Renders the Playbook showcase frame and external launch card.
 * @returns {React.ReactElement}
 */
export default function PlaybookView() {
  return (
    <div className="flex flex-col h-full justify-between py-1 md:py-0 overflow-hidden">
      {/* Header */}
      <div className="shrink-0 mb-2">
        <p className="text-[9px] md:text-xs tracking-[0.25em] text-white/50 uppercase mb-0.5">
          SYSTEMS & SPORTS TECH — INTERACTIVE APPLICATION
        </p>
        <h2 className="text-base md:text-4xl font-bold tracking-tight">
          PLAYBOOK STUDIO
        </h2>
      </div>

      {/* Center Launch Card */}
      <div className="my-auto flex items-center justify-center py-2 min-h-0">
        <a
          href={PLAYBOOK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="group w-full max-w-2xl bg-[#14151a]/90 border border-white/15 hover:border-yellow-400/70 p-6 md:p-10 transition-all duration-300 flex flex-col justify-between gap-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2">
              <span className="inline-block text-[10px] font-mono tracking-[0.25em] text-yellow-400 uppercase">
                [ EXTERNAL APPLICATION // LIVE ]
              </span>
              <h3 className="text-xl md:text-3xl font-bold tracking-tight text-white group-hover:text-yellow-400 transition-colors">
                playbook.aremu.art
              </h3>
            </div>
            <div className="w-10 h-10 md:w-12 md:h-12 border border-white/15 group-hover:border-yellow-400/60 bg-[#0a0a0c] flex items-center justify-center shrink-0 transition-colors">
              <TbLayoutBoard className="w-5 h-5 text-white/70 group-hover:text-yellow-400 transition-colors" />
            </div>
          </div>

          <p className="text-xs md:text-sm font-mono text-white/65 leading-relaxed">
            Interactive American football playbook builder with custom play-call
            aliases, RPO defender reads, progression simulations, defensive
            coverages, and animated exports.
          </p>

          <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-4">
            <span className="text-[10px] md:text-xs font-mono tracking-[0.2em] text-white/45 uppercase">
              OPENS IN NEW TAB
            </span>
            <span className="inline-flex items-center gap-2 px-4 py-2 bg-white text-black group-hover:bg-yellow-400 font-bold text-[10px] md:text-xs tracking-[0.2em] uppercase transition-colors">
              <span>LAUNCH PLAYBOOK</span>
              <FiExternalLink className="w-3.5 h-3.5" />
            </span>
          </div>
        </a>
      </div>

      {/* Bottom Status Bar */}
      <div className="w-full h-10 md:h-12 bg-[#14151a] border border-white/10 px-4 md:px-6 flex items-center justify-between text-[10px] md:text-xs shrink-0">
        <span className="tracking-widest text-white/60 uppercase truncate">
          HOSTED AT PLAYBOOK.AREMU.ART
        </span>
        <a
          href={PLAYBOOK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="tracking-widest text-yellow-400 hover:underline font-mono shrink-0"
        >
          OPEN DIRECT ↗
        </a>
      </div>
    </div>
  );
}
