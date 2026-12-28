import React, { useEffect, useMemo, useRef } from 'react';
import { Camera, Image as ImageIcon, X } from 'lucide-react';

interface PhotoCaptureInputProps {
  files: File[];
  onChange: (files: File[]) => void;
  multiple?: boolean;
  label?: string;
}

export const PhotoCaptureInput: React.FC<PhotoCaptureInputProps> = ({
  files,
  onChange,
  multiple = true,
  label = 'Zdjęcia przedmiotu',
}) => {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const previews = useMemo(
    () => files.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [files]
  );

  useEffect(() => {
    return () => {
      for (const p of previews) {
        URL.revokeObjectURL(p.url);
      }
    };
  }, [previews]);

  const handleSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;
    if (multiple) {
      onChange([...files, ...selected]);
    } else {
      onChange([selected[0]]);
    }
    e.target.value = '';
  };

  const removeAt = (idx: number) => {
    onChange(files.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-3">
      {label && <span className="label">{label}</span>}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50/70 py-4 px-3 text-brand-800 font-semibold text-sm active:scale-[0.98] hover:bg-brand-50 transition"
        >
          <Camera className="w-6 h-6" />
          <span>Zrób zdjęcie</span>
        </button>

        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-white py-4 px-3 text-slate-700 font-semibold text-sm active:scale-[0.98] hover:bg-slate-50 transition"
        >
          <ImageIcon className="w-6 h-6" />
          <span>Wybierz z galerii</span>
        </button>
      </div>

      {/* capture="environment" uruchamia tylną kamerę bezpośrednio w Safari na iPhone */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleSelected}
        className="hidden"
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        multiple={multiple}
        onChange={handleSelected}
        className="hidden"
      />

      {previews.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 pt-1">
          {previews.map(({ file, url }, idx) => (
            <div key={`${file.name}-${file.lastModified}-${idx}`} className="relative rounded-xl overflow-hidden aspect-square bg-slate-100 border border-slate-200">
              <img src={url} alt={file.name} className="w-full h-full object-cover" />
              {idx === 0 && multiple && (
                <span className="absolute bottom-1 left-1 text-[10px] font-bold bg-slate-900/75 text-white px-1.5 py-0.5 rounded-md">
                  Główne
                </span>
              )}
              <button
                type="button"
                onClick={() => removeAt(idx)}
                className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/70 text-white flex items-center justify-center hover:bg-rose-600 transition"
                aria-label="Usuń zdjęcie"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
