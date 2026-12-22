// The hand-off and its way back. POST /api/design/handoff?bible=x runs `npm run bible:handoff -- x`
// (scripts/bible-handoff.tsx) and answers when design/<x>/handoff/ is written: the PDF, AGENT.md, briefs.md, stamp.json
// and, with a web project, its tokens, components, behaviors and mockup. With &step=intake it runs `bible:intake` instead:
// the build's apply log and feedback from the site's .alchemy/<x>/ into the bible. One run at a time per bible. Local
// only, like every API route (middleware.ts). GET ?bible=x: is there anything to take in (lib/server/intake.ts), for the
// "take in" button's dot.

import { spawn } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';
import { SLUG } from '@/lib/design/types';
import { pendingIntake } from '@/lib/server/intake';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const running = new Set<string>();

export async function GET(req: Request) {
  const bible = new URL(req.url).searchParams.get('bible');
  if (!bible || !SLUG.test(bible)) return Response.json({ error: 'bible required' }, { status: 400 });
  return Response.json(pendingIntake(bible) ?? { items: 0, reasons: [], none: 'no site (sources.local.json or bible.json source) to take in from' });
}

export async function POST(req: Request) {
  const q = new URL(req.url).searchParams, bible = q.get('bible'), intake = q.get('step') === 'intake';
  if (!bible || !SLUG.test(bible)) return Response.json({ error: 'bible required' }, { status: 400 });
  if (!existsSync(path.join(process.cwd(), 'design', bible, 'bible.json'))) return Response.json({ error: `no bible "${bible}"` }, { status: 404 });
  if (running.has(bible)) return Response.json({ error: 'a hand-off or intake for this bible is already running' }, { status: 409 });
  running.add(bible);
  try {
    const { code, out } = await new Promise<{ code: number | null; out: string }>((done) => {
      const p = spawn(process.execPath, ['scripts/run.cjs', intake ? 'scripts/bible-intake.ts' : 'scripts/bible-handoff.tsx', bible], { cwd: process.cwd() });
      let out = '';
      p.stdout.on('data', (d) => { out += d; });
      p.stderr.on('data', (d) => { out += d; });
      p.on('close', (c) => done({ code: c, out }));
      p.on('error', (e) => done({ code: 1, out: String(e) }));
    });
    const lines = out.split('\n').filter((l) => l.trim() && !/TensorFlow|^\[\d+:\d+/.test(l));   // Chrome's own chatter
    if (code !== 0) return Response.json({ error: lines.slice(-6).join('\n') || `the ${intake ? 'intake' : 'hand-off'} failed` }, { status: 500 });
    if (intake) return Response.json({ report: lines.join('\n') });
    return Response.json({ dir: `design/${bible}/handoff`, files: lines.filter((l) => l.startsWith('- ')).map((l) => l.slice(2)), notes: lines.filter((l) => l.startsWith('site commit: ')) });
  } finally {
    running.delete(bible);
  }
}
