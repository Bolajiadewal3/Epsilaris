import React, { useState, useEffect, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import { Environment, OrbitControls } from "@react-three/drei";
import ZineBook3D, {
  getStepView,
  getMaxStep,
} from "../components/three/ZineBook3D";
import {
  renderPdfPagesToTextures,
  disposeZinePages,
} from "../utils/pdfToTextures";

import { INITIAL_ZINES } from "../data/zines";

const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB

export default function ZinesView({ mouse }) {
  const [zines, setZines] = useState(INITIAL_ZINES);
  const [activeMeta, setActiveMeta] = useState(null);
  const [pages, setPages] = useState([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [copiedShare, setCopiedShare] = useState(false);
  const [dimPaper, setDimPaper] = useState(true);
  const [isRecordingClip, setIsRecordingClip] = useState(false);

  const [isSuperTall, setIsSuperTall] = useState(false);
  const [manualSinglePage, setManualSinglePage] = useState(null);

  const fileInputRef = useRef(null);
  const pagesRef = useRef([]);
  pagesRef.current = pages;

  const stageRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const captureStreamRef = useRef(null);
  const recordTimerRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const recordingErroredRef = useRef(false);

  useEffect(() => {
    const updateViewportMode = () => {
      try {
        const ratio = window.innerHeight / Math.max(1, window.innerWidth);
        setIsSuperTall(ratio > 1.25);
      } catch {
        setIsSuperTall(false);
      }
    };
    updateViewportMode();
    window.addEventListener("resize", updateViewportMode);
    window.addEventListener("orientationchange", updateViewportMode);
    return () => {
      window.removeEventListener("resize", updateViewportMode);
      window.removeEventListener("orientationchange", updateViewportMode);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) {
        clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      recordingErroredRef.current = true;
      try {
        if (
          mediaRecorderRef.current &&
          mediaRecorderRef.current.state !== "inactive"
        ) {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // Ignore teardown errors on unmount
      }
      if (captureStreamRef.current) {
        captureStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // Ignore track stop error on unmount
          }
        });
        captureStreamRef.current = null;
      }
      recordedChunksRef.current = [];
      disposeZinePages(pagesRef.current);
    };
  }, []);

  const singlePageMode =
    manualSinglePage !== null ? manualSinglePage : isSuperTall;

  const maxStep = getMaxStep(pages.length, singlePageMode);
  const stepView = getStepView(currentStep, pages.length, singlePageMode);

  useEffect(() => {
    if (currentStep > maxStep) {
      setCurrentStep(Math.max(0, maxStep));
    }
  }, [maxStep, currentStep]);

  const cleanupStreamTracks = () => {
    if (captureStreamRef.current) {
      captureStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track cleanup error
        }
      });
      captureStreamRef.current = null;
    }
  };

  const pickSupportedMimeType = () => {
    if (
      typeof MediaRecorder === "undefined" ||
      typeof MediaRecorder.isTypeSupported !== "function"
    ) {
      return "";
    }
    const candidates = [
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
      "video/mp4",
    ];
    for (const type of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(type)) return type;
      } catch {
        // Continue to next candidate
      }
    }
    return "";
  };

  const stopClipRecording = (messageOnError = "") => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }

    if (messageOnError) {
      recordingErroredRef.current = true;
      setUploadError(messageOnError);
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        cleanupStreamTracks();
        recordedChunksRef.current = [];
        setIsRecordingClip(false);
        if (!messageOnError) {
          setUploadError("Clip recording stopped unexpectedly.");
        }
      }
    } else {
      cleanupStreamTracks();
      recordedChunksRef.current = [];
      setIsRecordingClip(false);
    }
  };

  const handleRecordFlipClip = () => {
    if (isRecordingClip) {
      stopClipRecording();
      return;
    }

    setUploadError("");
    recordingErroredRef.current = false;

    const canvas = stageRef.current?.querySelector("canvas");
    if (!canvas || typeof canvas.captureStream !== "function") {
      setUploadError("Could not access the 3D canvas stream for recording.");
      return;
    }

    if (typeof MediaRecorder === "undefined") {
      setUploadError("Clip recording is not supported in this browser.");
      return;
    }

    let stream;
    try {
      stream = canvas.captureStream(30);
      if (!stream || stream.getVideoTracks().length === 0) {
        setUploadError("Unable to start a video track from the 3D canvas.");
        return;
      }
    } catch {
      setUploadError("Failed to capture the 3D canvas stream.");
      return;
    }

    captureStreamRef.current = stream;
    recordedChunksRef.current = [];

    const mimeType = pickSupportedMimeType();
    let recorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
    } catch {
      cleanupStreamTracks();
      setUploadError("Canvas clip recording isn't supported in this browser.");
      return;
    }

    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      try {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      } catch {
        stopClipRecording(
          "Lost recorded video data (possibly due to low browser memory).",
        );
      }
    };

    recorder.onerror = () => {
      stopClipRecording(
        "Recording failed mid-capture. Try a shorter zine or free up memory.",
      );
    };

    recorder.onstop = () => {
      if (recordTimerRef.current) {
        clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      cleanupStreamTracks();

      const chunks = recordedChunksRef.current;
      recordedChunksRef.current = [];
      setIsRecordingClip(false);

      if (recordingErroredRef.current || !chunks || chunks.length === 0) {
        return;
      }

      try {
        const type = recorder.mimeType || "video/webm";
        const blob = new Blob(chunks, { type });
        if (blob.size > 0) {
          const ext = type.includes("mp4") ? "mp4" : "webm";
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${(activeMeta?.title || "zine")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")}-flip.${ext}`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 2500);
        } else {
          setUploadError("Recorded clip was empty and could not be saved.");
        }
      } catch {
        setUploadError(
          "Could not assemble or download the recorded clip due to memory limits.",
        );
      }
    };

    const stepsToVisit = [];
    const totalSteps = maxStep + 1;
    const sampleCount = Math.min(totalSteps, 7);
    for (let i = 0; i < sampleCount; i++) {
      const idx =
        sampleCount === 1 ? 0 : Math.round((i * maxStep) / (sampleCount - 1));
      if (!stepsToVisit.includes(idx)) stepsToVisit.push(idx);
    }

    try {
      setCurrentStep(stepsToVisit[0] ?? 0);
      setIsRecordingClip(true);
      recorder.start(500);
    } catch {
      stopClipRecording(
        "Could not start recording. Close heavy tabs or try again.",
      );
      return;
    }

    let pointer = 1;
    recordTimerRef.current = setInterval(() => {
      if (pointer >= stepsToVisit.length) {
        stopClipRecording();
        return;
      }
      setCurrentStep(stepsToVisit[pointer]);
      pointer += 1;
    }, 1100);
  };

  const handleOpenZine = async (zineSource, meta) => {
    stopClipRecording();
    setUploadError("");
    setCopiedShare(false);

    if (!zineSource) {
      setUploadError("This zine entry does not have a readable PDF source.");
      return;
    }

    setIsLoadingPdf(true);
    setLoadProgress(0);

    try {
      disposeZinePages(pagesRef.current);
      setPages([]);

      const renderedPages = await renderPdfPagesToTextures(zineSource, (pct) =>
        setLoadProgress(pct),
      );

      if (!Array.isArray(renderedPages) || renderedPages.length === 0) {
        setUploadError("No pages could be rendered from that PDF.");
        return;
      }

      setPages(renderedPages);
      setCurrentStep(0);
      setActiveMeta({
        id: meta?.id || null,
        title: meta?.title || "UNTITLED ZINE",
        year: meta?.year || "2026",
        notes: meta?.notes || "Interactive 3D proof & publication preview.",
        specs: meta?.specs || `A5 EDITION // ${renderedPages.length} PAGES`,
        totalPages: renderedPages.length,
        isLocal: Boolean(meta?.buffer),
      });
    } catch (err) {
      console.error("PDF render error:", err);
      setUploadError(
        "Unable to load PDF. Check that the file is a valid, unencrypted PDF and try again.",
      );
    } finally {
      setIsLoadingPdf(false);
    }
  };

  const handleFileUpload = async (file) => {
    setUploadError("");
    if (!file) return;

    const isPdf =
      file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
    if (!isPdf) {
      setUploadError(
        "Only PDF files (.pdf) can be uploaded to the zine viewer.",
      );
      return;
    }

    if (file.size === 0) {
      setUploadError("That PDF file is empty (0 bytes).");
      return;
    }

    if (file.size > MAX_PDF_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      setUploadError(
        `This PDF is ${sizeMb} MB — please keep uploads at or under 15 MB.`,
      );
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const cleanTitle =
        (file.name || "UNTITLED ZINE").replace(/\.pdf$/i, "").toUpperCase() ||
        "UNTITLED ZINE";

      const entry = {
        id: `upload-${Date.now()}`,
        title: cleanTitle,
        year: "LOCAL",
        pages: "PDF",
        buffer,
        specs: "LOCAL SESSION ONLY // NOT SAVED TO SERVER",
        notes:
          "Uploaded directly in your browser session. Closing or refreshing the tab clears this proof.",
      };

      setZines((prev) => [entry, ...prev]);
      await handleOpenZine(buffer, entry);
    } catch (err) {
      console.error("File read error:", err);
      setUploadError(
        "Could not read the file into memory. Try a smaller PDF or close unused tabs.",
      );
    }
  };

  const handleCopyShareLink = async () => {
    if (!activeMeta) return;
    setUploadError("");

    let shareUrl = window.location.href;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("page", "zines");
      shareUrl = url.toString();
    } catch {
      // Fallback to raw window.location.href
    }

    const shareText = activeMeta.isLocal
      ? `Previewing "${activeMeta.title}" (${activeMeta.totalPages} pp) in the 3D Zine Viewer on aremu.art — ${shareUrl}`
      : `Reading "${activeMeta.title}" on aremu.art — ${shareUrl}`;

    try {
      if (
        !navigator.clipboard ||
        typeof navigator.clipboard.writeText !== "function"
      ) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(shareText);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      setUploadError(
        "Could not copy automatically — copy the URL directly from your browser bar.",
      );
    }
  };

  const handleBackToArchive = () => {
    stopClipRecording();
    disposeZinePages(pagesRef.current);
    setPages([]);
    setActiveMeta(null);
    setCurrentStep(0);
    setManualSinglePage(null);
    setCopiedShare(false);
    setUploadError("");
  };

  useEffect(() => {
    if (!activeMeta) return;
    const onKeyDown = (e) => {
      if (e.key === "ArrowRight") {
        setCurrentStep((s) => Math.min(s + 1, maxStep));
      } else if (e.key === "ArrowLeft") {
        setCurrentStep((s) => Math.max(s - 1, 0));
      } else if (e.key === "Home") {
        setCurrentStep(0);
      } else if (e.key === "Escape") {
        handleBackToArchive();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeMeta, maxStep]);

  if (activeMeta) {
    return (
      <div className="w-full h-full flex flex-col justify-between overflow-hidden">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 shrink-0 pb-1 flex-wrap">
          <button
            onClick={handleBackToArchive}
            className="text-[10px] md:text-xs tracking-[0.2em] text-yellow-400 uppercase cursor-pointer hover:underline"
          >
            ← BACK TO ZINES
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleRecordFlipClip}
              className={`px-2.5 py-1 border text-[9px] md:text-[10px] tracking-[0.18em] uppercase cursor-pointer transition-colors ${
                isRecordingClip
                  ? "bg-red-500/20 border-red-400 text-red-200 animate-pulse"
                  : "bg-[#14151a] border-white/15 hover:border-yellow-400/60 text-white/80 hover:text-yellow-400"
              }`}
            >
              {isRecordingClip ? "■ STOP CLIP" : "● RECORD CLIP"}
            </button>

            <button
              onClick={() => setDimPaper((prev) => !prev)}
              className="px-2.5 py-1 bg-[#14151a] border border-white/15 hover:border-yellow-400/60 text-[9px] md:text-[10px] tracking-[0.18em] text-white/75 hover:text-yellow-400 uppercase cursor-pointer transition-colors"
            >
              {dimPaper ? "GLARE REDUCED: ON" : "GLARE REDUCED: OFF"}
            </button>

            <button
              onClick={handleCopyShareLink}
              className="px-2.5 py-1 bg-[#14151a] border border-white/15 hover:border-yellow-400/60 text-[9px] md:text-[10px] tracking-[0.18em] text-white/80 hover:text-yellow-400 uppercase cursor-pointer transition-colors"
            >
              {copiedShare ? "✓ LINK COPIED" : "COPY SHARE LINK"}
            </button>

            <button
              onClick={() =>
                setManualSinglePage((prev) =>
                  prev === null ? !isSuperTall : !prev,
                )
              }
              className="px-2.5 py-1 bg-[#14151a] border border-white/15 hover:border-yellow-400/60 text-[9px] md:text-[10px] tracking-[0.18em] text-white/70 hover:text-yellow-400 uppercase cursor-pointer transition-colors"
            >
              {singlePageMode ? "MODE: SINGLE PAGE" : "MODE: SPREAD"}
            </button>
          </div>
        </div>

        {uploadError && (
          <div className="my-1 px-3 py-1.5 bg-red-500/10 border border-red-400/40 text-red-200 text-[11px] font-mono flex items-center justify-between gap-3 shrink-0">
            <span>{uploadError}</span>
            <button
              onClick={() => setUploadError("")}
              className="text-xs uppercase tracking-wider text-red-200 hover:text-white cursor-pointer"
            >
              DISMISS
            </button>
          </div>
        )}

        {/* Wide Split: Far-Left Info Column + 3D Zine Slightly Right */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-5 flex-1 min-h-0 my-1 items-stretch">
          {/* Far-Left Info & Controls Column */}
          <aside className="order-2 md:order-1 md:col-span-4 bg-[#14151a]/90 border border-white/10 p-3.5 md:p-5 flex flex-col justify-between min-h-0 overflow-y-auto yellow-dot-scrollbar">
            <div className="space-y-3">
              <div>
                <p className="text-[9px] md:text-[10px] tracking-[0.25em] text-yellow-400 uppercase mb-1">
                  {activeMeta.year} · {activeMeta.totalPages} PP
                </p>
                <h3 className="text-base md:text-xl font-bold tracking-tight text-white">
                  {activeMeta.title}
                </h3>
              </div>

              <p className="text-[11px] md:text-xs text-white/70 leading-relaxed font-mono">
                {activeMeta.notes}
              </p>

              {activeMeta.isLocal && (
                <p className="text-[10px] font-mono text-yellow-400/85 bg-yellow-400/5 border border-yellow-400/20 px-2.5 py-1.5 leading-relaxed">
                  Local session proof: share links open the Zines tab; use{" "}
                  <span className="text-white">● RECORD CLIP</span> to export a
                  flip video of this upload.
                </p>
              )}

              <div className="pt-2.5 border-t border-white/10 space-y-1 text-[10px] font-mono text-white/50">
                <p>SPEC // {activeMeta.specs}</p>
                <p>VIEW // {stepView.label}</p>
                <p className="text-white/35">
                  DRAG TO ORBIT · SCROLL ZOOM · ← / → FLIP
                </p>
              </div>
            </div>

            <div className="pt-3 mt-3 border-t border-white/10 flex items-center justify-between gap-2 shrink-0">
              <button
                onClick={() => setCurrentStep(0)}
                disabled={currentStep <= 0}
                className="px-3 py-2 bg-white/5 hover:bg-white/10 disabled:opacity-25 border border-white/20 text-[10px] tracking-[0.2em] uppercase text-white/80 hover:text-yellow-400 cursor-pointer transition-colors"
              >
                START
              </button>
              <button
                onClick={() => setCurrentStep((s) => Math.max(s - 1, 0))}
                disabled={currentStep <= 0}
                className="flex-1 py-2 bg-white/5 hover:bg-white/10 disabled:opacity-25 border border-white/20 text-[10px] tracking-[0.2em] uppercase text-white cursor-pointer transition-colors"
              >
                ← PREV
              </button>
              <button
                onClick={() => setCurrentStep((s) => Math.min(s + 1, maxStep))}
                disabled={currentStep >= maxStep}
                className="flex-1 py-2 bg-white/5 hover:bg-white/10 disabled:opacity-25 border border-white/20 text-[10px] tracking-[0.2em] uppercase text-white cursor-pointer transition-colors"
              >
                NEXT →
              </button>
            </div>
          </aside>

          {/* Right 3D Stage with Floating Left/Right Arrows */}
          <div
            ref={stageRef}
            className="order-1 md:order-2 md:col-span-8 relative min-h-[220px] h-full border border-white/10 bg-[#0a0a0c]/70 overflow-hidden"
          >
            <Canvas
              camera={{ position: [0, 0, singlePageMode ? 4.8 : 5.4], fov: 40 }}
              dpr={[1, 2]}
              gl={{
                antialias: true,
                powerPreference: "high-performance",
                preserveDrawingBuffer: true,
              }}
            >
              <Environment
                files="/monochrome_studio_02_1k.hdr"
                background={false}
              />
              <ambientLight intensity={0.28} />
              <directionalLight position={[3, 5, 6]} intensity={0.45} />
              <directionalLight position={[-4, -2, 4]} intensity={0.08} />

              <ZineBook3D
                pages={pages}
                currentStep={currentStep}
                singlePageMode={singlePageMode}
                dimPaper={dimPaper}
                mouse={mouse}
                shiftRightOnWide={!singlePageMode}
              />

              <OrbitControls
                enablePan={false}
                minDistance={2.6}
                maxDistance={8.5}
              />
            </Canvas>

            {/* Left Arrow */}
            <button
              onClick={() => setCurrentStep((s) => Math.max(s - 1, 0))}
              disabled={currentStep <= 0}
              className="w-8 h-8 md:w-9 md:h-9 border border-white/20 bg-[#14151a]/90 hover:border-yellow-400 disabled:opacity-25 flex items-center justify-center cursor-pointer transition-colors text-xs md:text-sm absolute left-3 top-1/2 -translate-y-1/2 z-10"
              aria-label="Previous Page or Spread"
            >
              ←
            </button>

            {/* Right Arrow */}
            <button
              onClick={() => setCurrentStep((s) => Math.min(s + 1, maxStep))}
              disabled={currentStep >= maxStep}
              className="w-8 h-8 md:w-9 md:h-9 border border-white/20 bg-[#14151a]/90 hover:border-yellow-400 disabled:opacity-25 flex items-center justify-center cursor-pointer transition-colors text-xs md:text-sm absolute right-3 top-1/2 -translate-y-1/2 z-10"
              aria-label="Next Page or Spread"
            >
              →
            </button>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="w-full h-10 md:h-11 bg-[#14151a] border border-yellow-400/20 px-4 md:px-6 flex items-center justify-between text-[10px] md:text-xs shrink-0">
          <span className="text-yellow-400 tracking-widest uppercase truncate">
            {isRecordingClip
              ? `RECORDING CLIP // ${stepView.label}`
              : stepView.label}
          </span>
          <span className="text-white/60 font-mono shrink-0">
            {currentStep + 1} / {maxStep + 1}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex flex-col h-full justify-between py-1 md:py-0 overflow-hidden relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleFileUpload(file);
      }}
    >
      {isLoadingPdf && (
        <div className="absolute inset-0 z-50 bg-[#0a0a0c]/95 backdrop-blur-md flex flex-col items-center justify-center p-6">
          <div className="w-64 border border-white/20 bg-[#14151a] p-5 text-center space-y-3">
            <p className="text-[10px] tracking-[0.25em] text-yellow-400 uppercase animate-pulse">
              PREPARING 3D ZINE SHEETS
            </p>
            <div className="w-full h-1.5 bg-white/10 overflow-hidden">
              <div
                className="h-full bg-yellow-400 transition-all duration-150"
                style={{ width: `${loadProgress}%` }}
              />
            </div>
            <p className="text-xs font-mono text-white/60">{loadProgress}%</p>
          </div>
        </div>
      )}

      <div className="flex items-end justify-between gap-4 shrink-0 mb-2">
        <div>
          <p className="text-[9px] md:text-xs tracking-[0.25em] text-white/50 uppercase mb-0.5">
            CATALOGUE NO. 05 — ZINES & PRINT EDITIONS
          </p>
          <h2 className="text-base md:text-4xl font-bold tracking-tight">
            ZINE ARCHIVE
          </h2>
        </div>

        <button
          onClick={() => fileInputRef.current?.click()}
          className="px-3 py-2 md:px-4 md:py-2.5 bg-white text-black hover:bg-yellow-400 font-bold text-[10px] md:text-xs tracking-[0.2em] uppercase transition-colors cursor-pointer shrink-0"
        >
          + UPLOAD PDF
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) handleFileUpload(file);
          }}
        />
      </div>

      {uploadError && (
        <div className="mb-2 px-3 py-2 bg-red-500/10 border border-red-400/40 text-red-200 text-[11px] font-mono flex items-center justify-between gap-3 shrink-0">
          <span>{uploadError}</span>
          <button
            onClick={() => setUploadError("")}
            className="text-xs uppercase tracking-wider text-red-200 hover:text-white cursor-pointer"
          >
            DISMISS
          </button>
        </div>
      )}

      <div className="flex flex-col md:flex-row gap-3 md:gap-6 overflow-y-auto md:overflow-x-auto md:overflow-y-hidden py-2 my-auto items-center min-h-0 flex-1 yellow-dot-scrollbar">
        <div
          onClick={() => fileInputRef.current?.click()}
          className={`w-full max-w-[320px] md:max-w-none md:w-[260px] aspect-[4/3] md:aspect-[14/19] border border-dashed transition-all p-5 flex flex-col items-center justify-center text-center cursor-pointer shrink-0 ${
            isDragging
              ? "border-yellow-400 bg-yellow-400/10"
              : "border-white/25 bg-[#14151a]/50 hover:border-white/60"
          }`}
        >
          <span className="text-2xl mb-2 text-white/70">↑</span>
          <p className="text-xs font-bold tracking-[0.2em] uppercase mb-1">
            DROP ZINE PDF
          </p>
          <p className="text-[10px] font-mono text-white/45 leading-relaxed mb-2">
            Preview spreads, cover, and page turns in 3D
          </p>
          <p className="text-[9px] font-mono text-white/35 leading-relaxed">
            PDF up to 15 MB · Local browser session only (not saved on server)
          </p>
        </div>

        {zines.map((zine) => (
          <div
            key={zine.id}
            onClick={() => handleOpenZine(zine.buffer || zine.pdfUrl, zine)}
            className="w-full max-w-[320px] md:max-w-none md:w-[260px] aspect-[4/3] md:aspect-[14/19] bg-[#14151a]/80 border border-white/10 p-4 md:p-6 flex flex-col justify-between cursor-pointer hover:border-white/40 transition-all group shrink-0 relative"
          >
            <div className="w-full flex-1 bg-[#0a0a0c] border border-white/5 flex flex-col items-center justify-center p-4 text-center group-hover:border-white/20 transition-colors mb-3">
              <span className="text-[10px] font-mono tracking-[0.25em] text-yellow-400/80 mb-2">
                [ 3D EDITION ]
              </span>
              <p className="text-xs font-mono text-white/50">{zine.specs}</p>
            </div>

            <div>
              <span className="text-[9px] md:text-xs tracking-[0.2em] text-white/50 block">
                {zine.year} · {zine.pages} PP
              </span>
              <h3 className="text-sm md:text-lg font-bold tracking-wide mt-0.5 truncate group-hover:text-yellow-400 transition-colors">
                {zine.title}
              </h3>
            </div>
          </div>
        ))}
      </div>

      <div className="w-full h-10 md:h-12 bg-[#14151a] border border-white/10 px-4 md:px-6 flex items-center justify-between text-[10px] md:text-xs shrink-0">
        <span className="tracking-widest text-white/60 uppercase">
          SELECT AN ISSUE OR DROP A PDF TO OPEN 3D VIEWER
        </span>
        <span className="tracking-widest text-white/40 hidden sm:inline font-mono">
          {isSuperTall ? "[ SINGLE-PAGE AUTO ]" : "[ SPREAD MODE READY ]"}
        </span>
      </div>
    </div>
  );
}
