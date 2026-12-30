"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { MinusIcon, PencilIcon, PlusIcon, RotateCwIcon, SmileIcon, Trash2Icon, TypeIcon, Undo2Icon } from "lucide-react";

// Edição do Foto Totem antes de salvar (spec 0213, RF-4): emojis, desenho a dedo e texto por cima da foto.
// Tudo é guardado em frações do tamanho da foto, então a tela e a imagem final saem iguais.

const EMOJIS = ["😀", "😂", "😍", "🥳", "😎", "🤩", "😘", "🤪", "❤️", "🔥", "✨", "🎉", "🎈", "🎂", "🌟", "👑", "🚀", "🪐", "👍", "🙌", "💯", "🌈", "📸", "🌸"];
const COLORS = ["#ffffff", "#111827", "#ef4444", "#facc15", "#22c55e", "#3b82f6"];
const STROKE_WIDTHS = [0.008, 0.016, 0.03];
const MAX_ITEMS = 30;
const EMOJI_SIZE = 0.14;
const TEXT_SIZE = 0.07;

export type EditItem = { id: string; kind: "emoji" | "text"; content: string; color: string; x: number; y: number; scale: number; rotation: number };
export type EditStroke = { color: string; width: number; points: { x: number; y: number }[] };
export type PhotoEdits = { items: EditItem[]; strokes: EditStroke[] };
type Tool = "emoji" | "draw" | "text";
type HistoryEntry = { kind: "item"; id: string } | { kind: "stroke" };

/** Desenha a edição numa imagem do tamanho final (usado na montagem da foto). */
export function drawPhotoEdits(context: CanvasRenderingContext2D, edits: PhotoEdits, width: number, height: number) {
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const stroke of edits.strokes) {
    if (stroke.points.length === 0) continue;
    context.strokeStyle = stroke.color;
    context.lineWidth = stroke.width * width;
    context.beginPath();
    stroke.points.forEach((point, index) => (index === 0 ? context.moveTo(point.x * width, point.y * height) : context.lineTo(point.x * width, point.y * height)));
    if (stroke.points.length === 1) context.lineTo(stroke.points[0].x * width + 0.1, stroke.points[0].y * height);
    context.stroke();
  }
  for (const item of edits.items) {
    const fontSize = (item.kind === "emoji" ? EMOJI_SIZE : TEXT_SIZE) * item.scale * width;
    context.save();
    context.translate(item.x * width, item.y * height);
    context.rotate((item.rotation * Math.PI) / 180);
    context.font = `${item.kind === "text" ? "800" : "400"} ${fontSize}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    if (item.kind === "text") {
      context.lineWidth = fontSize * 0.12;
      context.strokeStyle = item.color === "#111827" ? "#ffffff" : "#111827";
      context.strokeText(item.content, 0, 0);
      context.fillStyle = item.color;
    }
    context.fillText(item.content, 0, 0);
    context.restore();
  }
  context.restore();
}

export function PhotoEditor({
  photoDataUrl,
  frameSource,
  aspect,
  widthStyle,
  editSeconds,
  buttonStyle,
  onDone,
}: {
  photoDataUrl: string;
  frameSource: string | null;
  aspect: string;
  widthStyle: string;
  editSeconds: number;
  buttonStyle: { backgroundColor: string; color: string };
  /** `null` = pulou a edição. */
  onDone: (edits: PhotoEdits | null) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const [color, setColor] = useState(COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState(STROKE_WIDTHS[1]);
  const [items, setItems] = useState<EditItem[]>([]);
  const [strokes, setStrokes] = useState<EditStroke[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [typedText, setTypedText] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(editSeconds);
  const drawingRef = useRef<EditStroke | null>(null);
  const nextIdRef = useRef(0);
  const dragRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const editsRef = useRef<PhotoEdits>({ items, strokes });
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    editsRef.current = { items, strokes };
    onDoneRef.current = onDone;
  });

  // Tempo máximo: salva o que já foi feito, para ninguém prender o totem.
  useEffect(() => {
    const tick = window.setInterval(() => setSecondsLeft((current) => current - 1), 1000);
    return () => window.clearInterval(tick);
  }, []);
  useEffect(() => {
    if (secondsLeft <= 0) onDoneRef.current(editsRef.current);
  }, [secondsLeft]);

  // Redesenha os traços no canvas da tela sempre que mudam.
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = stage.clientWidth * ratio;
    canvas.height = stage.clientHeight * ratio;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawPhotoEdits(context, { items: [], strokes }, canvas.width, canvas.height);
  }, [strokes]);

  const pointFrom = (event: ReactPointerEvent) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)), y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) };
  };

  const addItem = (kind: EditItem["kind"], content: string) => {
    if (items.length >= MAX_ITEMS || !content.trim()) return;
    nextIdRef.current += 1;
    const id = `item-${nextIdRef.current}`;
    setItems((current) => [...current, { id, kind, content, color, x: 0.5, y: kind === "text" ? 0.3 : 0.5, scale: 1, rotation: 0 }]);
    setHistory((current) => [...current, { kind: "item", id }]);
    setSelectedId(id);
  };

  const updateItem = (id: string, patch: Partial<EditItem>) => setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((current) => current.slice(0, -1));
    if (last.kind === "stroke") setStrokes((current) => current.slice(0, -1));
    else {
      setItems((current) => current.filter((item) => item.id !== last.id));
      if (selectedId === last.id) setSelectedId(null);
    }
  };

  const handleStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (tool !== "draw") {
      setSelectedId(null);
      return;
    }
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drawingRef.current = { color, width: strokeWidth, points: [pointFrom(event)] };
    setStrokes((current) => [...current, drawingRef.current as EditStroke]);
  };

  const handleStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag) {
      const point = pointFrom(event);
      updateItem(drag.id, { x: point.x - drag.offsetX, y: point.y - drag.offsetY });
      return;
    }
    const stroke = drawingRef.current;
    if (!stroke) return;
    const nextStroke = { ...stroke, points: [...stroke.points, pointFrom(event)] };
    drawingRef.current = nextStroke;
    setStrokes((current) => [...current.slice(0, -1), nextStroke]);
  };

  const handleStagePointerUp = () => {
    if (drawingRef.current) setHistory((current) => [...current, { kind: "stroke" }]);
    drawingRef.current = null;
    dragRef.current = null;
  };

  const handleItemPointerDown = (event: ReactPointerEvent<HTMLDivElement>, item: EditItem) => {
    if (tool === "draw") return;
    event.stopPropagation();
    stageRef.current?.setPointerCapture(event.pointerId);
    const point = pointFrom(event);
    dragRef.current = { id: item.id, offsetX: point.x - item.x, offsetY: point.y - item.y };
    setSelectedId(item.id);
  };

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const toolButton = (value: Tool, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      onClick={() => setTool((current) => (current === value ? null : value))}
      className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-base font-bold ${tool === value ? "bg-white text-slate-900" : "bg-white/15"}`}
    >
      {icon} {label}
    </button>
  );

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <p className="text-2xl font-extrabold">Deixe do seu jeito!</p>
      <div
        ref={stageRef}
        className="relative touch-none select-none overflow-hidden rounded-3xl bg-black shadow-2xl [container-type:inline-size]"
        style={{ aspectRatio: aspect, width: widthStyle }}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
      >
        <img src={photoDataUrl} alt="Sua foto" className="pointer-events-none absolute inset-0 size-full object-cover" />
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 size-full" />
        {items.map((item) => (
          <div
            key={item.id}
            onPointerDown={(event) => handleItemPointerDown(event, item)}
            className={`absolute cursor-move whitespace-nowrap leading-none ${item.id === selectedId ? "rounded-lg outline-2 outline-dashed outline-white/90" : ""}`}
            style={{
              left: `${item.x * 100}%`,
              top: `${item.y * 100}%`,
              transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
              fontSize: `${(item.kind === "emoji" ? EMOJI_SIZE : TEXT_SIZE) * item.scale * 100}cqw`,
              fontWeight: item.kind === "text" ? 800 : 400,
              color: item.color,
              WebkitTextStroke: item.kind === "text" ? `0.06em ${item.color === "#111827" ? "#ffffff" : "#111827"}` : undefined,
              paintOrder: "stroke fill",
            }}
          >
            {item.content}
          </div>
        ))}
        {/* A moldura fica por cima da edição (RF-5): é como a foto vai sair. */}
        {frameSource ? <img src={frameSource} alt="" className="pointer-events-none absolute inset-0 size-full" /> : null}
        <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/50 px-2 py-0.5 text-xs font-semibold text-white tabular-nums">{secondsLeft}s</span>
      </div>

      {selected ? (
        <div className="flex items-center gap-2 rounded-full bg-black/40 px-2 py-1">
          <button type="button" aria-label="Diminuir" onClick={() => updateItem(selected.id, { scale: Math.max(0.4, selected.scale - 0.2) })} className="rounded-full bg-white/15 p-2">
            <MinusIcon className="size-5" />
          </button>
          <button type="button" aria-label="Aumentar" onClick={() => updateItem(selected.id, { scale: Math.min(4, selected.scale + 0.2) })} className="rounded-full bg-white/15 p-2">
            <PlusIcon className="size-5" />
          </button>
          <button type="button" aria-label="Girar" onClick={() => updateItem(selected.id, { rotation: (selected.rotation + 15) % 360 })} className="rounded-full bg-white/15 p-2">
            <RotateCwIcon className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Apagar"
            onClick={() => {
              setItems((current) => current.filter((item) => item.id !== selected.id));
              setSelectedId(null);
            }}
            className="rounded-full bg-red-500/80 p-2"
          >
            <Trash2Icon className="size-5" />
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-center gap-2">
        {toolButton("emoji", "Emojis", <SmileIcon className="size-5" />)}
        {toolButton("draw", "Desenhar", <PencilIcon className="size-5" />)}
        {toolButton("text", "Texto", <TypeIcon className="size-5" />)}
        <button type="button" onClick={undo} disabled={history.length === 0} className="flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-base font-bold disabled:opacity-40">
          <Undo2Icon className="size-5" /> Desfazer
        </button>
      </div>

      {tool === "emoji" ? (
        <div className="grid max-w-md grid-cols-8 gap-1 rounded-2xl bg-black/30 p-2">
          {EMOJIS.map((emoji) => (
            <button key={emoji} type="button" onClick={() => addItem("emoji", emoji)} className="rounded-lg p-1 text-3xl active:scale-90">
              {emoji}
            </button>
          ))}
        </div>
      ) : null}

      {tool === "draw" || tool === "text" ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {COLORS.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Cor ${swatch}`}
              onClick={() => setColor(swatch)}
              className={`size-9 rounded-full border-2 ${color === swatch ? "border-white ring-2 ring-white/60" : "border-white/40"}`}
              style={{ backgroundColor: swatch }}
            />
          ))}
          {tool === "draw"
            ? STROKE_WIDTHS.map((width, index) => (
                <button key={width} type="button" onClick={() => setStrokeWidth(width)} className={`grid size-9 place-items-center rounded-full ${strokeWidth === width ? "bg-white" : "bg-white/15"}`} aria-label={`Espessura ${index + 1}`}>
                  <span className="rounded-full" style={{ width: 6 + index * 6, height: 6 + index * 6, backgroundColor: strokeWidth === width ? "#111827" : "#ffffff" }} />
                </button>
              ))
            : null}
        </div>
      ) : null}

      {tool === "text" ? (
        <form
          className="flex w-full max-w-md gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            addItem("text", typedText.trim().slice(0, 40));
            setTypedText("");
          }}
        >
          <input value={typedText} onChange={(event) => setTypedText(event.target.value)} maxLength={40} placeholder="Escreva aqui" className="min-w-0 flex-1 rounded-full bg-white px-4 py-3 text-lg text-slate-900 outline-none" />
          <button type="submit" disabled={!typedText.trim()} className="rounded-full px-5 py-3 text-lg font-bold disabled:opacity-50" style={buttonStyle}>
            Pôr
          </button>
        </form>
      ) : null}

      {/* Sempre à vista: no celular a página rola e o Salvar não pode sumir embaixo das ferramentas. */}
      <div className="sticky bottom-0 z-20 -mx-4 mt-1 flex w-[calc(100%+2rem)] items-center justify-center gap-3 bg-gradient-to-t from-black/80 via-black/55 to-transparent px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-6">
        <button type="button" onClick={() => onDone(null)} className="rounded-full border-2 border-white/80 bg-black/30 px-8 py-4 text-xl font-bold">
          Pular
        </button>
        <button type="button" onClick={() => onDone({ items, strokes })} className="rounded-full px-10 py-4 text-xl font-extrabold shadow-lg" style={buttonStyle}>
          Salvar
        </button>
      </div>
    </div>
  );
}
