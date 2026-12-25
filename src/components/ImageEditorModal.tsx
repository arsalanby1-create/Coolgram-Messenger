import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Crop,
  Droplets,
  MoveUpRight,
  PenTool,
  RotateCcw,
  RotateCw,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { useTranslation } from '../lib/i18n';

type EditorTool = 'draw' | 'arrow' | 'blur' | 'text' | 'crop';

const COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#ffffff', '#0f172a'];

function dataUrlByteSize(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return dataUrl.length;
  const b64Len = dataUrl.length - comma - 1;
  return Math.max(0, Math.floor((b64Len * 3) / 4));
}

interface ImageEditorModalProps {
  open: boolean;
  dataUrl: string;
  fileName: string;
  onSave: (editedDataUrl: string, editedSize: number) => void;
  onClose: () => void;
}

export function ImageEditorModal({
  open,
  dataUrl,
  fileName,
  onSave,
  onClose,
}: ImageEditorModalProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const baseImageRef = useRef<ImageData | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const preDragRef = useRef<ImageData | null>(null);

  const [tool, setTool] = useState<EditorTool>('draw');
  const [color, setColor] = useState('#ef4444');
  const [brushSize, setBrushSize] = useState(5);
  const [canUndo, setCanUndo] = useState(false);
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(
    null
  );
  const [textInput, setTextInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });

  const loadOriginalIntoCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !dataUrl) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxDim = 1280;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxDim || h > maxDim) {
        const scale = maxDim / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      canvas.width = w;
      canvas.height = h;
      setCanvasSize({ w, h });
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const snap = ctx.getImageData(0, 0, w, h);
      baseImageRef.current = snap;
      historyRef.current = [];
      setCanUndo(false);
      setCropRect(null);
    };
    img.src = dataUrl;
  }, [dataUrl]);

  useEffect(() => {
    if (open) {
      setTool('draw');
      setTextInput('');
      setCropRect(null);
      loadOriginalIntoCanvas();
    }
  }, [open, loadOriginalIntoCanvas]);

  const pushHistory = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    try {
      const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
      historyRef.current = [...historyRef.current.slice(-14), snap];
      setCanUndo(true);
    } catch {
      // Ignore memory errors
    }
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || historyRef.current.length === 0) return;
    const prev = historyRef.current[historyRef.current.length - 1];
    historyRef.current = historyRef.current.slice(0, -1);
    canvas.width = prev.width;
    canvas.height = prev.height;
    setCanvasSize({ w: prev.width, h: prev.height });
    ctx.putImageData(prev, 0, 0);
    setCanUndo(historyRef.current.length > 0);
    setCropRect(null);
  };

  const handleReset = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !baseImageRef.current) return;
    pushHistory();
    canvas.width = baseImageRef.current.width;
    canvas.height = baseImageRef.current.height;
    setCanvasSize({ w: baseImageRef.current.width, h: baseImageRef.current.height });
    ctx.putImageData(baseImageRef.current, 0, 0);
    setCropRect(null);
  };

  const handleRotate = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    pushHistory();
    const tmp = document.createElement('canvas');
    tmp.width = canvas.width;
    tmp.height = canvas.height;
    tmp.getContext('2d')?.drawImage(canvas, 0, 0);
    const nextW = tmp.height;
    const nextH = tmp.width;
    canvas.width = nextW;
    canvas.height = nextH;
    setCanvasSize({ w: nextW, h: nextH });
    ctx.save();
    ctx.translate(nextW / 2, nextH / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(tmp, -tmp.width / 2, -tmp.height / 2);
    ctx.restore();
    setCropRect(null);
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(canvas.width, (e.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(canvas.height, (e.clientY - rect.top) * scaleY)),
    };
  };

  const applyMosaicAt = (cx: number, cy: number, radius: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const blockSize = Math.max(10, Math.round(canvas.width / 64));
    const startX = Math.max(0, Math.floor((cx - radius) / blockSize) * blockSize);
    const startY = Math.max(0, Math.floor((cy - radius) / blockSize) * blockSize);
    const endX = Math.min(canvas.width, Math.ceil((cx + radius) / blockSize) * blockSize);
    const endY = Math.min(canvas.height, Math.ceil((cy + radius) / blockSize) * blockSize);
    for (let y = startY; y < endY; y += blockSize) {
      for (let x = startX; x < endX; x += blockSize) {
        const bw = Math.min(blockSize, canvas.width - x);
        const bh = Math.min(blockSize, canvas.height - y);
        if (bw <= 0 || bh <= 0) continue;
        const d = ctx.getImageData(x, y, bw, bh).data;
        let r = 0;
        let g = 0;
        let b = 0;
        const count = Math.max(1, d.length / 4);
        for (let i = 0; i < d.length; i += 4) {
          r += d[i];
          g += d[i + 1];
          b += d[i + 2];
        }
        ctx.fillStyle = `rgb(${Math.round(r / count)},${Math.round(g / count)},${Math.round(
          b / count
        )})`;
        ctx.fillRect(x, y, bw, bh);
      }
    }
  };

  const drawArrow = (
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    strokeColor: string,
    lineW: number
  ) => {
    const headLen = Math.max(14, lineW * 3.8);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    ctx.lineWidth = lineW;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - Math.PI / 6),
      y2 - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + Math.PI / 6),
      y2 - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    if (tool === 'text') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    dragStartRef.current = pt;

    if (tool === 'draw') {
      pushHistory();
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, brushSize * (canvas.width / 520));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
      ctx.stroke();
      ctx.restore();
    } else if (tool === 'blur') {
      pushHistory();
      const radius = Math.max(20, brushSize * (canvas.width / 170));
      applyMosaicAt(pt.x, pt.y, radius);
    } else if (tool === 'arrow') {
      pushHistory();
      preDragRef.current = ctx.getImageData(0, 0, canvas.width, canvas.height);
    } else if (tool === 'crop') {
      setCropRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStartRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pt = getCanvasPoint(e);

    if (tool === 'draw') {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, brushSize * (canvas.width / 520));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(dragStartRef.current.x, dragStartRef.current.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.restore();
      dragStartRef.current = pt;
    } else if (tool === 'blur') {
      const radius = Math.max(20, brushSize * (canvas.width / 170));
      applyMosaicAt(pt.x, pt.y, radius);
      dragStartRef.current = pt;
    } else if (tool === 'arrow' && preDragRef.current) {
      ctx.putImageData(preDragRef.current, 0, 0);
      drawArrow(
        ctx,
        dragStartRef.current.x,
        dragStartRef.current.y,
        pt.x,
        pt.y,
        color,
        Math.max(3, brushSize * (canvas.width / 480))
      );
    } else if (tool === 'crop') {
      const sx = dragStartRef.current.x;
      const sy = dragStartRef.current.y;
      setCropRect({
        x: Math.min(sx, pt.x),
        y: Math.min(sy, pt.y),
        w: Math.abs(pt.x - sx),
        h: Math.abs(pt.y - sy),
      });
    }
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
    preDragRef.current = null;
  };

  const handleAddText = () => {
    const clean = textInput.trim();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!clean || !canvas || !ctx) return;
    pushHistory();
    const fontSize = Math.max(22, Math.round(canvas.width / 15));
    ctx.save();
    ctx.font = `700 ${fontSize}px "Vazirmatn", "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(4, Math.round(fontSize * 0.16));
    ctx.strokeStyle = color === '#0f172a' ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.72)';
    ctx.strokeText(clean, canvas.width / 2, canvas.height / 2);
    ctx.fillStyle = color;
    ctx.fillText(clean, canvas.width / 2, canvas.height / 2);
    ctx.restore();
    setTextInput('');
  };

  const handleApplyCrop = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !cropRect || cropRect.w < 20 || cropRect.h < 20) return;
    const sx = Math.max(0, Math.round(cropRect.x));
    const sy = Math.max(0, Math.round(cropRect.y));
    const sw = Math.round(Math.min(cropRect.w, canvas.width - sx));
    const sh = Math.round(Math.min(cropRect.h, canvas.height - sy));
    if (sw < 1 || sh < 1) return;
    pushHistory();
    const cropped = ctx.getImageData(sx, sy, sw, sh);
    canvas.width = sw;
    canvas.height = sh;
    setCanvasSize({ w: sw, h: sh });
    ctx.putImageData(cropped, 0, 0);
    setCropRect(null);
    setTool('draw');
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      let quality = 0.88;
      let targetCanvas = canvas;
      let out = targetCanvas.toDataURL('image/jpeg', quality);
      // Ensure output fits comfortably inside Firestore message payload limit
      while (out.length > 760_000 && quality > 0.45) {
        quality -= 0.1;
        out = targetCanvas.toDataURL('image/jpeg', quality);
      }
      // If still too large at minimum quality, downscale dimensions progressively
      let scale = 0.82;
      while (out.length > 760_000 && Math.max(targetCanvas.width, targetCanvas.height) > 480) {
        const scaled = document.createElement('canvas');
        scaled.width = Math.max(1, Math.round(canvas.width * scale));
        scaled.height = Math.max(1, Math.round(canvas.height * scale));
        scaled.getContext('2d')?.drawImage(canvas, 0, 0, scaled.width, scaled.height);
        targetCanvas = scaled;
        out = targetCanvas.toDataURL('image/jpeg', 0.6);
        scale *= 0.8;
      }
      onSave(out, dataUrlByteSize(out));
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const canvasW = canvasSize.w;
  const canvasH = canvasSize.h;

  return (
    <div className="fixed inset-0 z-50 bg-black/88 backdrop-blur-sm flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-white/10 text-white shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h3 className="text-sm font-bold truncate">{t.imgEditorTitle}</h3>
            <p className="text-[11px] text-white/60 truncate">{fileName}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            title={t.imgEditorUndo}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer disabled:opacity-35"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleReset}
            title={t.imgEditorReset}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="h-9 px-4 rounded-full bg-[var(--tg-accent)] hover:bg-[var(--tg-accent-hover)] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{t.imgEditorSave}</span>
          </button>
        </div>
      </div>

      {/* Canvas Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden select-none">
        <div className="relative max-w-full max-h-full flex items-center justify-center">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="max-w-full max-h-[66dvh] rounded-xl shadow-2xl touch-none cursor-crosshair bg-slate-900"
          />
          {tool === 'crop' && cropRect && cropRect.w > 6 && cropRect.h > 6 && (
            <div
              style={{
                left: `${(cropRect.x / canvasW) * 100}%`,
                top: `${(cropRect.y / canvasH) * 100}%`,
                width: `${(cropRect.w / canvasW) * 100}%`,
                height: `${(cropRect.h / canvasH) * 100}%`,
              }}
              className="pointer-events-none absolute border-2 border-dashed border-amber-400 bg-amber-400/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
            />
          )}
        </div>
      </div>

      {/* Controls Footer */}
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="px-4 pt-3 pb-4 border-t border-white/10 bg-[#0F172A]/90 space-y-2.5 shrink-0"
      >
        {/* Contextual hint / sub-controls */}
        {tool === 'text' && (
          <div className="flex items-center gap-2 max-w-lg mx-auto">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddText();
              }}
              placeholder={t.imgEditorTextPlaceholder}
              className="flex-1 h-9 px-3 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder:text-white/50 focus:outline-none focus:border-[var(--tg-accent)]"
            />
            <button
              type="button"
              onClick={handleAddText}
              disabled={!textInput.trim()}
              className="h-9 px-3.5 rounded-xl bg-[var(--tg-accent)] text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              {t.imgEditorAddText}
            </button>
          </div>
        )}

        {tool === 'blur' && (
          <div className="text-center text-[11px] text-amber-300">{t.imgEditorBlurHint}</div>
        )}

        {tool === 'crop' && (
          <div className="flex items-center justify-center gap-3">
            <span className="text-[11px] text-white/70">{t.imgEditorCropHint}</span>
            {cropRect && cropRect.w >= 20 && cropRect.h >= 20 && (
              <button
                type="button"
                onClick={handleApplyCrop}
                className="h-8 px-3 rounded-full bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
              >
                {t.imgEditorApplyCrop}
              </button>
            )}
          </div>
        )}

        {/* Color & Size row */}
        {(tool === 'draw' || tool === 'arrow' || tool === 'text' || tool === 'blur') && (
          <div className="flex items-center justify-center gap-3 flex-wrap">
            {tool !== 'blur' && (
              <div className="flex items-center gap-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                      color === c ? 'ring-2 ring-white scale-110' : 'opacity-80 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            )}
            {tool !== 'text' && (
              <input
                type="range"
                min={2}
                max={16}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-28 accent-[var(--tg-accent)] cursor-pointer"
              />
            )}
          </div>
        )}

        {/* Tool Picker */}
        <div className="flex items-center justify-center gap-2 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'draw', icon: <PenTool className="w-4 h-4" />, label: t.imgEditorDraw },
              { id: 'arrow', icon: <MoveUpRight className="w-4 h-4" />, label: t.imgEditorArrow },
              { id: 'blur', icon: <Droplets className="w-4 h-4" />, label: t.imgEditorBlur },
              { id: 'text', icon: <Type className="w-4 h-4" />, label: t.imgEditorText },
              { id: 'crop', icon: <Crop className="w-4 h-4" />, label: t.imgEditorCrop },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTool(item.id);
                if (item.id !== 'crop') setCropRect(null);
              }}
              className={`h-9 px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                tool === item.id
                  ? 'bg-[var(--tg-accent)] text-white'
                  : 'bg-white/10 text-white/80 hover:bg-white/20'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={handleRotate}
            className="h-9 px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer bg-white/10 text-white/80 hover:bg-white/20"
          >
            <RotateCw className="w-4 h-4" />
            <span>{t.imgEditorRotate}</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
