import { describe, expect, it } from 'vitest';
import { localMcpData } from '../../tools/mcp-data';
import { handle } from './protocol';
import { Depth, Raster } from './png';
import { TOOLS, type McpData } from './tools';

const data: McpData = localMcpData();
const cobra = () => structuredClone(data.ships.find((s) => s.id === 'cobra-mk3')!);
const call = async (name: string, args: Record<string, unknown>) => {
  const r = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, data, 'test');
  return r!.result as { content: { type: string; text?: string; data?: string; mimeType?: string }[]; isError?: boolean };
};
const parsed = async (name: string, args: Record<string, unknown>) => JSON.parse((await call(name, args)).content[0].text!);

describe('MCP server', () => {
  it('introduces itself and lists its tools as read-only', async () => {
    const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, data, 'test');
    expect((init!.result as { serverInfo: { name: string } }).serverInfo.name).toBe('witchspace');
    const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, data, 'test');
    const tools = (list!.result as { tools: { name: string; annotations: { readOnlyHint: boolean } }[] }).tools;
    expect(tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
    expect(tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
  });

  it("doesn't answer notifications, and errors on unknown methods", async () => {
    expect(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }, data, 'test')).toBeNull();
    expect((await handle({ jsonrpc: '2.0', id: 3, method: 'nope' }, data, 'test'))!.error!.code).toBe(-32601);
  });

  it('passes every ship in the fleet (apart from the reminders)', async () => {
    for (const ship of data.ships) {
      const r = await parsed('validate_ship', { ship });
      expect(r.errors, ship.id).toEqual([]);
    }
  });

  it('finds schema and geometry problems, and takes the ship as text too', async () => {
    const bad = cobra();
    (bad.stats as Record<string, unknown>).maxSpeed = 'fast';
    bad.geometry.faces[0] = [0, 1, 99];
    const r = await parsed('validate_ship', { ship: JSON.stringify(bad) });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/maxSpeed must be number/);
    expect(r.errors.join(' ')).toMatch(/out of range/);
  });

  it('draws a ship as a PNG', async () => {
    const r = await call('preview_ship', { ship: data.ships.find((s) => s.id === 'falcon') });
    expect(r.content[0].mimeType).toBe('image/png');
    expect(atob(r.content[0].data!).slice(1, 4)).toBe('PNG');
  });

  it('lists the briefs, open until someone answers them, with the first lines of the file', async () => {
    const all = await parsed('briefs', {});
    expect(all.map((b: { id: string }) => b.id)).toContain('prison-cells');
    expect(all.every((b: { status: string }) => b.status.startsWith('open'))).toBe(true);
    const [cells] = await parsed('briefs', { id: 'prison-cells' });
    expect(cells.startTheFileWith).toMatchObject({ brief: 'prison-cells', zone: 'crew', suits: { job: ['prison'] } });
    expect(cells.limits.panelsAtMost).toBe(36);
    expect((await call('briefs', { id: 'nope' })).isError).toBe(true);
  });

  it('leaves out a line behind the hull, and keeps one in front of it', () => {
    // A hull panel across the middle of a small picture, at nearness 0.
    const depth = new Depth(40, 40);
    depth.tri([5, 5, 0], [35, 5, 0], [20, 35, 0]);
    const lit = (z: number) => {
      const r = new Raster(40, 40, [0, 0, 0]);
      r.line(0, 15.5, 40, 15.5, [1, 1, 1], 1.6, 1, (t) => z >= depth.at(40 * t, 15.5) - 0.01);
      return { overPanel: r.data[(15 * 40 + 20) * 3], besideIt: r.data[(15 * 40 + 2) * 3] };
    };
    expect(lit(-5)).toEqual({ overPanel: 0, besideIt: 1 }); // behind: hidden where the panel is, drawn where it isn't
    expect(lit(5).overPanel).toBe(1); // in front: drawn
  });

  it('passes every module in the Titanoboa, and runs the same checks as a hand-in', async () => {
    for (const module of data.modules) {
      const r = await parsed('validate_module', { module });
      expect(r.errors, module.id).toEqual([]);
    }
    const bad = structuredClone(data.modules.find((m) => m.id === 'hold')!);
    bad.geometry.vertices = bad.geometry.vertices.map(([x, y, z]) => [x, y, z * 1.5]);
    const r = await parsed('validate_module', { module: JSON.stringify(bad) });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/room for the necks/);
    expect((await parsed('validate_module', { module: { id: 'x' } })).errors[0]).toMatch(/^schema:/);
  });

  it('draws a module coupled into a line-up as a PNG', async () => {
    const hold = data.modules.find((m) => m.id === 'hold')!;
    const r = await call('preview_module', { module: { ...hold, id: 'my-hold', name: 'My hold' } });
    expect(r.content[0].mimeType).toBe('image/png');
    expect(atob(r.content[0].data!).slice(1, 4)).toBe('PNG');
    expect(r.content[1].text).toMatch(/→ my-hold →/);
  });

  it('shows a system right now, the same as the game works it out', async () => {
    const r = await parsed('galaxy_now', { name: 'Lave' });
    expect(r.system).toBe('Lave');
    expect(r.timetable.length).toBeGreaterThan(0);
    expect(r.timetable[0].ship).toBeTruthy();
    expect(r.market.imports.length + r.market.exports.length).toBeGreaterThan(0);
    expect(r.timetable.map((t: { hull: string }) => t.hull).join()).not.toMatch(/cobra-mk3/);
    expect(JSON.stringify(r)).not.toMatch(/commander"|callsign/i);
    expect((await call('galaxy_now', { name: 'Nowhere' })).isError).toBe(true);
  });

  it('flags a ship that is better at everything', async () => {
    const s = cobra();
    s.id = 'too-good';
    Object.assign(s.stats, { maxSpeed: 600, pitchRate: 3, rollRate: 4, hull: 900, shields: 900, cargo: 200 });
    const r = await parsed('balance_check', { ship: s });
    expect(r.notes.join(' ')).toMatch(/real weakness/);
  });

  it('looks up a system the way the game sees it', async () => {
    const lave = await parsed('galaxy_system', { name: 'lave' });
    expect(lave).toMatchObject({ name: 'Lave', galaxy: 1, index: 7, government: 'Dictatorship', station: 'Cambridge Orbital' });
    expect(lave.withinSevenLightYears.map((n: { name: string }) => n.name)).toContain('Leesti');
    const missing = await call('galaxy_system', { name: 'Nowhere' });
    expect(missing.isError).toBe(true);
  });

  it('serves the designs and help wanted from the doc headers', async () => {
    const building = await parsed('designs', { status: 'building' });
    expect(building.length).toBeGreaterThan(0);
    expect(building.every((d: { status: string }) => d.status === 'building')).toBe(true);
    const help = await parsed('help_wanted', { skill: 'writing' });
    expect(help.every((h: { skill: string }) => h.skill === 'writing')).toBe(true);
    const doc = await call('get_design', { slug: 'mcp-server' });
    expect(doc.content[0].text).toMatch(/Witchspace MCP server/);
  });

  it('shows a ship turning in the chat: the view named on the tool, the page served, the geometry for it', async () => {
    const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, data, 'test');
    const tool = (list!.result as { tools: { name: string; _meta?: { ui?: { resourceUri: string } } }[] }).tools.find((t) => t.name === 'view_ship')!;
    expect(tool._meta?.ui?.resourceUri).toBe('ui://witchspace/viewer.html');
    const page = await handle({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'ui://witchspace/viewer.html' } }, data, 'test');
    const content = (page!.result as { contents: { mimeType: string; text: string }[] }).contents[0];
    expect(content.mimeType).toBe('text/html;profile=mcp-app');
    expect(content.text).toContain("request('ui/initialize'");
    expect(content.text).toContain('ui/notifications/tool-result');
    expect([...content.text].every((c) => c.charCodeAt(0) < 128)).toBe(true); // plain ASCII, whatever the host's encoding
    expect(content.text).not.toMatch(/<script[^>]+src=|https?:\/\/(?!www\.w3)/); // self-contained: no network
    const r = (await handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'view_ship', arguments: { id: 'falcon' } } }, data, 'test'))!.result as { content: { text: string }[]; structuredContent: { name: string; vertices: unknown[]; scale?: { name: string } } };
    expect(r.content[0].text).toMatch(/^Showing .+ turning in 3D/);
    expect(r.structuredContent.vertices.length).toBe(data.ships.find((s) => s.id === 'falcon')!.geometry.vertices.length);
    expect(r.structuredContent.scale?.name).toBe('Cobra Mk III');
    expect((await call('view_ship', { id: 'cobra-mk3' })).isError).toBeUndefined();
    expect((await call('view_ship', { id: 'no-such-ship' })).isError).toBe(true);
  });

  it('wants a ship that flies to fit the docking slot, unless it never docks', async () => {
    const tall = cobra();
    tall.id = 'tall-cobra';
    tall.geometry.vertices = tall.geometry.vertices.map(([x, y, z]) => [x, y * 3, z]);
    const r = await parsed('validate_ship', { ship: tall });
    expect(r.errors.join()).toMatch(/^dock: at 48 m tall .*can't fit the docking slot, 90 m wide and 26 m tall/);
    const hauler = { ...tall, docks: false };
    const h = await parsed('validate_ship', { ship: hauler });
    expect(h.errors).toEqual([]);
    expect(h.warnings.join()).toMatch(/docks: false, so no commander can fly it/);
    for (const id of ['bullsnake', 'bastion', 'titanoboa']) expect(data.ships.find((s) => s.id === id)!.docks, id).toBe(false);
  });

  it('notices a hold too big for the hull', async () => {
    const dart = cobra();
    dart.id = 'dart';
    dart.geometry.vertices = dart.geometry.vertices.map(([x, y, z]) => [x * 0.4, y * 0.4, z * 0.4]);
    dart.stats.cargo = 60;
    const notes = (await parsed('balance_check', { ship: dart })).notes.join(' ');
    expect(notes).toMatch(/Its hold \(60 t\) is big for its size/);
    expect((await parsed('balance_check', { ship: cobra() })).notes.join(' ')).not.toMatch(/big for its size/);
  });
});
