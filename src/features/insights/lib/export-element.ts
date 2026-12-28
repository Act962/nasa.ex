"use client";

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const PAGE_MARGIN_MM = 10;
const CUT_BACKOFF_PX = 2;
// html2canvas-pro: o html2canvas comum não entende as cores oklch/lab do tema e falha.
async function renderCanvas(element: HTMLElement) {
  const { default: html2canvas } = await import("html2canvas-pro");
  return html2canvas(element, {
    backgroundColor: "#ffffff",
    scale: 2,
    useCORS: true,
  });
}

function downloadUrl(url: string, fileName: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
}

export function toExportFileName(name: string) {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  return slug || "relatorio";
}

export async function exportElementAsPng(
  element: HTMLElement,
  fileName: string,
) {
  const canvas = await renderCanvas(element);
  downloadUrl(canvas.toDataURL("image/png"), `${fileName}.png`);
}

type Interval = readonly [top: number, bottom: number];

/** Faixas (em px de tela) ocupadas por blocos menores que uma folha: cortar dentro delas partiria o bloco. */
function measureBlocks(
  element: HTMLElement,
  pageHeightCss: number,
): Interval[] {
  const rootTop = element.getBoundingClientRect().top;
  const blocks: Interval[] = [];
  for (const child of Array.from(element.querySelectorAll<HTMLElement>("*"))) {
    const rect = child.getBoundingClientRect();
    if (rect.height <= 0 || rect.height >= pageHeightCss) continue;
    blocks.push([rect.top - rootTop, rect.bottom - rootTop]);
  }
  return blocks;
}

/** Maior linha de corte até `limit` que não atravessa nenhum bloco; sem opção boa, corta no limite. */
function findSafeCut(blocks: Interval[], start: number, limit: number): number {
  const minimumCut = start + (limit - start) * 0.4;
  const candidates = blocks
    .flatMap(([top, bottom]) => [top, bottom])
    .filter((line) => line > minimumCut && line <= limit)
    .sort((first, second) => second - first);
  for (const line of candidates) {
    const crossesBlock = blocks.some(
      ([top, bottom]) => top < line - 0.5 && bottom > line + 0.5,
    );
    // Recuo de 2px: o arredondamento da captura deixava um fio do bloco seguinte no pé da folha.
    if (!crossesBlock) return line - CUT_BACKOFF_PX;
  }
  return limit;
}

/** Folha A4 em pé; conteúdo mais alto que uma folha continua nas seguintes, quebrando entre os blocos. */
export async function exportElementAsA4Pdf(
  element: HTMLElement,
  fileName: string,
) {
  const contentWidthMm = A4_WIDTH_MM - PAGE_MARGIN_MM * 2;
  const contentHeightMm = A4_HEIGHT_MM - PAGE_MARGIN_MM * 2;
  const cssPxPerMm = element.offsetWidth / contentWidthMm;
  const pageHeightCss = contentHeightMm * cssPxPerMm;
  const blocks = measureBlocks(element, pageHeightCss);
  // Partes marcadas com data-pdf-break-before (ex.: cada relatório da pasta) começam numa folha nova.
  const rootTop = element.getBoundingClientRect().top;
  const forcedBreaks = Array.from(
    element.querySelectorAll<HTMLElement>("[data-pdf-break-before]"),
  )
    .map((child) => child.getBoundingClientRect().top - rootTop)
    .sort((first, second) => first - second);
  const totalHeightCss = element.scrollHeight;

  const [canvas, { default: JsPdf }] = await Promise.all([
    renderCanvas(element),
    import("jspdf"),
  ]);
  const canvasPxPerCss = canvas.width / element.offsetWidth;
  const pdf = new JsPdf({ orientation: "portrait", unit: "mm", format: "a4" });

  let startCss = 0;
  let pageIndex = 0;
  while (startCss < totalHeightCss - 1) {
    const limitCss = startCss + pageHeightCss;
    const forcedBreak = forcedBreaks.find(
      (line) => line > startCss + 1 && line <= limitCss,
    );
    const endCss =
      forcedBreak ??
      (limitCss >= totalHeightCss
        ? totalHeightCss
        : findSafeCut(blocks, startCss, limitCss));
    const sourceY = Math.round(startCss * canvasPxPerCss);
    const sliceHeightPx = Math.min(
      Math.round((endCss - startCss) * canvasPxPerCss),
      canvas.height - sourceY,
    );
    if (sliceHeightPx <= 0) break;

    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = sliceHeightPx;
    slice
      .getContext("2d")
      ?.drawImage(
        canvas,
        0,
        sourceY,
        canvas.width,
        sliceHeightPx,
        0,
        0,
        canvas.width,
        sliceHeightPx,
      );
    if (pageIndex > 0) pdf.addPage();
    pdf.addImage(
      slice.toDataURL("image/png"),
      "PNG",
      PAGE_MARGIN_MM,
      PAGE_MARGIN_MM,
      contentWidthMm,
      sliceHeightPx / canvasPxPerCss / cssPxPerMm,
    );
    startCss = endCss;
    pageIndex++;
  }
  pdf.save(`${fileName}.pdf`);
}
