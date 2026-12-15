import { moduleStorage, type Editor } from '@osm-editor-kit/maid-core'
import { useExtensionPoint } from '@osm-editor-kit/maid-core/react'
import { PresetIcon } from './PresetIcon'
import { createReferenceLoader } from './reference'

/** The OSM Wiki's answers for the "i" buttons: one loader per editor, on its fetch and query cache */
const referenceLoaders = new WeakMap<Editor, ReturnType<typeof createReferenceLoader>>()
function referenceLoaderFor(editor: Editor) {
  let loader = referenceLoaders.get(editor)
  if (!loader) {
    loader = createReferenceLoader({
      fetch: editor.fetch,
      queries: editor.queries,
      storage: moduleStorage(),
      now: () => Date.now(),
    })
    referenceLoaders.set(editor, loader)
  }
  return loader
}

/**
 * The icon of a combo value (the schema's `icons`, fields/Combo.tsx), from the same sprites as the preset icons.
 * Module-level, so its identity is stable for PresetFields.
 */
function renderFieldIcon(icon: string) {
  return <PresetIcon icon={icon} className="size-5 fill-current" />
}

/**
 * What `PresetFields` gets in the inspector of one feature and of several alike: the field types that modules bring
 * (`inspector.field`), the icons of the combo values and the wiki's answers. What only one feature has stays in
 * Inspector.tsx: the base tags (revert), "Add field", the address context, the measuring tape, and the field's side on
 * the map, which is drawn for one way.
 */
export function useFieldWiring(editor: Editor) {
  const moduleFields = useExtensionPoint(editor, 'inspector.field')
  return {
    components: Object.fromEntries(moduleFields.map((item) => [item.type, item.component])),
    renderIcon: renderFieldIcon,
    loadReference: referenceLoaderFor(editor),
  }
}
