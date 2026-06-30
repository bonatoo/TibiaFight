"use client";

import { cn } from "@/lib/utils";

import * as React from "react";

/**

 * === Extend here =========================================================

 * OUTFITS: add { looktype, name }.

 *

 * PNGs must be TibiaWiki-style **templates**: flat marker RGB for dye slots

 * (exact #FFFF00 head, #FF0000 body, #00FF00 legs, #0000FF feet), optional

 * chroma-key transparency #FF00FF, then shaded via outfiter-style multiply.

 *

 * Filename (south preview): /assets/outfits/{looktype}_south.png

 */

export const OUTFITS = [
  { looktype: 128, name: "Citizen (male)" },

  { looktype: 129, name: "Hunter (male)" },

  { looktype: 130, name: "Mage (male)" },

  { looktype: 131, name: "Knight (male)" },

  { looktype: 132, name: "Nobleman (male)" },

  { looktype: 133, name: "Summoner (male)" },

  { looktype: 134, name: "Warrior (male)" },

  { looktype: 136, name: "Citizen (female)" },

  { looktype: 137, name: "Hunter (female)" },

  { looktype: 138, name: "Mage (female)" },

  { looktype: 139, name: "Knight (female)" },

  { looktype: 140, name: "Noblewoman (female)" },

  { looktype: 141, name: "Summoner (female)" },

  { looktype: 142, name: "Warrior (female)" },
] as const;

/**

 * Outfit asset + canvas settings.

 * Template PNGs use marker dyes (see OUTFITS comment); replace old band+HSL sprites.

 */

export const CONFIG = {
  canvasSize: 192,

  assetBase: "/assets/outfits",

  /** Chromakey: treat as transparent (same convention as TibiaWiki Outfiter). */

  transparentMagentaRgb: [255, 0, 255] as const,
};

/**

 * Tibia client / TibiaWiki Outfiter palette (`outfiter_color_t`): 133 entries,

 * 19 hues × 7 lightness rows (excluding pure rows’ structure as on wiki).

 */

export const OUTFITER_COLOR_T: ReadonlyArray<
  readonly [number, number, number]
> = [
  [255, 255, 255],

  [255, 212, 191],

  [255, 233, 191],

  [255, 255, 191],

  [233, 255, 191],

  [212, 255, 191],

  [191, 255, 191],

  [191, 255, 212],

  [191, 255, 233],

  [191, 255, 255],

  [191, 233, 255],

  [191, 212, 255],

  [191, 191, 255],

  [212, 191, 255],

  [233, 191, 255],

  [255, 191, 255],

  [255, 191, 233],

  [255, 191, 212],

  [255, 191, 191],

  [218, 218, 218],

  [191, 159, 143],

  [191, 175, 143],

  [191, 191, 143],

  [175, 191, 143],

  [159, 191, 143],

  [143, 191, 143],

  [143, 191, 159],

  [143, 191, 175],

  [143, 191, 191],

  [143, 175, 191],

  [143, 159, 191],

  [143, 143, 191],

  [159, 143, 191],

  [175, 143, 191],

  [191, 143, 191],

  [191, 143, 175],

  [191, 143, 159],

  [191, 143, 143],

  [182, 182, 181],

  [191, 127, 95],

  [191, 159, 95],

  [191, 191, 95],

  [159, 191, 95],

  [127, 191, 95],

  [95, 191, 95],

  [95, 191, 127],

  [95, 191, 159],

  [95, 191, 191],

  [95, 159, 191],

  [95, 127, 191],

  [95, 95, 191],

  [127, 95, 191],

  [159, 95, 191],

  [191, 95, 191],

  [191, 95, 159],

  [191, 95, 127],

  [191, 95, 95],

  [145, 145, 144],

  [191, 106, 63],

  [191, 148, 63],

  [191, 191, 63],

  [148, 191, 63],

  [106, 191, 63],

  [63, 191, 63],

  [63, 191, 106],

  [63, 191, 148],

  [63, 191, 191],

  [63, 148, 191],

  [63, 106, 191],

  [63, 63, 191],

  [106, 63, 191],

  [148, 63, 191],

  [191, 63, 191],

  [191, 63, 148],

  [191, 63, 106],

  [191, 63, 63],

  [109, 109, 109],

  [255, 85, 0],

  [255, 170, 0],

  [255, 255, 0],

  [170, 255, 0],

  [84, 255, 0],

  [0, 255, 0],

  [0, 255, 84],

  [0, 255, 170],

  [0, 255, 255],

  [0, 169, 255],

  [0, 85, 255],

  [0, 0, 255],

  [85, 0, 255],

  [169, 0, 255],

  [254, 0, 255],

  [255, 0, 170],

  [255, 0, 85],

  [255, 0, 0],

  [72, 72, 68],

  [191, 63, 0],

  [191, 127, 0],

  [191, 191, 0],

  [127, 191, 0],

  [63, 191, 0],

  [0, 191, 0],

  [0, 191, 63],

  [0, 191, 127],

  [0, 191, 191],

  [0, 127, 191],

  [0, 63, 191],

  [0, 0, 191],

  [63, 0, 191],

  [127, 0, 191],

  [191, 0, 191],

  [191, 0, 127],

  [191, 0, 63],

  [191, 0, 0],

  [36, 36, 36],

  [127, 42, 0],

  [127, 85, 0],

  [127, 127, 0],

  [85, 127, 0],

  [42, 127, 0],

  [0, 127, 0],

  [0, 127, 42],

  [0, 127, 85],

  [0, 127, 127],

  [0, 84, 127],

  [0, 42, 127],

  [0, 0, 127],

  [42, 0, 127],

  [84, 0, 127],

  [127, 0, 127],

  [127, 0, 85],

  [127, 0, 42],

  [127, 0, 0],
];

/** Marker dyes in template sprites (exact RGB match). Head / body / legs / feet slots. */

const MARKER_HEAD: readonly [number, number, number] = [255, 255, 0];

const MARKER_BODY: readonly [number, number, number] = [255, 0, 0];

const MARKER_LEGS: readonly [number, number, number] = [0, 255, 0];

const MARKER_FEET: readonly [number, number, number] = [0, 0, 255];

const MAGENTA_BLEND: readonly [number, number, number] = [255, 0, 255];

export const DEFAULTS = {
  looktype: 128,

  head: "#fe8e27",

  body: "#188ffe",

  legs: "#daee15",

  feet: "#ffffff",
};

export type OutfitSavePayload = {
  looktype: number;

  /** UI is south-only ({looktype}_south.png). */

  direction: "south";

  head: string;

  body: string;

  legs: string;

  feet: string;
};

export type OutfitSelectorModalProps = {
  onSave?: (payload: OutfitSavePayload) => void;

  /** Shown when `renderTrigger` is not used (default Tibia-green button). */

  triggerLabel?: string;

  triggerClassName?: string;

  /** Supply your own trigger (preview + button). Omit to use built-in trigger. */

  renderTrigger?: (open: () => void) => React.ReactNode;

  /** Hydrates form when modal opens so it matches persisted / dashboard outfit. */

  syncFrom?: OutfitSavePayload | null;
};

function rgbEq(
  a: readonly [number, number, number],
  r: number,
  g: number,
  b: number,
) {
  return a[0] === r && a[1] === g && a[2] === b;
}

function hexToRgb01(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());

  if (!m) return { r: 0, g: 0, b: 0 };

  return {
    r: parseInt(m[1], 16) / 255,

    g: parseInt(m[2], 16) / 255,

    b: parseInt(m[3], 16) / 255,
  };
}

/** Map a picked colour to nearest Tibia `OUTFITER_COLOR_T` index (client-style table). */

export function nearestOutfiterPaletteIndex(hex: string): number {
  const u = hexToRgb01(hex);

  const targetR = u.r * 255;

  const targetG = u.g * 255;

  const targetB = u.b * 255;

  let best = 0;

  let bestD = Infinity;

  for (let i = 0; i < OUTFITER_COLOR_T.length; i++) {
    const row = OUTFITER_COLOR_T[i]!;

    const dr = row[0] - targetR;

    const dg = row[1] - targetG;

    const db = row[2] - targetB;

    const d = dr * dr + dg * dg + db * db;

    if (d < bestD) {
      bestD = d;

      best = i;
    }
  }

  return best;
}

/**

 * TibiaWiki Outfiter `outfiter_pixels_blend(main, blend)` adapted to a single template:

 * Both layers are taken from the same ImageData snapshot (main = shaded pixel values,

 * blend = markers + outlines). Marker RGB is swapped to palette entries c1–c4, then

 * each channel is multiplied: `main' = palette * main / 255` for shading preservation.

 *

 * Transparency: magenta #FF00FF on template sets alpha to 0 (skipped if already invisible).

 */

function outfiterPixelsBlendSingleTemplate(
  imageData: ImageData,

  paletteIndexHead: number,

  paletteIndexBody: number,

  paletteIndexLegs: number,

  paletteIndexFeet: number,
) {
  const colorT = OUTFITER_COLOR_T;

  const c1 = paletteIndexHead;

  const c2 = paletteIndexBody;

  const c3 = paletteIndexLegs;

  const c4 = paletteIndexFeet;

  const mpix = imageData.data;

  let remaining = imageData.width * imageData.height;

  const snapshot = new Uint8ClampedArray(mpix.length);

  snapshot.set(mpix);

  let pixr = remaining * 4;

  while (remaining--) {
    pixr -= 4;

    const mr = snapshot[pixr]!;

    const mg = snapshot[pixr + 1]!;

    const mb = snapshot[pixr + 2]!;

    const ma = snapshot[pixr + 3]!;

    if (ma < 1) continue;

    let r1 = mr;

    let g1 = mg;

    let b1 = mb;

    if (rgbEq(MARKER_HEAD, mr, mg, mb)) {
      const c = colorT[c1]!;

      r1 = c[0];

      g1 = c[1];

      b1 = c[2];
    } else if (rgbEq(MARKER_BODY, mr, mg, mb)) {
      const c = colorT[c2]!;

      r1 = c[0];

      g1 = c[1];

      b1 = c[2];
    } else if (rgbEq(MARKER_LEGS, mr, mg, mb)) {
      const c = colorT[c3]!;

      r1 = c[0];

      g1 = c[1];

      b1 = c[2];
    } else if (rgbEq(MARKER_FEET, mr, mg, mb)) {
      const c = colorT[c4]!;

      r1 = c[0];

      g1 = c[1];

      b1 = c[2];
    }

    if (
      rgbEq(MAGENTA_BLEND, mr, mg, mb) ||
      rgbEq(CONFIG.transparentMagentaRgb, mr, mg, mb)
    ) {
      mpix[pixr + 3] = 0;

      continue;
    }

    if (
      !(
        r1 === MAGENTA_BLEND[0] &&
        g1 === MAGENTA_BLEND[1] &&
        b1 === MAGENTA_BLEND[2]
      )
    ) {
      mpix[pixr] = Math.min(255, Math.round((r1 * mr) / 255));

      mpix[pixr + 1] = Math.min(255, Math.round((g1 * mg) / 255));

      mpix[pixr + 2] = Math.min(255, Math.round((b1 * mb) / 255));
    }
  }
}

function outfitUrl(looktype: number, direction: string) {
  return `${CONFIG.assetBase}/${looktype}_${direction}.png`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => resolve(img);

    img.onerror = () => reject(new Error("Failed to load: " + src));

    img.src = src;

    img.decoding = "async";
  });
}

const outfitSouthImageCache = new Map<string, HTMLImageElement>();

/** South-only tinted sprite. Uses `/assets/outfits/{looktype}_south.png` (template PNGs). */

export async function renderSouthPreviewCanvas(
  canvas: HTMLCanvasElement,

  params: Pick<
    OutfitSavePayload,
    "looktype" | "head" | "body" | "legs" | "feet"
  >,

  outPx?: number,
): Promise<boolean> {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  if (!ctx) return false;

  ctx.imageSmoothingEnabled = false;

  const size = outPx ?? canvas.width;

  const dir = "south";

  const key = `${params.looktype}_${dir}`;

  const src = outfitUrl(params.looktype, dir);

  let img: HTMLImageElement;

  try {
    if (outfitSouthImageCache.has(key)) img = outfitSouthImageCache.get(key)!;
    else {
      img = await loadImage(src);

      outfitSouthImageCache.set(key, img);
    }
  } catch {
    ctx.fillStyle = "#2a2a36";

    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = "#888";

    ctx.font = "11px Verdana, Geneva, sans-serif";

    ctx.fillText("No PNG", 8, size / 2);

    return false;
  }

  const w = img.naturalWidth || img.width;

  const h = img.naturalHeight || img.height;

  const work = document.createElement("canvas");

  work.width = w;

  work.height = h;

  const wctx = work.getContext("2d", { willReadFrequently: true });

  if (!wctx) return false;

  wctx.drawImage(img, 0, 0);

  const imageData = wctx.getImageData(0, 0, w, h);

  const iHead = nearestOutfiterPaletteIndex(params.head);

  const iBody = nearestOutfiterPaletteIndex(params.body);

  const iLegs = nearestOutfiterPaletteIndex(params.legs);

  const iFeet = nearestOutfiterPaletteIndex(params.feet);

  outfiterPixelsBlendSingleTemplate(imageData, iHead, iBody, iLegs, iFeet);

  wctx.putImageData(imageData, 0, 0);

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.drawImage(work, 0, 0, size, size);

  return true;
}

function randomHex() {
  const n = () =>
    Math.floor(Math.random() * 256)

      .toString(16)

      .padStart(2, "0");

  return `#${n()}${n()}${n()}`;
}

/** Tibia / TibiaWiki-style UI: Verdana, dark brown panels, gold trim, green actions. */

function tibiaFontClass() {
  return "font-[Verdana,Tahoma,Geneva,sans-serif] text-[11px] leading-relaxed antialiased";
}

function panelClass() {
  return cn(
    "rounded-sm border border-[#4a4230] bg-[#141210]/[0.97]",

    "p-3 sm:p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_1px_4px_rgba(0,0,0,0.4)]",
  );
}

function panelTitleClass() {
  return "mb-2.5 border-b border-[#5c4d30] pb-2 text-[12px] font-bold uppercase tracking-wide text-[#c9b87c]";
}

export default function OutfitSelectorModal({
  onSave,

  triggerLabel = "Change Outfit",

  triggerClassName,

  renderTrigger,

  syncFrom,
}: OutfitSelectorModalProps) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);

  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  const [open, setOpen] = React.useState(false);

  const [looktype, setLooktype] = React.useState(DEFAULTS.looktype);

  const [head, setHead] = React.useState(DEFAULTS.head);

  const [body, setBody] = React.useState(DEFAULTS.body);

  const [legs, setLegs] = React.useState(DEFAULTS.legs);

  const [feet, setFeet] = React.useState(DEFAULTS.feet);

  const [status, setStatus] = React.useState("");

  const [statusError, setStatusError] = React.useState(false);

  const openModal = React.useCallback(() => {
    if (syncFrom) {
      setLooktype(syncFrom.looktype);

      setHead(syncFrom.head);

      setBody(syncFrom.body);

      setLegs(syncFrom.legs);

      setFeet(syncFrom.feet);
    }

    dialogRef.current?.showModal();

    setOpen(true);
  }, [syncFrom]);

  const closeModal = React.useCallback(() => {
    dialogRef.current?.close();
  }, []);

  React.useEffect(() => {
    const d = dialogRef.current;

    if (!d) return;

    const onClose = () => setOpen(false);

    d.addEventListener("close", onClose);

    return () => d.removeEventListener("close", onClose);
  }, []);

  const onDialogPointerDown = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) closeModal();
  };

  React.useEffect(() => {
    if (!open) return;

    const canvas = canvasRef.current;

    if (!canvas) return;

    let cancelled = false;

    (async () => {
      setStatus("Loading…");

      setStatusError(false);

      const src = outfitUrl(looktype, "south");

      const ok = await renderSouthPreviewCanvas(
        canvas,

        { looktype, head, body, legs, feet },

        CONFIG.canvasSize,
      );

      if (cancelled) return;

      if (ok) {
        setStatus(`${looktype} · south · palette`);

        setStatusError(false);
      } else {
        setStatus("Missing image: " + src);

        setStatusError(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, looktype, head, body, legs, feet]);

  const handleRandom = () => {
    const pick = OUTFITS[Math.floor(Math.random() * OUTFITS.length)]!;

    setLooktype(pick.looktype);

    setHead(randomHex());

    setBody(randomHex());

    setLegs(randomHex());

    setFeet(randomHex());
  };

  const handleSave = () => {
    const payload: OutfitSavePayload = {
      looktype,

      direction: "south",

      head,

      body,

      legs,

      feet,
    };

    if (onSave) onSave(payload);
    else console.log("[OutfitSelectorModal] save", payload);

    closeModal();
  };

  const handleClear = () => {
    setLooktype(DEFAULTS.looktype);

    setHead(DEFAULTS.head);

    setBody(DEFAULTS.body);

    setLegs(DEFAULTS.legs);

    setFeet(DEFAULTS.feet);
  };

  return (
    <>
      {renderTrigger ? (
        renderTrigger(openModal)
      ) : (
        <button
          type="button"
          onClick={openModal}
          className={cn(
            tibiaFontClass(),

            "inline-flex items-center justify-center rounded-sm border-2 border-[#5a8c3a]",

            "bg-gradient-to-b from-[#5cb531] via-[#459624] to-[#2d6a18] px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-white",

            "shadow-[inset_0_1px_0_rgba(255,255,255,0.25),inset_0_-1px_0_rgba(0,0,0,0.35),0_2px_6px_rgba(0,0,0,0.5)]",

            "hover:brightness-110 active:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]/80",

            triggerClassName,
          )}
        >
          {triggerLabel}
        </button>
      )}

      <dialog
        ref={dialogRef}
        onPointerDown={onDialogPointerDown}
        className={cn(
          tibiaFontClass(),

          "fixed left-1/2 top-1/2 z-50 w-[min(100vw-1.25rem,760px)] max-w-[760px]",

          "max-h-[min(100vh-1.25rem,920px)] -translate-x-1/2 -translate-y-1/2",

          "overflow-x-hidden overflow-y-auto rounded-sm border-2 border-[#6a5836] bg-[#0c0e0a]",

          "p-0 text-[#c4c2b8] shadow-[0_0_0_1px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06),0_28px_100px_rgba(0,0,0,0.82)]",

          "[&::backdrop]:bg-black/75 [&::backdrop]:backdrop-blur-[2px]",
        )}
      >
        <div className="flex max-h-[inherit] flex-col">
          <header
            className={cn(
              "flex items-start justify-between gap-3 border-b-2 border-[#5c4d30]",

              "bg-gradient-to-b from-[#3f3a28] via-[#2d2818] to-[#1f1c12]",

              "px-4 py-3 sm:px-5",
            )}
          >
            <div>
              <h2 className="text-[14px] font-bold uppercase tracking-wide text-[#e8c040] drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
                Outfit Preview
              </h2>

              <p className="mt-1 text-[10px] text-[#a89870]">
                Tibia 7.4 — south template PNGs (#FFFF00 / #FF0000 / #00FF00 /
                #0000FF slots + Outfiter palette multiply)
              </p>
            </div>

            <button
              type="button"
              aria-label="Close"
              onClick={closeModal}
              className={cn(
                "shrink-0 rounded-sm border border-[#4a4230] bg-[#252218] px-2.5 py-1 text-[11px] font-bold text-[#c9b87c]",

                "shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:bg-[#322c20]",

                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]/60",
              )}
            >
              ✕
            </button>
          </header>

          <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto bg-[#0a0b08] p-3 sm:gap-4 sm:p-4 md:grid-cols-[minmax(0,1fr)_220px] md:items-start">
            <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
              <section className={panelClass()}>
                <h3 className={panelTitleClass()}>Outfit (looktype)</h3>

                <label
                  className="mb-1 block text-[11px] font-bold text-[#b8a878]"
                  htmlFor="outfit-select"
                >
                  Outfit
                </label>

                <select
                  id="outfit-select"
                  value={looktype}
                  onChange={(e) => setLooktype(parseInt(e.target.value, 10))}
                  className={cn(
                    "w-full max-w-full rounded-sm border border-[#4a4230] bg-[#0d0c0a] px-2 py-1.5 text-[11px] text-[#e8e4d8]",

                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]/50",
                  )}
                >
                  {OUTFITS.map((o) => (
                    <option key={o.looktype} value={o.looktype}>
                      {o.looktype} — {o.name}
                    </option>
                  ))}
                </select>
              </section>

              <section className={panelClass()}>
                <h3 className={panelTitleClass()}>Colours</h3>

                <p className="mb-3 text-[10px] leading-relaxed text-[#7a7058]">
                  Picker colours snap to the nearest Tibia&nbsp;Outfiter palette
                  entry (
                  <code className="rounded border border-[#3a3220] bg-black/40 px-1 text-[#c9b87c]">
                    OUTFITER_COLOR_T
                  </code>
                  , {OUTFITER_COLOR_T.length}&nbsp;hues/lightness stops). Swap
                  uses Wiki-style marker map + multiply blending.
                </p>

                <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
                  {(
                    [
                      ["Head", head, setHead],

                      ["Body", body, setBody],

                      ["Legs", legs, setLegs],

                      ["Feet", feet, setFeet],
                    ] as const
                  ).map(([label, value, set]) => (
                    <div key={label}>
                      <label className="mb-1 block text-[11px] font-bold text-[#b8a878]">
                        {label}
                      </label>

                      <input
                        type="color"
                        value={value}
                        onChange={(e) => set(e.target.value)}
                        className={cn(
                          "h-9 w-full cursor-pointer rounded-sm border border-[#4a4230] bg-[#0a0908] p-0.5",

                          "[color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]/50",
                        )}
                      />
                    </div>
                  ))}
                </div>
              </section>

              <section className={panelClass()}>
                <h3 className={panelTitleClass()}>Actions</h3>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleRandom}
                    className={cn(
                      "rounded-sm border border-[#4a4230] bg-gradient-to-b from-[#2a261c] to-[#1a1810] px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-[#d4cdb8]",

                      "shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:brightness-110",

                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]/50",
                    )}
                  >
                    Random outfit
                  </button>

                  <button
                    type="button"
                    onClick={handleSave}
                    className={cn(
                      "rounded-sm border-2 border-[#5a8c3a] bg-gradient-to-b from-[#5cb531] via-[#459624] to-[#2d6a18]",

                      "px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-white",

                      "shadow-[inset_0_1px_0_rgba(255,255,255,0.22),inset_0_-1px_0_rgba(0,0,0,0.35)]",

                      "hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]/70",
                    )}
                  >
                    Save
                  </button>

                  <button
                    type="button"
                    onClick={handleClear}
                    className={cn(
                      "rounded-sm border border-[#4a4230] bg-gradient-to-b from-[#2a261c] to-[#1a1810] px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-[#d4cdb8]",

                      "shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:brightness-110",

                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af37]/50",
                    )}
                  >
                    Clear
                  </button>
                </div>
              </section>
            </div>

            <aside className="flex flex-col gap-2 md:sticky md:top-3">
              <div
                className={cn(panelClass(), "flex flex-col items-center gap-2")}
              >
                <h3 className={cn(panelTitleClass(), "w-full text-center")}>
                  Preview
                </h3>

                <canvas
                  ref={canvasRef}
                  width={CONFIG.canvasSize}
                  height={CONFIG.canvasSize}
                  className={cn(
                    "block h-48 w-48 max-w-full border-2 border-[#4a4230]",

                    "[image-rendering:pixelated] [image-rendering:crisp-edges]",

                    "bg-[length:8px_8px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05),0_0_12px_rgba(0,0,0,0.5)]",
                  )}
                  style={{
                    backgroundColor: "#1a1a24",

                    backgroundImage:
                      "repeating-linear-gradient(45deg,#222 0,#222 4px,#2a2a36 4px,#2a2a36 8px)",
                  }}
                  aria-label="Character preview"
                />

                <p
                  className={cn(
                    "min-h-[1.2em] text-center text-[10px] text-[#7a7058]",

                    statusError && "font-semibold text-[#c85858]",
                  )}
                >
                  {status}
                </p>
              </div>
            </aside>
          </div>
        </div>
      </dialog>
    </>
  );
}
