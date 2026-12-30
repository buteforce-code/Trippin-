/**
 * Photos and videos on their way to the gallery, whichever trip they are for. Every file is
 * a mutation of its own, so an upload goes on while someone looks at another screen, and one
 * that failed is still there to send again when they come back.
 */
import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query'
import type { NewMediaInput } from '../data/types'
import { tripRepository } from '../data'
import { tripKeys } from './queries'

export interface NewUpload extends NewMediaInput {
  /** The trip it was chosen for. Another one may be on screen by the time it goes, or goes again. */
  tripId: string
  /** Taken with the camera in this app, so it is not among the phone's own photos. */
  isOnlyCopy?: boolean
}

export interface Upload extends NewUpload {
  status: 'idle' | 'pending' | 'error' | 'success'
  error: Error | null
}

interface Uploads {
  /** The latest try of every file, in the order they were chosen. */
  uploads: Upload[]
  /** Sends files, again if they failed before. */
  send: (files: readonly NewUpload[]) => void
  /** Drops files that are no longer on their way. */
  forget: (ids: readonly string[]) => void
}

const UPLOADS = ['upload'] as const

/** One after the other. Several large videos at once can use up a phone's memory. */
let lastInLine: Promise<unknown> = Promise.resolve()
function inTurn(task: () => Promise<void>): Promise<void> {
  const turn = lastInLine.then(task)
  lastInLine = turn.catch(() => undefined)
  return turn
}

export function useUploads(): Uploads {
  const qc = useQueryClient()

  const { mutate } = useMutation<void, Error, NewUpload>({
    mutationKey: UPLOADS,
    mutationFn: ({ tripId, id, file }) => inTurn(() => tripRepository.uploadMedia(tripId, { id, file })),
    onSuccess: (_done, { tripId }) => qc.invalidateQueries({ queryKey: tripKeys.snapshot(tripId) }),
    gcTime: Infinity, // a failure stays until someone deals with it
  })

  const uploads = useMutationState({
    filters: { mutationKey: UPLOADS },
    select: ({ state }): Upload => ({ ...(state.variables as NewUpload), status: state.status, error: state.error }),
  })

  const forget = (ids: readonly string[]): void => {
    const cache = qc.getMutationCache()
    for (const mutation of cache.findAll({ mutationKey: UPLOADS })) {
      const { status, variables } = mutation.state
      if (status !== 'pending' && ids.includes((variables as NewUpload).id)) cache.remove(mutation)
    }
  }

  const send = (files: readonly NewUpload[]): void => {
    const finished = uploads.filter((upload) => upload.status === 'success').map((upload) => upload.id)
    forget([...finished, ...files.map(({ id }) => id)])
    for (const { tripId, id, file, isOnlyCopy } of files) mutate({ tripId, id, file, isOnlyCopy })
  }

  return { uploads, send, forget }
}
