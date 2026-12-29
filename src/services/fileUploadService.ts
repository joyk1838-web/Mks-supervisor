export interface UploadedFileResult {
  url: string;
  id: string;
  fileName: string;
  sizeBytes?: number;
}

export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 1080,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

export async function uploadEvidencePhoto(file: File): Promise<UploadedFileResult> {
  const compressed = await compressImageFileToDataUrl(file, 1080, 0.76);
  const res = await fetch('/api/upload-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base64: compressed,
      contentType: 'image/jpeg'
    })
  });
  const json = await res.json();
  if (!res.ok || !json?.url) {
    throw new Error(json?.error || 'Failed to upload evidence photo.');
  }
  return {
    url: json.url,
    id: json.id,
    fileName: file.name
  };
}

export async function uploadPermanentDocument(
  file: File,
  moduleName: string
): Promise<UploadedFileResult> {
  let contentType = file.type || 'application/pdf';
  if (!file.type) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pptx')) {
      contentType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    } else if (lower.endsWith('.ppt')) {
      contentType = 'application/vnd.ms-powerpoint';
    } else if (lower.endsWith('.docx')) {
      contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    } else if (lower.endsWith('.xlsx')) {
      contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }
  }

  let dataUrl = '';
  if (contentType.startsWith('image/')) {
    dataUrl = await compressImageFileToDataUrl(file, 1280, 0.8);
    contentType = 'image/jpeg';
  } else {
    dataUrl = await readFileAsDataUrl(file);
  }

  const res = await fetch('/api/upload-document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base64: dataUrl,
      contentType,
      fileName: file.name,
      module: moduleName
    })
  });
  const json = await res.json();
  if (!res.ok || !json?.url) {
    throw new Error(json?.error || 'Document upload failed.');
  }
  return {
    url: json.url,
    id: json.id,
    fileName: json.fileName || file.name,
    sizeBytes: json.sizeBytes
  };
}
