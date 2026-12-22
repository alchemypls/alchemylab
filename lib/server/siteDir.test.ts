// Where a bible's site is, on this machine: the local map wins, a relative source is the Alchemy root's, and a site
// named but missing is an error in words (take-in once said "nothing sent back yet" and exited 0 on a laptop path).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pendingIntake, siteCommit, siteDir, SOURCES_FILE } from './intake';

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'sitedir-'));
  site = path.join(root, 'here', 'site');
  mkdirSync(path.join(root, 'here', 'site', '.alchemy', 'b'), { recursive: true });
  mkdirSync(path.join(root, 'design', 'b'), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
const map = (m: unknown) => writeFileSync(path.join(root, SOURCES_FILE), typeof m === 'string' ? m : JSON.stringify(m));
let site: string;

describe('siteDir', () => {
  it('no source and no map: no site', () => {
    expect(siteDir('b', undefined, root)).toBeNull();
    expect(siteDir('b', '  ', root)).toBeNull();
  });

  it('an absolute source is used as it is; a relative one is the Alchemy root’s', () => {
    expect(siteDir('b', site, root)).toEqual({ dir: site });
    expect(siteDir('b', 'here/site', root)).toEqual({ dir: site });
  });

  it('the local map wins over bible.json, relative entries included', () => {
    map({ b: 'here/site', other: '/nowhere' });
    expect(siteDir('b', '/home/someone/laptop/site', root)).toEqual({ dir: site });
    expect(siteDir('b', undefined, root)).toEqual({ dir: site });
  });

  it('a site named but not on this machine is an error that says where to set it', () => {
    const r = siteDir('b', '/home/someone/laptop/site', root);
    expect(r?.dir).toBeUndefined();
    expect(r?.error).toMatch(/b's site folder isn't on this machine.*bible\.json source.*sources\.local\.json/);
    map({ b: 'gone' });
    expect(siteDir('b', site, root)?.error).toMatch(/from sources\.local\.json/);
  });

  it('a broken map is an error, not a fall-through to the laptop path', () => {
    map('{ nope');
    expect(siteDir('b', site, root)?.error).toMatch(/isn't JSON/);
    map(['here/site']);
    expect(siteDir('b', site, root)?.error).toMatch(/an object/);
  });

  it('the take-in dot carries the error, and finds the build’s files through the map', () => {
    writeFileSync(path.join(root, 'design', 'b', 'bible.json'), JSON.stringify({ source: '/home/someone/laptop/site', topics: [] }));
    expect(pendingIntake('b', root)?.error).toMatch(/isn't on this machine/);
    writeFileSync(path.join(site, '.alchemy', 'b', 'apply.md'), '## 2026-12-22 — apply: colors\nDone.\n');
    map({ b: 'here/site' });
    expect(pendingIntake('b', root)).toEqual({ items: 1, reasons: ['1 apply entry not in the log'] });
  });

  it('a folder that isn’t a git repository has no commit, and says why', () => {
    const c = siteCommit(site);
    expect(c.commit).toBe('');
    expect(c.none).toMatch(/isn't a git repository/);
  });
});
