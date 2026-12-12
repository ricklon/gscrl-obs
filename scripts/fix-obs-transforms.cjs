#!/usr/bin/env node
// OBS 31+ stores each scene item's transform twice: absolute pixels (pos, bounds, scale)
// and canvas-relative values (pos_rel, bounds_rel, scale_rel), and loads the relative ones.
// Relative units: origin at the canvas centre, 1.0 = half the canvas height.
// This script rewrites the relative values from the absolute ones, which are the source of truth.
//
//   node scripts/fix-obs-transforms.cjs          rewrite every tracked collection
//   node scripts/fix-obs-transforms.cjs --check  exit 1 if any collection is inconsistent
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const EPSILON = 1e-6;

function canvasSize(collection) {
  const [w, h] = String(collection.resolution || '1920x1080').split('x').map(Number);
  if (!(w > 0 && h > 0)) throw new Error(`bad resolution ${collection.resolution}`);
  return { w, h };
}

function expectedRelative(item, { w, h }) {
  const unit = h / 2;
  return {
    pos_rel: { x: (item.pos.x - w / 2) / unit, y: (item.pos.y - h / 2) / unit },
    bounds_rel: { x: item.bounds.x / unit, y: item.bounds.y / unit },
    scale_rel: { x: item.scale.x, y: item.scale.y },
    scale_ref: { x: w, y: h },
  };
}

function sceneItems(collection) {
  const items = [];
  for (const source of collection.sources || []) {
    if (source.id !== 'scene' && source.id !== 'group') continue;
    for (const item of (source.settings && source.settings.items) || []) items.push({ scene: source.name, item });
  }
  return items;
}

function same(a, b) {
  return a && b && Math.abs(a.x - b.x) < EPSILON && Math.abs(a.y - b.y) < EPSILON;
}

// Returns "scene / item" labels whose relative transform disagrees with the absolute one.
function inconsistentItems(collection) {
  const canvas = canvasSize(collection);
  return sceneItems(collection)
    .filter(({ item }) => {
      const want = expectedRelative(item, canvas);
      return Object.keys(want).some((key) => !same(item[key], want[key]));
    })
    .map(({ scene, item }) => `${scene} / ${item.name}`);
}

function fixCollection(collection) {
  const canvas = canvasSize(collection);
  for (const { item } of sceneItems(collection)) Object.assign(item, expectedRelative(item, canvas));
  return collection;
}

function trackedCollections() {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.json')) {
        const data = JSON.parse(fs.readFileSync(full, 'utf8'));
        if (Array.isArray(data.sources) && data.scene_order) files.push(full);
      }
    }
  };
  walk(path.join(ROOT, 'events'));
  return files.sort();
}

if (require.main === module) {
  const check = process.argv.includes('--check');
  let problems = 0;
  for (const file of trackedCollections()) {
    const rel = path.relative(ROOT, file);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const bad = inconsistentItems(data);
    if (!bad.length) continue;
    if (check) {
      problems += bad.length;
      console.error(`${rel}: ${bad.length} item(s) with stale relative transforms, e.g. ${bad[0]}`);
    } else {
      fs.writeFileSync(file, JSON.stringify(fixCollection(data), null, 2) + '\n');
      console.log(`fixed ${bad.length} item(s) in ${rel}`);
    }
  }
  if (problems) {
    console.error('Run: node scripts/fix-obs-transforms.cjs');
    process.exit(1);
  }
}

module.exports = { inconsistentItems, fixCollection, trackedCollections, expectedRelative };
