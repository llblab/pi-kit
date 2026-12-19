// Manual integration probe for trusted pins. A scripted loopback model tests mechanics, not model judgment.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const cwd = mkdtempSync(join(tmpdir(), 'kit composition '));
const env = { HOME: cwd, PI_CODING_AGENT_DIR: join(cwd, 'agent'), PATH: process.env.PATH };
const kit = join(cwd, 'package');
const skills = join(kit, 'node_modules/@llblab/skills');
const dir = join(skills, 'semantic-atlas/example');
const name = 'kit_atlas_probe';
const seen = [];
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const { messages, tools } = JSON.parse(body);
  const index = seen.length;
  if (!index) {
    const system = messages.filter(m => m.role === 'system' || m.role === 'developer').map(m => m.content).join('\n');
    const skillBlock = system.match(/<available_skills>[\s\S]*?<\/available_skills>/)?.[0] ?? '';
    const bytes = text => Buffer.byteLength(text);
    const names = tools.map(t => t.function.name);
    assert.equal(new Set(names).size, names.length, 'duplicate tools');
    console.log('Initial context, UTF-8 bytes (skills included in system):', {
      system: bytes(system), skills: bytes(skillBlock), toolSchemas: bytes(JSON.stringify(tools)), tools: names.length,
    });
    if (process.argv.includes('--preview')) {
      for (const t of tools) console.log('tool', t.function.name, bytes(JSON.stringify(t)));
      for (const [body, id] of skillBlock.matchAll(/<skill>\s*<name>([^<]+)<\/name>[\s\S]*?<\/skill>/g))
        console.log('skill', id, bytes(body));
    }
  }
  seen.push({ active: tools.some(t => t.function.name === name), output: messages.at(-1).content });
  const step = [['actors_tool_register', {name, from:'semantic-atlas/check'}], [name, {dir}]][index];
  const delta = step ? {role:'assistant', tool_calls:[{index:0, id:`call_${index}`, type:'function', function:{name:step[0], arguments:JSON.stringify(step[1])}}]} : {role:'assistant', content:'done'};
  res.setHeader('content-type', 'text/event-stream');
  for (const [part, finish_reason] of [[delta, null], [{}, step ? 'tool_calls' : 'stop']]) {
    const chunk = {id:`response_${index}`, object:'chat.completion.chunk', created:1, model:'fixture', choices:[{index:0, delta:part, finish_reason}]};
    res.write(`data: ${JSON.stringify(chunk)}\n\n`);
  }
  res.end('data: [DONE]\n\n');
});
try {
  const [pack] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', cwd]));
  execFileSync('tar', ['-xzf', pack.filename], {cwd});
  const expected = execFileSync(process.execPath, [join(skills, 'semantic-atlas/scripts/atlas.mjs'), 'check', dir, '--strict'], {cwd, env, encoding:'utf8'}).trim();
  assert.match(expected, /^OK/);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const agent = mkdtempSync(env.PI_CODING_AGENT_DIR);
  env.PI_CODING_AGENT_DIR = agent;
  writeFileSync(join(agent, 'settings.json'), JSON.stringify({packages:[kit]}));
  writeFileSync(join(agent, 'models.json'), JSON.stringify({providers:{fixture:{baseUrl:`http://127.0.0.1:${server.address().port}/v1`, api:'openai-completions', apiKey:'fixture', models:[{id:'fixture', contextWindow:128000, maxTokens:2048}]}}}));
  const commands = () => {
    const out = execFileSync('pi', ['--mode', 'rpc', '--no-session'], {
      cwd, env, timeout:15000, input:'{"type":"get_commands"}\n', encoding:'utf8', stdio:['pipe','pipe','pipe'],
    });
    const reply = out.trim().split('\n').map(line => JSON.parse(line)).find(event => event.command === 'get_commands');
    assert.ok(reply?.success, 'missing Pi command inventory');
    const prompts = reply.data.commands.filter(c => c.name === 'looper');
    assert.ok(prompts.length <= 1);
    if (prompts.length) assert.equal(prompts[0].description, 'Choose a worthwhile outcome, resolve uncertainty and iterate with review');
    return reply.data.commands.map(c => c.name);
  };
  const retired = ['genesis', 'singularity'];
  const discovered = commands();
  const ids = discovered.filter(n => n.startsWith('skill:'));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(retired.every(name => !discovered.includes(name)));
  for (const id of ['looper', 'skill:loop', 'skill:while-true', 'skill:grow', 'skill:brain-storm', 'skill:re-review', 'skill:drying',
    'skill:semantic-atlas', 'skill:skill-evolution'])
    assert.equal(discovered.filter(n => n === id).length, 1, id);
  writeFileSync(join(agent, 'settings.json'), JSON.stringify({packages:[{source:kit, prompts:[]}]}));
  const filtered = commands();
  assert.ok(!filtered.includes('looper'));
  assert.deepEqual(filtered.filter(n => n.startsWith('skill:')).sort(), ids.sort());
  console.log('Pi discovery:', ids.length, 'unique Skills; /looper only; prompt exclusion preserves Skills');
  // Simulate only the registry install step. Use the packed installer, real user
  // package layout and Pi's own filters/discovery in both package orders.
  const { install } = await import(pathToFileURL(join(kit, 'bin/pi-kit.mjs')));
  const modules = join(agent, 'npm/node_modules/@llblab');
  mkdirSync(modules, {recursive:true});
  cpSync(join(kit, 'node_modules/@llblab/pi-grow-loop'), join(modules, 'pi-grow-loop'), {recursive:true});
  cpSync(kit, join(modules, 'pi-kit'), {recursive:true});
  const settings = join(agent, 'settings.json');
  const grow = {source:'npm:@llblab/pi-grow-loop', skills:[], extensions:[]};
  const kitSource = 'npm:@llblab/pi-kit';
  for (const packages of [[grow, kitSource], [kitSource, grow]]) {
    writeFileSync(settings, JSON.stringify({packages}));
    assert.equal(install(agent, args => assert.deepEqual(args, ['install', kitSource])), true);
    assert.equal(install(agent, () => {}), false);
    assert.deepEqual(JSON.parse(readFileSync(settings)).packages.find(p => p.source === grow.source).prompts,
      ['-dist/prompts/looper.md']);
    assert.equal(commands().filter(n => n === 'looper').length, 1);
  }
  console.log('Packed installer: extended /looper in both package orders; repeat is idempotent');
  writeFileSync(join(agent, 'settings.json'), JSON.stringify({packages:[kit]}));
  const code = await new Promise((resolve, reject) => {
    spawn('pi', ['--no-session', '--provider', 'fixture', '--model', 'fixture', '-p', 'Offline kit integration probe'], {cwd, env, timeout:30000, stdio:['ignore','ignore','inherit']}).once('error', reject).once('close', resolve);
  });
  assert.equal(code, 0);
  assert.deepEqual(seen.map(s => s.active), [false,true,true]);
  assert.match(seen[1].output, /callable_now: true/);
  assert.equal(seen[2].output.trim(), expected);
  console.log('Standalone and installed Atlas checks agree:', expected);
} finally {
  server.close();
  rmSync(cwd, {recursive:true, force:true});
}
