import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const assets = new URL('../public/', import.meta.url);
const read = file => readFileSync(new URL(file, assets), 'utf8');
const css = read('crm-ui.css');
const server = read('../server.mjs');
const tokens = new Map([...css.matchAll(/--ui-([\w-]+):\s*([^;{}]+);/g)].map(([,name,value])=>[name,value]));

test('screen text uses scalable sizes and shared tokens on CRM and sign-in pages', () => {
  assert.match(read('crm.html'), /href="\/crm-ui\.css/);
  assert.match(server, /href="\/crm-ui\.css/);
  assert.equal(tokens.get('body'),'1rem');
  for (const file of readdirSync(assets).filter(name=>name.endsWith('.css'))) {
    const screen = read(file).replace(/\.quote-print-[^{}]+\{[^{}]*\}/g, '');
    const fixed = screen.match(/\bfont(?:-size)?:[^;{}]*?\dpx\b/g);
    assert.deepEqual(fixed, null, file + ' uses fixed-size text: ' + fixed);
    for (const [,name] of screen.matchAll(/var\(--ui-([\w-]+)/g)) {
      assert.ok(tokens.has(name),file + ' needs --ui-' + name);
    }
  }
});

function luminance(hex, scale = 1) {
  const channels = hex.slice(1).match(/../g).map(pair=>{
    const v = Math.round(parseInt(pair,16)*scale)/255;
    return v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4;
  });
  return channels[0]*0.2126 + channels[1]*0.7152 + channels[2]*0.0722;
}

test('shared text, primary actions and field outlines retain contrast on white', () => {
  const ratio = (hex,scale) => 1.05/(luminance(hex,scale)+0.05);
  for (const name of ['ink','muted','action','control']) {
    assert.ok(ratio(tokens.get(name)) >= (name==='control' ? 3 : 4.5),name);
  }
  const weight = Number(css.match(/var\(--crm-theme-primary,[^)]+\) (\d+)%/)[1])/100;
  const palettes = [...server.matchAll(/primary:\s*'(#[\da-f]{6})'/gi)];
  assert.ok(palettes.length>=3);
  for (const [,color] of palettes) assert.ok(ratio(color,weight)>=4.5,color);
});
