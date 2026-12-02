import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClients } from './container-retention.mjs';

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function computeImageTags({ eventName, releaseTag, packageVersion, date, image, sha }) {
  if (typeof image !== 'string' || !image || !/^[a-f0-9]{40}$/i.test(sha ?? '')) {
    throw new Error('Expected image name and full commit SHA');
  }

  const shaTag = `${image}:sha-${sha.slice(0, 7)}`;
  if (eventName === 'release') {
    const version = releaseTag?.replace(/^v/, '');
    if (!version || !SEMVER.test(version)) throw new Error(`Invalid GitHub release tag: ${releaseTag}`);
    if (version !== packageVersion) {
      throw new Error(`GitHub release tag ${releaseTag} does not match package version ${packageVersion}`);
    }
    return { tags: [`${image}:${version}`, `${image}:v${version}`, shaTag], version };
  }

  if (!['push', 'schedule', 'workflow_dispatch'].includes(eventName) || !/^\d{8}$/.test(date ?? '')) {
    throw new Error(`Unsupported container build event or UTC date: ${eventName}`);
  }

  return {
    tags: [`${image}:nightly`, `${image}:nightly-${date}`, `${image}:latest`, shaTag],
    version: `nightly-${date}`,
  };
}

export function assertReleaseTagsUnused(version, versions) {
  const existingTags = new Set(versions.flatMap(item => item.metadata.container.tags));
  const conflicts = [version, `v${version}`].filter(tag => existingTags.has(tag));
  if (conflicts.length) throw new Error(`Refusing to overwrite existing release tag(s): ${conflicts.join(', ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.GITHUB_OUTPUT) throw new Error('Expected GITHUB_OUTPUT from GitHub Actions');
  const packageVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const result = computeImageTags({
    eventName: process.env.GITHUB_EVENT_NAME,
    releaseTag: process.env.GITHUB_REF_NAME,
    packageVersion,
    date: new Date().toISOString().slice(0, 10).replaceAll('-', ''),
    image: process.env.IMAGE,
    sha: process.env.GITHUB_SHA,
  });
  if (process.env.GITHUB_EVENT_NAME === 'release') {
    const clients = createClients({
      repository: (process.env.GITHUB_REPOSITORY ?? '').toLowerCase(),
      ownerType: process.env.PACKAGE_OWNER_TYPE,
      actor: process.env.GITHUB_ACTOR,
      token: process.env.GH_TOKEN,
    });
    assertReleaseTagsUnused(result.version, await clients.listVersions());
  }
  appendFileSync(process.env.GITHUB_OUTPUT, `tags=${result.tags.join(',')}\nversion=${result.version}\n`);
}
