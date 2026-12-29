import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

/**
 * Converts image elements to data URIs or removes CORS-tainted images before canvas rendering
 */
async function sanitizeImagesInElement(container: HTMLElement): Promise<void> {
  const images = Array.from(container.querySelectorAll('img'));

  await Promise.all(
    images.map(async (img) => {
      const src = img.getAttribute('src');
      if (!src) return;

      // If it's already a base64 data URI, it's safe
      if (src.startsWith('data:')) {
        return;
      }

      // Attempt to convert external image URL to base64 Data URL via fetch or canvas
      try {
        const dataUrl = await fetchImageDataUrl(src);
        if (dataUrl) {
          img.src = dataUrl;
        } else {
          // Fallback if image cannot be loaded cleanly without CORS issues
          replaceImageWithFallback(img);
        }
      } catch {
        replaceImageWithFallback(img);
      }
    })
  );
}

/**
 * Helper to fetch image as data URL
 */
async function fetchImageDataUrl(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 200;
        canvas.height = img.naturalHeight || img.height || 80;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png'));
          return;
        }
      } catch {
        // Tainted canvas
      }
      resolve(null);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Replaces an un-CORSable image with a clean text / border box fallback
 */
function replaceImageWithFallback(img: HTMLImageElement) {
  const fallbackDiv = document.createElement('div');
  fallbackDiv.style.display = 'inline-flex';
  fallbackDiv.style.alignItems = 'center';
  fallbackDiv.style.gap = '8px';
  fallbackDiv.style.padding = '6px 12px';
  fallbackDiv.style.backgroundColor = '#0f172a';
  fallbackDiv.style.color = '#ffffff';
  fallbackDiv.style.borderRadius = '6px';
  fallbackDiv.style.fontFamily = 'sans-serif';

  const titleSpan = document.createElement('span');
  titleSpan.style.fontWeight = '900';
  titleSpan.style.fontSize = '16px';
  titleSpan.style.color = '#ffffff';
  titleSpan.style.letterSpacing = '-0.02em';
  titleSpan.textContent = 'NETTOYAGE';

  const badgeSpan = document.createElement('span');
  badgeSpan.style.fontSize = '10px';
  badgeSpan.style.fontWeight = '800';
  badgeSpan.style.backgroundColor = '#38bdf8';
  badgeSpan.style.color = '#0f172a';
  badgeSpan.style.padding = '2px 6px';
  badgeSpan.style.borderRadius = '4px';
  badgeSpan.style.textTransform = 'uppercase';
  badgeSpan.textContent = 'STATION';

  fallbackDiv.appendChild(titleSpan);
  fallbackDiv.appendChild(badgeSpan);

  if (img.parentNode) {
    img.parentNode.replaceChild(fallbackDiv, img);
  }
}

export async function exportElementToPdf(
  element: HTMLElement,
  filename: string = 'Leave_Application.pdf'
): Promise<boolean> {
  let clone: HTMLElement | null = null;
  try {
    // 1. Create a dedicated off-screen clone container
    clone = element.cloneNode(true) as HTMLElement;
    clone.style.position = 'fixed';
    clone.style.left = '-9999px';
    clone.style.top = '0px';
    clone.style.width = '210mm';
    clone.style.minHeight = '297mm';
    clone.style.backgroundColor = '#ffffff';
    clone.style.boxShadow = 'none';
    clone.style.margin = '0';
    clone.style.padding = '15mm';
    clone.style.zIndex = '-99999';
    clone.style.boxSizing = 'border-box';
    document.body.appendChild(clone);

    // 2. Sanitize all images in the clone BEFORE rendering with html2canvas
    await sanitizeImagesInElement(clone);

    // 3. Render canvas cleanly
    const canvas = await html2canvas(clone, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      logging: false,
      backgroundColor: '#ffffff'
    });

    // 4. Remove clone from DOM
    if (clone && clone.parentNode) {
      clone.parentNode.removeChild(clone);
      clone = null;
    }

    // 5. Build A4 PDF
    const imgData = canvas.toDataURL('image/jpeg', 0.98);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    const pdfWidth = 210;
    const pdfHeight = 297;
    const imgHeight = (canvas.height * pdfWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = 0;

    // First Page
    pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeight, undefined, 'FAST');
    heightLeft -= pdfHeight;

    // Additional pages if content exceeds A4 height
    while (heightLeft >= 5) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeight, undefined, 'FAST');
      heightLeft -= pdfHeight;
    }

    pdf.save(filename);
    return true;
  } catch (err) {
    console.error('PDF export failed:', err);
    if (clone && clone.parentNode) {
      clone.parentNode.removeChild(clone);
    }
    return false;
  }
}

