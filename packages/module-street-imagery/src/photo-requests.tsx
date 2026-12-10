/**
 * Shows a photo another module asked for by its id (`showPhotoById` of maid-ui: the eye of the maxspeed field's sign
 * photo), with the same request as the field's own eye: one Mapillary Graph API request, at the person's click only.
 */
import { usePhotoShowRequest } from '@osm-editor-kit/maid-ui'
import { useEffect } from 'react'
import { openImageById } from './image-actions.ts'

export function PhotoRequests() {
  const request = usePhotoShowRequest()
  useEffect(() => {
    if (request === undefined) return
    // the error (no token, no position) has no place to show here; the asking field keeps its link to the photo
    void openImageById(request.id)
  }, [request])
  return null
}
