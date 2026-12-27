import {
  type CloudLayer,
  type SkyCells,
  SKY_RAMP,
  type SkyTheme,
  skyCells,
  sunsetColours,
  sunsetGradient,
} from "./cells";
import { CONTROLS, measureShapes, type Sky, startSky, type ThemeChoice } from "./engine";
import { NIGHT, type Stars } from "./shade";

export type { SkyTheme } from "./cells";
export { CONTROLS, type ThemeChoice } from "./engine";
export { NIGHT, type Stars } from "./shade";

export const sky = {
  columns: 400,
  rows: 71,
  cellWidth: 6,
  cellHeight: 9.75,
  version: "0654411dbe",
};

export const SKY_WIDTH: number = sky.columns * sky.cellWidth;
export const SKY_HEIGHT: number = sky.rows * sky.cellHeight;

const SKY_FILES = {
  text: "sky.txt",
  light: "sky-light.webp",
  dark: "sky-dark.webp",
  near: "clouds-near.webp",
  far: "clouds-far.webp",
} as const;

export type SkyAssets = string | Readonly<Record<keyof typeof SKY_FILES, string>>;

const DEFAULT_ASSETS = "/ascii-sky/";
// the sky's pictures keep their 6 x 9.75 cells; it is drawn on a grid a third finer (local change)
const CELL: { width: number; height: number } = { width: 4, height: 6.5 };

const urlIn = (folder: string, file: keyof typeof SKY_FILES): string => {
  const base = folder.endsWith("/") ? folder : `${folder}/`;
  return `${base}${SKY_FILES[file]}?v=${sky.version}`;
};

const skyUrl = (assets: SkyAssets, file: keyof typeof SKY_FILES): string =>
  typeof assets === "string" ? urlIn(assets, file) : assets[file];

const fetched = async (url: string, signal: AbortSignal): Promise<Response> => {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`ascii-sky: ${url} answered ${response.status}`);
  }
  return response;
};

const pixelsOf = async (url: string, signal: AbortSignal): Promise<CloudLayer> => {
  const response = await fetched(url, signal);
  const bitmap = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const { width, height } = bitmap;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("ascii-sky: no 2d context");
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { pixels: ctx.getImageData(0, 0, width, height).data, width, height };
};

// The still sky was baked for the coarse grid. Blend it onto the finer one, so no old cell shows as a block (local change).
const refined = (text: string) => {
  const columns = Math.round(SKY_WIDTH / CELL.width);
  const rows = Math.ceil(SKY_HEIGHT / CELL.height);
  const written = text.split("\n");
  const blend = (at: (c: number, r: number) => number, c: number, r: number): number => {
    const x = ((c + 0.5) * CELL.width) / sky.cellWidth - 0.5;
    const y = Math.min(sky.rows - 1, Math.max(0, ((r + 0.5) * CELL.height) / sky.cellHeight - 0.5));
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const y1 = Math.min(sky.rows - 1, y0 + 1);
    const a = (x0 + sky.columns) % sky.columns;
    const b = (x0 + 1) % sky.columns;
    const u = x - x0;
    const v = y - y0;
    return (at(a, y0) * (1 - u) + at(b, y0) * u) * (1 - v) + (at(a, y1) * (1 - u) + at(b, y1) * u) * v;
  };
  const dense = (c: number, r: number): number => Math.max(0, SKY_RAMP.indexOf(written[r]?.[c] ?? "."));
  const lines = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: columns }, (_, c) => SKY_RAMP[Math.round(blend(dense, c, r))]).join(""),
  );
  const colours = (pixels: ArrayLike<number>): Uint8ClampedArray =>
    Uint8ClampedArray.from({ length: columns * rows * 4 }, (_, i) => {
      const c = (i >> 2) % columns;
      return blend((x, y) => pixels[(y * sky.columns + x) * 4 + (i & 3)], c, ((i >> 2) - c) / columns);
    });
  return { columns, rows, text: lines.join("\n"), colours };
};

const loadSky = async (assets: SkyAssets, signal: AbortSignal): Promise<SkyCells> => {
  const [text, light, dark, near, far] = await Promise.all([
    fetched(skyUrl(assets, "text"), signal).then((response) => response.text()),
    pixelsOf(skyUrl(assets, "light"), signal),
    pixelsOf(skyUrl(assets, "dark"), signal),
    pixelsOf(skyUrl(assets, "near"), signal),
    pixelsOf(skyUrl(assets, "far"), signal),
  ]);
  const fine = refined(text);
  return skyCells({
    still: {
      columns: fine.columns,
      rows: fine.rows,
      cellWidth: CELL.width,
      cellHeight: CELL.height,
      text: fine.text,
      rgb: {
        light: fine.colours(light.pixels),
        dark: fine.colours(dark.pixels),
        sunset: sunsetColours(fine.columns, fine.rows, CELL.height, fine.text),
      },
    },
    near,
    far,
    shapes: measureShapes(CELL.width, CELL.height),
  });
};

const STILL_OPACITY: Record<SkyTheme, number> = { light: 0.4, dark: 0.33, sunset: 0.4 };

export type StillSkyStyle = {
  background: string;
  imageRendering: "pixelated";
  opacity: number;
};

export const stillSky = (theme: SkyTheme, assets: SkyAssets = DEFAULT_ASSETS): StillSkyStyle => ({
  background:
    theme === "sunset"
      ? sunsetGradient()
      : `url("${skyUrl(assets, theme)}") center top / ${SKY_WIDTH}px ${SKY_HEIGHT}px repeat-x`,
  imageRendering: "pixelated",
  opacity: STILL_OPACITY[theme],
});

export type MountOptions = {
  theme?: ThemeChoice;
  assets?: SkyAssets;
  faintFrom?: number;
  ignore?: string;
  night?: Stars;
};

export type MountedSky = Sky & {
  ready: Promise<void>;
};

export const mountSky = (
  canvas: HTMLCanvasElement,
  {
    theme = "auto",
    assets = DEFAULT_ASSETS,
    faintFrom,
    ignore = CONTROLS,
    night = NIGHT,
  }: MountOptions = {},
): MountedSky => {
  const loading = new AbortController();
  const mounted: { theme: ThemeChoice; running: Sky | undefined } = { theme, running: undefined };
  const ready = loadSky(assets, loading.signal).then(
    (cells) => {
      if (!loading.signal.aborted) {
        mounted.running = startSky(canvas, cells, SKY_WIDTH, CELL, {
          theme: mounted.theme,
          faintFrom,
          ignore,
          night,
        });
      }
    },
    (error: unknown) => {
      if (!loading.signal.aborted) {
        throw error;
      }
    },
  );
  return {
    ready,
    setTheme: (next: ThemeChoice): void => {
      mounted.theme = next;
      mounted.running?.setTheme(next);
    },
    stop: (): void => {
      loading.abort();
      mounted.running?.stop();
    },
  };
};
