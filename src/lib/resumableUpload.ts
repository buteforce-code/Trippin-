import type { DetailedError } from 'tus-js-client'
import { supabase } from './supabase'

interface ResumableParams {
  bucket: string
  objectName: string
  file: File
  contentType: string
}

const TOO_LARGE = 'This file is too large to upload (limit ≈50 MB). Try a shorter video or a smaller photo.'

/** tus describes the whole request in its message, address included. This says it for a traveller. */
function uploadProblem(error: Error | DetailedError): Error {
  if (!('originalResponse' in error)) return error
  if (!error.originalResponse) return new Error('Network request failed')
  const status = error.originalResponse.getStatus()
  // The free plan takes files of up to about 50 MB. Longer 4K videos go over that.
  return new Error(status === 413 ? TOO_LARGE : `The photo store did not accept this file (error ${status}). Please try again.`)
}

/**
 * Resumable (TUS) upload to Supabase Storage. The file bytes are sent untouched —
 * no transcoding or compression — so iPhone 4K/HEIC and large video stay original.
 */
export async function resumableUpload({ bucket, objectName, file, contentType }: ResumableParams): Promise<void> {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  if (!data.session) throw new Error('You must be signed in to upload')
  const authorization = `Bearer ${data.session.access_token}`

  // Loaded on demand so the TUS client isn't in the initial bundle.
  const { Upload } = await import('tus-js-client')

  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/upload/resumable`,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: { authorization, 'x-upsert': 'true' },
      uploadDataDuringCreation: true,
      // An interrupted upload only ever carries on under its own name. By default tus goes by the
      // file, and choosing the same photo again would finish the old upload in the wrong place.
      fingerprint: () => Promise.resolve(`${bucket}/${objectName}`),
      removeFingerprintOnSuccess: true,
      metadata: { bucketName: bucket, objectName, contentType, cacheControl: '3600' },
      chunkSize: 6 * 1024 * 1024, // Supabase requires a 6MB chunk size for resumable uploads.
      onError: (err) => reject(uploadProblem(err)),
      onSuccess: () => resolve(),
    })

    upload
      .findPreviousUploads()
      .then((previous) => {
        if (previous.length > 0) upload.resumeFromPreviousUpload(previous[0])
        upload.start()
      })
      .catch(reject)
  })
}
