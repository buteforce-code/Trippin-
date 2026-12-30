import type { DetailedError } from 'tus-js-client'
import { later } from './later'
import { supabase } from './supabase'
import { watchForStall } from './timeout'

interface ResumableParams {
  bucket: string
  objectName: string
  file: File
  contentType: string
}

const loadTus = later(() => import('tus-js-client'))

/** A connection can go quiet without ever failing, and every later photo waits behind this one. */
export const STALL_LIMIT_MS = 90_000
export const NO_CONNECTION = 'Network request failed'
const TOO_LARGE = 'This file is too large to upload (limit ≈50 MB). Try a shorter video or a smaller photo.'

/** tus describes the whole request in its message, address included. This says it for a traveller. */
function uploadProblem(error: Error | DetailedError): Error {
  if (!('originalResponse' in error)) return error
  if (!error.originalResponse) return new Error(NO_CONNECTION)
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

  const { Upload } = await loadTus()

  await new Promise<void>((resolve, reject) => {
    const watch = watchForStall(STALL_LIMIT_MS, () => {
      void upload.abort()
      fail(new Error(NO_CONNECTION))
    })
    const fail = (error: Error): void => {
      watch.stop()
      reject(error)
    }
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
      onProgress: watch.alive,
      onError: (err) => fail(uploadProblem(err)),
      onSuccess: () => {
        watch.stop()
        resolve()
      },
    })

    upload
      .findPreviousUploads()
      .then((previous) => {
        if (previous.length > 0) upload.resumeFromPreviousUpload(previous[0])
        upload.start()
      })
      .catch(fail)
  })
}
