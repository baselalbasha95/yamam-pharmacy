// The assistant's answers: a little markdown (bold, lists, headings, tables) shown tidy instead of raw stars and pipes. No library.
import { Fragment, type ReactNode } from 'react';

/** Numbers, dates and prices kept left-to-right inside Arabic text (CLAUDE.md §6). */
function nums(s: string, k: string): ReactNode[] {
  return s.split(/(\d[\d,.:/-]*\d%?|\d%?)/g).map((p, i) => i % 2 ? <span key={k + i} className="num">{p}</span> : p ? <Fragment key={k + i}>{p}</Fragment> : null);
}
/** **bold** inside a line; stray stars are dropped. */
function inline(s: string, k: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((p, i) => p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <b key={k + i}>{nums(p.slice(2, -2), k + i)}</b> : <Fragment key={k + i}>{nums(p.replace(/\*\*/g, ''), k + i)}</Fragment>);
}
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);

export function RichText({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n'), out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i], k = 'l' + i;
    if (/^\s*\|.*\|\s*$/.test(l)) { // table
      const rows: string[][] = []; let head: string[] | null = null;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { if (isSep(lines[i])) { if (rows.length === 1 && !head) head = rows.pop()!; } else rows.push(cells(lines[i])); i++; }
      out.push(<div key={k} className="rich-tbl"><table>{head && <thead><tr>{head.map((c, j) => <th key={j}>{inline(c, k + 'h' + j)}</th>)}</tr></thead>}<tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j}>{inline(c, k + ri + 'c' + j)}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    if (/^\s*([*\-•]|\d+[.)])\s+/.test(l)) { // list (bullets or numbers)
      const num = /^\s*\d+[.)]\s+/.test(l), items: string[] = [];
      while (i < lines.length && (num ? /^\s*\d+[.)]\s+/ : /^\s*[*\-•]\s+/).test(lines[i])) { items.push(lines[i].replace(/^\s*([*\-•]|\d+[.)])\s+/, '')); i++; }
      const List = num ? 'ol' : 'ul';
      out.push(<List key={k}>{items.map((t, j) => <li key={j}>{inline(t, k + j)}</li>)}</List>);
      continue;
    }
    const h = l.match(/^\s*#{1,4}\s+(.*)$/);
    if (h) out.push(<b key={k} className="rich-h">{inline(h[1], k)}</b>);
    else if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) out.push(<hr key={k} />);
    else if (l.trim()) out.push(<p key={k}>{inline(l, k)}</p>);
    i++;
  }
  return <div className="rich">{out}</div>;
}
