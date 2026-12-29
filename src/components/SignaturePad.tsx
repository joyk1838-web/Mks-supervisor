import React, { useRef } from 'react';
import SignatureCanvas from 'react-signature-canvas';
import { RotateCcw } from 'lucide-react';

interface SignaturePadProps {
  onSave: (signature: string) => void;
  lang?: 'en' | 'bn';
  onCancel?: () => void;
}

export default function SignaturePad({ onSave, lang = 'en', onCancel }: SignaturePadProps) {
  const sigCanvas = useRef<SignatureCanvas>(null);

  const clear = () => {
    sigCanvas.current?.clear();
    onSave('');
  };

  const handleEnd = () => {
    if (sigCanvas.current) {
      onSave(sigCanvas.current.getTrimmedCanvas().toDataURL('image/png'));
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center mb-1">
        <label className="text-[10px] font-black uppercase text-slate-400">
          {lang === 'en' ? 'E-Signature (Sign with finger)' : 'ই-স্বাক্ষর (আঙুল দিয়ে স্বাক্ষর করুন)'}
        </label>
        <button 
          type="button" 
          onClick={clear}
          className="text-[10px] font-black uppercase text-rose-500 flex items-center gap-1 hover:bg-rose-50 px-2 py-1 rounded-lg transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          {lang === 'en' ? 'Clear' : 'মুছে ফেলুন'}
        </button>
      </div>
      <div className="bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl overflow-hidden touch-none">
        <SignatureCanvas 
          ref={sigCanvas}
          onEnd={handleEnd}
          penColor="#0f172a"
          canvasProps={{
            className: "w-full min-h-[150px] cursor-crosshair",
            style: { width: '100%', height: '150px' }
          }}
        />
      </div>
    </div>
  );
}
