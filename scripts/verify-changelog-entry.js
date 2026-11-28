// Runs as npm's "version" lifecycle hook — after package.json's version is bumped,
// before the commit/tag are created. Exiting non-zero here aborts `npm version`
// entirely (no commit, no tag), so this is a hard gate, not just a reminder.
import fs from 'fs';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const version = pkg.version;

// Pre-releases (alpha/beta/rc) intentionally skip CHANGELOG.md — see RELEASE_STRATEGY.md's
// Consistency Rule, which only applies to stable releases. Pre-release versions always
// contain a hyphen (e.g. 1.1.0-beta.0), stable ones never do.
if (version.includes('-')) {
  console.log(`Pre-release version ${version} — skipping CHANGELOG.md check.`);
  process.exit(0);
}

const changelog = fs.readFileSync('CHANGELOG.md', 'utf8');
const heading = `## [v${version}]`;

if (!changelog.includes(heading)) {
  console.error(`\nCHANGELOG.md has no "${heading}" entry.`);
  console.error(
    `Add it before running npm version — see RELEASE_STRATEGY.md Workflow B/C.\n`
  );
  process.exit(1);
}

console.log(`CHANGELOG.md entry for v${version} found.`);
