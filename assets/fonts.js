// Curated Google Font choices (editable in Admin → Branding). Each entry lists the styles to load.
export const FONT_CHOICES = {
  heading: {
    'Cormorant Garamond': 'ital,wght@0,400;0,500;0,600;1,400;1,500',
    'Playfair Display': 'ital,wght@0,400;0,500;0,600;1,400',
    'EB Garamond': 'ital,wght@0,400;0,500;0,600;1,400',
    'Lora': 'ital,wght@0,400;0,500;0,600;1,400',
    'Libre Baskerville': 'ital,wght@0,400;0,700;1,400',
    'DM Serif Display': 'ital@0;1',
    'Marcellus': '',
  },
  body: {
    'Manrope': 'wght@400;500;600;700',
    'Inter': 'wght@400;500;600;700',
    'Lato': 'wght@400;700',
    'Montserrat': 'wght@400;500;600;700',
    'Nunito Sans': 'wght@400;600;700',
    'Work Sans': 'wght@400;500;600',
    'Source Sans 3': 'wght@400;600;700',
  },
  brand: {
    'Cinzel': 'wght@400;500;600',
    'Cormorant SC': 'wght@400;500;600',
    'Marcellus SC': '',
    'Italiana': '',
    'Playfair Display SC': 'wght@400;700',
  },
};

export function loadFonts(fonts = {}) {
  const fams = [];
  for (const role of ['heading', 'body', 'brand']) {
    const name = fonts[role]; if (!name) continue;
    const spec = FONT_CHOICES[role][name] ?? FONT_CHOICES.heading[name] ?? FONT_CHOICES.body[name] ?? '';
    const fam = `family=${encodeURIComponent(name).replace(/%20/g, '+')}${spec ? ':' + spec : ''}`;
    if (!fams.includes(fam)) fams.push(fam);
  }
  if (!fams.length) return;
  const href = `https://fonts.googleapis.com/css2?${fams.join('&')}&display=swap`;
  let link = document.getElementById('brand-fonts');
  if (!link) {
    for (const h of ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']) { const p = document.createElement('link'); p.rel = 'preconnect'; p.href = h; if (h.includes('gstatic')) p.crossOrigin = ''; document.head.appendChild(p); }
    link = document.createElement('link'); link.id = 'brand-fonts'; link.rel = 'stylesheet'; document.head.appendChild(link);
  }
  link.href = href;
}
