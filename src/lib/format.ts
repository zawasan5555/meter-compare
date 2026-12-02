export function yen(n: number): string {
  return `¥${Math.round(n).toLocaleString('ja-JP')}`;
}

export function signedYen(n: number): string {
  if (n === 0) return '±¥0';
  return `${n > 0 ? '+' : '−'}¥${Math.abs(Math.round(n)).toLocaleString('ja-JP')}`;
}

export function km(m: number): string {
  return `${(m / 1000).toFixed(2)} km`;
}

export function duration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

export function clock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function dateLabel(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const w = ['日', '月', '火', '水', '木', '金', '土'][new Date(y, m - 1, d).getDay()];
  return `${y}/${m}/${d}（${w}）`;
}
