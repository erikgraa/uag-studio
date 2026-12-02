import { describe, expect, it } from 'vitest';
import { assertReleaseTagsUnused, computeImageTags } from './container-image-tags.mjs';

const build = {
  image: 'ghcr.io/erikgraa/uag-studio',
  sha: '0123456789abcdef0123456789abcdef01234567',
  date: '20261202',
};

describe('container image tags', () => {
  it('refuses to overwrite either existing version alias', () => {
    expect(() => assertReleaseTagsUnused('0.9.4', [
      { metadata: { container: { tags: ['nightly', '0.9.4'] } } },
    ])).toThrow('Refusing to overwrite existing release tag(s): 0.9.4');
    expect(() => assertReleaseTagsUnused('0.9.4', [
      { metadata: { container: { tags: ['v0.9.4'] } } },
    ])).toThrow('Refusing to overwrite existing release tag(s): v0.9.4');
    expect(() => assertReleaseTagsUnused('0.9.4', [
      { metadata: { container: { tags: ['latest', 'nightly'] } } },
    ])).not.toThrow();
  });

  it('publishes versioned aliases and the commit tag for a matching GitHub release', () => {
    expect(computeImageTags({
      ...build,
      eventName: 'release',
      releaseTag: 'v0.9.4',
      packageVersion: '0.9.4',
    })).toEqual({
      tags: [
        'ghcr.io/erikgraa/uag-studio:0.9.4',
        'ghcr.io/erikgraa/uag-studio:v0.9.4',
        'ghcr.io/erikgraa/uag-studio:sha-0123456',
      ],
      version: '0.9.4',
    });
  });

  it('accepts release tags without a v prefix and publishes both aliases', () => {
    expect(computeImageTags({
      ...build,
      eventName: 'release',
      releaseTag: '0.9.4',
      packageVersion: '0.9.4',
    }).tags.slice(0, 2)).toEqual([
      'ghcr.io/erikgraa/uag-studio:0.9.4',
      'ghcr.io/erikgraa/uag-studio:v0.9.4',
    ]);
  });

  it.each(['latest', 'v0.9.4-', 'v0.9.4+'])('rejects invalid release tag %s', (releaseTag) => {
    expect(() => computeImageTags({
      ...build,
      eventName: 'release',
      releaseTag,
      packageVersion: '0.9.4',
    })).toThrow('Invalid GitHub release tag');
  });

  it('rejects release tags that do not match the package version', () => {
    expect(() => computeImageTags({
      ...build,
      eventName: 'release',
      releaseTag: 'v0.9.3',
      packageVersion: '0.9.4',
    })).toThrow('does not match package version');
  });

  it.each(['push', 'schedule', 'workflow_dispatch'])('keeps rolling tags for %s builds', (eventName) => {
    expect(computeImageTags({ ...build, eventName })).toEqual({
      tags: [
        'ghcr.io/erikgraa/uag-studio:nightly',
        'ghcr.io/erikgraa/uag-studio:nightly-20261202',
        'ghcr.io/erikgraa/uag-studio:latest',
        'ghcr.io/erikgraa/uag-studio:sha-0123456',
      ],
      version: 'nightly-20261202',
    });
  });
});
