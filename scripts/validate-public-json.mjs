// Validates the 4 compile-time imported JSON files under public/ against the
// schemas declared in types/public-data.d.ts so ambient fallback types cannot
// silently drift from the generated data.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, 'utf8'));

export function validateRepositoriesJson(data) {
  assert.ok(Array.isArray(data) && data.length > 0, 'repositories.json must be a non-empty array');
  for (const repo of data) {
    assert.equal(typeof repo.name, 'string', 'repo.name must be string');
    assert.equal(typeof repo.dirname, 'string', 'repo.dirname must be string');
    assert.equal(typeof repo.color, 'string', 'repo.color must be string');
    assert.equal(typeof repo.owner, 'string', 'repo.owner must be string');
    assert.equal(typeof repo.repository, 'string', 'repo.repository must be string');
    assert.ok(
      typeof repo.reviewers === 'boolean' || typeof repo.reviewers === 'string',
      'repo.reviewers must be boolean | string',
    );
    assert.equal(typeof repo.treemap, 'boolean', 'repo.treemap must be boolean');
    if (repo.cone !== undefined) assert.equal(typeof repo.cone, 'string', 'repo.cone must be string');
    if (repo.parent !== undefined) assert.equal(typeof repo.parent, 'string', 'repo.parent must be string');
  }
}

export function validateOrganizationsJson(data) {
  assert.ok(Array.isArray(data) && data.length > 0, 'organizations.json must be a non-empty array');
  for (const org of data) {
    assert.equal(typeof org, 'string', 'organization entry must be string');
  }
}

export function validateRepositoriesStatsJson(data) {
  assert.ok(data && typeof data === 'object' && !Array.isArray(data), 'repositories_stats.json must be an object');
  const entries = Object.entries(data);
  assert.ok(entries.length > 0, 'repositories_stats.json must be non-empty');
  for (const [key, stats] of entries) {
    assert.equal(typeof key, 'string');
    assert.equal(typeof stats.last_commit, 'string', `${key}.last_commit must be string`);
    assert.equal(typeof stats.total_commits, 'number', `${key}.total_commits must be number`);
    assert.equal(typeof stats.total_contributors, 'number', `${key}.total_contributors must be number`);
    assert.ok(Array.isArray(stats.top_organizations), `${key}.top_organizations must be array`);
    for (const org of stats.top_organizations) {
      assert.equal(typeof org, 'string', `${key}.top_organizations entries must be string`);
    }
  }
}

export function validateTreemapEntriesJson(data) {
  assert.ok(data && typeof data === 'object', 'treemap/entries.json must be an object');
  assert.ok(Array.isArray(data.metrics) && data.metrics.length > 0, 'treemap/entries.json metrics must be non-empty array');
  for (const m of data.metrics) {
    assert.equal(typeof m.name, 'string', 'metric.name must be string');
    assert.equal(typeof m.description, 'string', 'metric.description must be string');
    assert.equal(typeof m.file, 'string', 'metric.file must be string');
    if (m.script !== undefined) assert.equal(typeof m.script, 'string', 'metric.script must be string');
    if (m.tags !== undefined) {
      assert.ok(Array.isArray(m.tags) && m.tags.every((t) => typeof t === 'string'), 'metric.tags must be string[]');
    }
    if (m.aliases !== undefined) {
      assert.ok(Array.isArray(m.aliases) && m.aliases.every((a) => typeof a === 'string'), 'metric.aliases must be string[]');
    }
  }
}

export function validatePublicJson(publicDir = path.resolve('public')) {
  validateRepositoriesJson(readJson(path.join(publicDir, 'data', 'repositories.json')));
  validateOrganizationsJson(readJson(path.join(publicDir, 'data', 'organizations.json')));
  validateRepositoriesStatsJson(readJson(path.join(publicDir, 'data', 'repositories_stats.json')));
  validateTreemapEntriesJson(readJson(path.join(publicDir, 'treemap', 'entries.json')));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  validatePublicJson(process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('public'));
  console.log('Validated compile-time public/ JSON schemas.');
}
