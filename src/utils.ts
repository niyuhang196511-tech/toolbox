const PC = [
  '#2563eb', '#7c3aed', '#0891b2', '#059669', '#d97706', '#dc2626',
  '#db2777', '#4f46e5', '#0d9488', '#65a30d', '#ea580c', '#7e22ce',
  '#0369a1', '#15803d', '#b45309', '#be123c', '#1d4ed8', '#6d28d9',
  '#0e7490', '#047857',
];

export function hashColor(s: string): string {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) & 0xffff;
  return PC[h % PC.length];
}

export function escHtml(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function hlText(text: string, kws: string[]): string {
  let t = escHtml(text);
  for (const kw of kws) {
    if (!kw) continue;
    const r = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(r, 'gi'), m => `<mark class="vh">${m}</mark>`);
  }
  return t;
}
