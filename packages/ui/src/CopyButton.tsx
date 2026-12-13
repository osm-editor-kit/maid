import { ClipboardDocumentCheckIcon, ClipboardDocumentIcon } from '@heroicons/react/16/solid'
import { m } from '@osm-editor-kit/maid-i18n'
import { useEffect, useState } from 'react'
import { twMerge } from 'tailwind-merge'
import { notify } from './Toast.tsx'
import { Tooltip } from './Tooltip.tsx'

/** How long the check mark shows after a copy */
const COPIED_MS = 1500

/**
 * Puts a text on the clipboard. A failure (no permission, an insecure page) is a toast; the promise says whether it
 * worked. For a copy from a menu or a key, where no CopyButton is on screen.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch (error) {
    notify.failed(error, { fallback: m.ui_copy_failed() })
    return false
  }
}

/**
 * A small icon button that copies a text (an id, a link) to the clipboard, with the label as its tooltip. After the copy
 * the icon is a check mark for a moment and the tooltip says "Copied", so the person sees it worked without a toast.
 *
 * Its look is the plain icon button of a row of values: no frame, grey, darker on hover. `className` adds to it, for
 * example a text colour in a box of another tone. The size follows the text it stands next to (`size-6`, 16 px icon).
 */
export function CopyButton(props: {
  /** The text that goes to the clipboard */
  text: string
  /** Tooltip and accessible name, saying what is copied: "Copy photo id" */
  label: string
  className?: string
}) {
  const { text, label, className } = props
  const [copied, setCopied] = useState(false)

  useEffect(
    function resetCopiedMark() {
      if (!copied) return
      const timer = window.setTimeout(() => setCopied(false), COPIED_MS)
      return () => window.clearTimeout(timer)
    },
    [copied],
  )

  const Icon = copied ? ClipboardDocumentCheckIcon : ClipboardDocumentIcon
  return (
    <Tooltip label={copied ? m.ui_copy_done() : label}>
      <button
        type="button"
        aria-label={label}
        onClick={() => {
          void copyText(text).then((ok) => setCopied(ok))
        }}
        className={twMerge(
          'inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md align-middle text-zinc-500 hover:bg-zinc-950/5 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white',
          className,
        )}
      >
        <Icon aria-hidden className={twMerge('size-4', copied && 'text-green-600')} />
        <span className="sr-only" aria-live="polite">
          {copied ? m.ui_copy_done() : ''}
        </span>
      </button>
    </Tooltip>
  )
}
