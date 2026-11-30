export interface N8nArtistLookup {
  findByFolderId: (folderId: string) => Promise<number | null>
  exists: (artistId: number) => Promise<boolean>
}

export type N8nArtistResolution =
  | { kind: 'found'; artistId: number }
  | { kind: 'not_configured' }
  | { kind: 'artist_not_found' }
  | { kind: 'folder_not_mapped'; folderId: string }

export async function resolveN8nStatementArtist(
  folderId: string | undefined,
  fallbackArtistId: number | null,
  lookup: N8nArtistLookup,
): Promise<N8nArtistResolution> {
  const normalizedFolderId = folderId?.trim()
  if (normalizedFolderId) {
    const artistId = await lookup.findByFolderId(normalizedFolderId)
    return artistId
      ? { kind: 'found', artistId }
      : { kind: 'folder_not_mapped', folderId: normalizedFolderId }
  }

  if (!fallbackArtistId) return { kind: 'not_configured' }
  return (await lookup.exists(fallbackArtistId))
    ? { kind: 'found', artistId: fallbackArtistId }
    : { kind: 'artist_not_found' }
}
