export const createNettoyageLogoDataUrl = (): string => {
  if (typeof document === 'undefined') return '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const blue = '#0b4068';
    const black = '#000000';
    const gray = '#666666';

    ctx.clearRect(0, 0, 1000, 300);

    // 1. Vacuum cleaner icon on left
    ctx.fillStyle = blue;
    // Base nozzle
    ctx.beginPath();
    ctx.moveTo(15, 190);
    ctx.lineTo(110, 190);
    ctx.lineTo(125, 215);
    ctx.lineTo(0, 215);
    ctx.closePath();
    ctx.fill();

    // Body
    ctx.beginPath();
    ctx.ellipse(55, 140, 35, 48, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Wheel
    ctx.fillStyle = blue;
    ctx.beginPath();
    ctx.arc(68, 168, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Hose pipe curving up to form N left-stem
    ctx.strokeStyle = blue;
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(70, 110);
    ctx.lineTo(70, 50);
    ctx.bezierCurveTo(70, 18, 120, 18, 120, 50);
    ctx.lineTo(120, 205);
    ctx.stroke();

    // Inner white highlight
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(70, 108);
    ctx.lineTo(70, 50);
    ctx.bezierCurveTo(70, 22, 120, 22, 120, 50);
    ctx.lineTo(120, 203);
    ctx.stroke();

    // 2. Text: Nettoyage
    ctx.font = 'bold 110px "Helvetica", "Arial", sans-serif';
    ctx.textBaseline = 'alphabetic';

    // "e" and "t" in blue
    ctx.fillStyle = blue;
    ctx.fillText('e', 140, 192);
    ctx.fillText('t', 200, 192);

    // "t o y a g e" in black
    ctx.fillStyle = black;
    ctx.fillText('t', 245, 192);
    ctx.fillText('o', 290, 192);
    ctx.fillText('y', 355, 192);
    ctx.fillText('a', 415, 192);
    ctx.fillText('g', 475, 192);
    ctx.fillText('e', 540, 192);

    // Overline bar above "ttoyage"
    ctx.fillRect(205, 80, 400, 8);

    // ® trademark
    ctx.font = 'bold 24px "Helvetica", "Arial", sans-serif';
    ctx.fillText('®', 612, 92);

    // 3. STATION + lines
    ctx.fillStyle = gray;
    ctx.fillRect(20, 260, 220, 3);

    ctx.fillStyle = '#111111';
    ctx.font = 'bold 36px "Helvetica", "Arial", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STATION', 380, 274);

    ctx.fillStyle = gray;
    ctx.fillRect(520, 260, 220, 3);

    return canvas.toDataURL('image/png');
  } catch (e) {
    return '';
  }
};

export const COMPANY_LOGO_DRIVE_URL = 'https://drive.google.com/file/d/1iPHZVe697SusOHyYzxtr5lmNiKFrgz7N/view?usp=drivesdk';
export const COMPANY_LOGO_DIRECT_URL = 'https://lh3.googleusercontent.com/d/1iPHZVe697SusOHyYzxtr5lmNiKFrgz7N';

let cachedLogoDataUrl = '';

export const getNettoyageLogo = (): string => {
  if (!cachedLogoDataUrl && typeof window !== 'undefined') {
    cachedLogoDataUrl = createNettoyageLogoDataUrl();
  }
  return cachedLogoDataUrl || BRAND.logo;
};

export const BRAND = {
  name: 'NETTOYAGE STATION',
  logo: COMPANY_LOGO_DIRECT_URL,
  driveLogo: COMPANY_LOGO_DRIVE_URL,
  supervisorName: 'MD JOY HOSSEN'
};

