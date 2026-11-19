"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Image as ImageIcon, Loader2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface ImageUploaderProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
  folder?: string;
  recommendedResolution?: string;
  hint?: string;
  minWidth?: number;
  minHeight?: number;
}

export default function ImageUploader({
  label,
  value,
  onChange,
  folder = "general",
  recommendedResolution,
  hint,
  minWidth = 256,
  minHeight = 256
}: ImageUploaderProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detectedDims, setDetectedDims] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    setDetectedDims(null);
  }, [value]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop() || "jpg";
      const filePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("barbershop-media")
        .upload(filePath, file, { upsert: true });

      if (uploadError) {
        setError(uploadError.message);
        return;
      }

      const { data } = supabase.storage.from("barbershop-media").getPublicUrl(filePath);
      onChange(data.publicUrl);
    } catch {
      setError("Falha ao enviar imagem.");
    } finally {
      setUploading(false);
    }
  }

  const isLowRes =
    detectedDims !== null && (detectedDims.w < minWidth || detectedDims.h < minHeight);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-xs font-semibold text-gray-300">{label}</label>
        {recommendedResolution && (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-brass/15 text-brass border border-brass/30">
            Ideal: {recommendedResolution}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <div className="w-11 h-9 rounded-lg bg-ink-900 border border-line overflow-hidden flex items-center justify-center shrink-0">
          {value ? (
            <img
              src={value}
              alt={label}
              onLoad={(e) =>
                setDetectedDims({
                  w: e.currentTarget.naturalWidth,
                  h: e.currentTarget.naturalHeight
                })
              }
              onError={() => setDetectedDims(null)}
              className="w-full h-full object-cover"
            />
          ) : (
            <ImageIcon className="w-4 h-4 text-gray-600" />
          )}
        </div>

        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://... ou envie uma imagem"
          className="flex-1 min-w-0 rounded-xl bg-ink-900 border border-line px-3 py-2 text-xs text-white focus:outline-none focus:border-brass"
        />

        <label className="cursor-pointer px-3 py-2 rounded-xl bg-ink-800 border border-line hover:border-brass text-xs font-semibold flex items-center gap-1.5 shrink-0">
          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          {uploading ? "Enviando..." : "Upload"}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
            disabled={uploading}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {hint ? <span className="text-gray-500">{hint}</span> : <span />}
        {detectedDims && (
          <span
            className={`inline-flex items-center gap-1 font-semibold ${
              isLowRes ? "text-amber-400" : "text-emerald-400"
            }`}
          >
            {isLowRes ? (
              <AlertTriangle className="w-3 h-3" />
            ) : (
              <CheckCircle2 className="w-3 h-3" />
            )}
            Capturada: {detectedDims.w} × {detectedDims.h} px
            {isLowRes ? ` (mín. ${minWidth}×${minHeight})` : ""}
          </span>
        )}
      </div>

      {error && <p className="text-[11px] text-red-400">{error}</p>}
    </div>
  );
}
