import React from 'react';
import { Package } from 'lucide-react';
import { useSignedUrl } from '../hooks/useSignedUrl';

interface SmartImageProps {
  storagePath: string | null | undefined;
  alt: string;
  className?: string;
  fallbackIconClass?: string;
}

export const SmartImage: React.FC<SmartImageProps> = ({
  storagePath,
  alt,
  className = 'w-16 h-16 rounded-xl object-cover',
  fallbackIconClass = 'w-6 h-6 text-slate-300',
}) => {
  const url = useSignedUrl(storagePath);

  if (!storagePath || !url) {
    return (
      <div className={`${className} bg-slate-100 flex items-center justify-center shrink-0`}>
        <Package className={fallbackIconClass} />
      </div>
    );
  }

  return <img src={url} alt={alt} className={`${className} bg-slate-100 shrink-0`} loading="lazy" />;
};
