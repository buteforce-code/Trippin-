import { errorMessage } from '../../lib/errors'

/** Why the last tap failed, shown beside the button that was pressed. Renders nothing when there is no error. */
export function ErrorNote({ error }: { error: unknown }) {
  return (
    <div role="alert">
      {error ? (
        <div style={{ background: '#FFE9E4', color: '#a8321f', borderRadius: 12, padding: '10px 13px', fontSize: 12.5, fontWeight: 700, lineHeight: 1.4, margin: '10px 0' }}>
          {errorMessage(error)}
        </div>
      ) : null}
    </div>
  )
}
