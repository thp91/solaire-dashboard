'use client';

import type { CustomSchema, SchemaLive, SchemaNode, Pipe, Probe } from '@/lib/schema-custom';
import { PIPE_COLORS, tempColor } from '@/lib/schema-custom';
import { COMPONENT_MAP } from '@/lib/schema-components';
import { useAnimatedNumber } from '@/lib/use-animated-number';

// ─────────────────────────────────────────────────────────────────────────────
// Rendu d'un schéma personnalisé. Lecture seule : sert le dashboard client et la
// page technicien publique. L'éditeur dessine sa propre scène (avec sa grille
// d'aimantation et ses poignées) — ici on ne montre que l'installation.
// ─────────────────────────────────────────────────────────────────────────────

function fmtTemp(v?: number | null): string {
  return v != null ? `${Number(v).toFixed(1)}°` : '—';
}

function NodeView({ n }: { n: SchemaNode }) {
  const def = COMPONENT_MAP[n.type];
  if (!def) return null;
  const w = n.w ?? def.w;
  const h = n.h ?? def.h;
  const cx = n.x + w / 2;
  const cy = n.y + h / 2;
  const rot = n.rot ?? 0;
  const sx = n.flip ? -1 : 1;

  return (
    <g transform={`translate(${n.x},${n.y})`}>
      <g transform={`rotate(${rot} ${w / 2} ${h / 2}) scale(${sx} 1) ${n.flip ? `translate(${-w} 0)` : ''}`}>
        {def.render()}
      </g>
      <text x={w / 2} y={h + 14} textAnchor="middle" fontSize={11} fontWeight={500}
        fill="#3a3a3c" fontFamily="system-ui, sans-serif">
        {n.label ?? def.name}
      </text>
      {/* garde cx/cy « utilisés » pour de futurs badges centrés */}
      <metadata>{`${cx},${cy}`}</metadata>
    </g>
  );
}

// Un tuyau. Quand le circuit tourne, un motif clair défile par-dessus le trait :
// c'est ce qui permet de voir d'un coup d'œil que ça circule, et à quelle
// vitesse, sans lire un chiffre.
function PipeView({ p, flowing, duration }: { p: Pipe; flowing: boolean; duration: number }) {
  if (p.points.length < 2) return null;
  const d = p.points.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x},${pt.y}`).join(' ');
  const color = PIPE_COLORS[p.color];

  return (
    <g>
      <path d={d} fill="none" stroke={color} strokeWidth={4}
        strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={p.style === 'dashed' ? '2 9' : undefined}
        opacity={0.9} />
      {flowing && p.style === 'solid' && (
        <path d={d} fill="none" stroke="#fff" strokeOpacity={0.75} strokeWidth={2}
          strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray="6 14"
          className="pipe-flow"
          style={{ animationDuration: `${duration}s` }} />
      )}
    </g>
  );
}

function ProbeView({ pr, live }: { pr: Probe; live?: SchemaLive }) {
  const rawLph = pr.kind === 'debitmetre' && pr.binding
    ? live?.debits?.[pr.binding as 'debit1' | 'debit2'] ?? null
    : null;
  const rawTemp = pr.kind === 'sonde' && pr.binding
    ? live?.temps?.[pr.binding] ?? null
    : null;

  // Les deux valeurs rejoignent leur cible au ressort : pas de saut toutes les
  // 5 s au rythme des publications du boîtier.
  const lph = useAnimatedNumber(rawLph, { response: 0.5 });
  const t   = useAnimatedNumber(rawTemp, { response: 0.5 });

  if (pr.kind === 'debitmetre') {
    const active = lph != null && lph > 0.5;
    const c = active ? '#0071e3' : '#8e8e93';
    return (
      <g transform={`translate(${pr.x},${pr.y})`} style={{ transition: 'opacity 0.3s ease' }}>
        <circle r={13} fill="#fff" stroke={c} strokeWidth={2} style={{ transition: 'stroke 0.35s ease' }} />
        <path d="M0,-6 C4,-1 5,2 0,6 C-5,2 -4,-1 0,-6 Z" fill={c} style={{ transition: 'fill 0.35s ease' }} />
        <rect x={-30} y={16} width={60} height={18} rx={9} fill="#fff" stroke={c} strokeWidth={1.2}
          style={{ transition: 'stroke 0.35s ease' }} />
        <text x={0} y={29} textAnchor="middle" fontSize={10} fontWeight={600} fill={c}
          fontFamily="system-ui, sans-serif" style={{ transition: 'fill 0.35s ease' }}>
          {lph != null ? `${Math.round(lph)} L/h` : '—'}
        </text>
      </g>
    );
  }

  // sonde
  const c = tempColor(t);
  return (
    <g transform={`translate(${pr.x},${pr.y})`}>
      <circle r={5} fill={c} stroke="#fff" strokeWidth={1.5} style={{ transition: 'fill 0.35s ease' }} />
      <rect x={-33} y={10} width={66} height={22} rx={11} fill={c} fillOpacity={0.12} stroke={c} strokeWidth={1.4}
        style={{ transition: 'fill 0.35s ease, stroke 0.35s ease' }} />
      <text x={0} y={25} textAnchor="middle" fontSize={11} fontWeight={600} fill={c}
        fontFamily="system-ui, sans-serif" style={{ transition: 'fill 0.35s ease' }}>
        {fmtTemp(t)}
      </text>
      <text x={0} y={-10} textAnchor="middle" fontSize={9} fill="#8e8e93" fontFamily="system-ui, sans-serif">
        {pr.label}
      </text>
    </g>
  );
}

export default function SchemaCanvas({
  schema, live, className,
}: { schema: CustomSchema; live?: SchemaLive; className?: string }) {
  const { w, h } = schema.canvas;

  // Le circuit tourne si la pompe est en marche ou si un débitmètre voit passer
  // quelque chose. La vitesse du motif suit le débit réel : 2.4 s par cycle à
  // faible débit, 0.45 s à plein régime.
  const lph = Math.max(live?.debits?.debit1 ?? 0, live?.debits?.debit2 ?? 0);
  const flowing = (live?.pumpOn ?? false) || lph > 0.5;
  const duration = lph > 0.5 ? Math.min(2.4, Math.max(0.45, 600 / lph)) : 1.6;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className}
      style={{ width: '100%', height: 'auto', display: 'block' }}
      xmlns="http://www.w3.org/2000/svg">
      {/* tuyaux (sous les composants) */}
      {schema.pipes.map((p) => (
        <PipeView key={p.id} p={p} flowing={flowing} duration={duration} />
      ))}
      {/* composants */}
      {schema.nodes.map((n) => <NodeView key={n.id} n={n} />)}
      {/* sondes & débitmètres (au-dessus) */}
      {schema.probes.map((pr) => <ProbeView key={pr.id} pr={pr} live={live} />)}
    </svg>
  );
}
