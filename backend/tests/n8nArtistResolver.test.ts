import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveN8nStatementArtist } from '../src/services/n8nArtistResolver'

const folderMappings = new Map([
  ['drive-folder-artist-one', 17],
  ['drive-folder-artist-two', 28],
])
const existingArtists = new Set([17, 28, 39])

function lookupCalls() {
  const calls = { folder: [] as string[], artist: [] as number[] }
  return {
    calls,
    lookup: {
      findByFolderId: async (folderId: string) => {
        calls.folder.push(folderId)
        return folderMappings.get(folderId) ?? null
      },
      exists: async (artistId: number) => {
        calls.artist.push(artistId)
        return existingArtists.has(artistId)
      },
    },
  }
}

test('resolves two statement folders to their separately mapped artists', async () => {
  const { lookup } = lookupCalls()
  const first = await resolveN8nStatementArtist('drive-folder-artist-one', null, lookup)
  const second = await resolveN8nStatementArtist('drive-folder-artist-two', null, lookup)

  assert.deepEqual(first, { kind: 'found', artistId: 17 })
  assert.deepEqual(second, { kind: 'found', artistId: 28 })
})

test('does not fall back to the configured artist when a supplied folder is unmapped', async () => {
  const { calls, lookup } = lookupCalls()
  const result = await resolveN8nStatementArtist('unknown-folder', 39, lookup)

  assert.deepEqual(result, { kind: 'folder_not_mapped', folderId: 'unknown-folder' })
  assert.deepEqual(calls.folder, ['unknown-folder'])
  assert.deepEqual(calls.artist, [])
})

test('preserves the single-artist fallback when no source folder is provided', async () => {
  const { calls, lookup } = lookupCalls()
  const result = await resolveN8nStatementArtist(undefined, 39, lookup)

  assert.deepEqual(result, { kind: 'found', artistId: 39 })
  assert.deepEqual(calls.folder, [])
  assert.deepEqual(calls.artist, [39])
})

test('returns actionable resolution states for missing or stale fallback configuration', async () => {
  const { lookup } = lookupCalls()

  assert.deepEqual(
    await resolveN8nStatementArtist(undefined, null, lookup),
    { kind: 'not_configured' },
  )
  assert.deepEqual(
    await resolveN8nStatementArtist(undefined, 404, lookup),
    { kind: 'artist_not_found' },
  )
})
