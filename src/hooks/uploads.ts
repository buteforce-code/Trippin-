/**
 * Photos and videos on their way to the gallery. Every file is a mutation of its own,
 * so an upload goes on while someone looks at another screen, and one that failed is
 * still there to send again when they come back.
 */
import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query'
import type { NewMediaInput } from '../data/types'
import { tripRepository } from '../data'
import { useTrip } from '../providers/TripProvider'
import { tripKeys } from './queries'

interface UploadRequest extends NewMediaInput {
  /** The trip it was meant for, whichever one is on screen by the time its turn comes. */
  tripId: string
}

export interface Upload extends NewMediaInput {
  status: 'idle' | 'pending' | 'error' | 'success'
  error: Error | null
}

interface Uploads {
  /** The latest try of every file, in the order they were chosen. */
  uploads: Upload[]
  /** Sends files, again if they failed before. */
  send: (files: readonly NewMediaInput[]) => void
  /** Drops files that are no longer on their way. */
  forget: (ids: readonly string[]) => void
}

/** One after the other. Several large videos at once can use up a phone's memory. */
let lastInLine: Promise<unknown> = Promise.resolve()
function inTurn(task: () => Promise<void>): Promise<void> {
  const turn = lastInLine.then(task)
  lastInLine = turn.catch(() => undefined)
  return turn
}

export function useUploads(): Uploads {
  const qc = useQueryClient()
  const { currentTripId } = useTrip()
  const mutationKey = ['upload', currentTripId]

  const { mutate } = useMutation<void, Error, UploadRequest>({
    mutationKey,
    mutationFn: ({ tripId, id, file }) => inTurn(() => tripRepository.uploadMedia(tripId, { id, file })),
    onSuccess: (_done, { tripId }) => qc.invalidateQueries({ queryKey: tripKeys.snapshot(tripId) }),
    gcTime: Infinity, // a failure stays until someone deals with it
  })

  const uploads = useMutationState({
    filters: { mutationKey },
    select: ({ state }): Upload => ({ ...(state.variables as UploadRequest), status: state.status, error: state.error }),
  })

  const forget = (ids: readonly string[]): void => {
    const cache = qc.getMutationCache()
    for (const mutation of cache.findAll({ mutationKey })) {
      const { status, variables } = mutation.state
      if (status !== 'pending' && ids.includes((variables as UploadRequest).id)) cache.remove(mutation)
    }
  }

  const send = (files: readonly NewMediaInput[]): void => {
    const finished = uploads.filter((upload) => upload.status === 'success').map((upload) => upload.id)
    forget([...finished, ...files.map(({ id }) => id)])
    for (const { id, file } of files) mutate({ id, file, tripId: currentTripId as string })
  }

  return { uploads, send, forget }
}
