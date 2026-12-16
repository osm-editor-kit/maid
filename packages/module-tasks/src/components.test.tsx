import { describe, expect, it } from 'bun:test'
import type { Editor } from '@osm-editor-kit/maid-core'
import type { EntityInfo } from '@osm-editor-kit/maid-renderer'
import { formatShortcut, isApplePlatform } from '@osm-editor-kit/maid-ui'
import type { ReactElement } from 'react'
import * as server from 'react-dom/server'
import { createTasksStore } from './store.ts'
import { TaskContent } from './TaskContent.tsx'
import { createTaskSection } from './TaskSection.tsx'
import { createTasksView } from './TasksView.tsx'
import { makeFile, openedStore, renderable } from './test-support.ts'

const render = server.renderToStaticMarkup as (node: ReactElement) => string
// the dock reads the graph and follows its changes: an empty graph that never changes
const editor = {
  history: { staging: { graph: { hasEntity: () => undefined } }, on: () => () => {} },
} as unknown as Editor

const file = makeFile([{ id: 'with-option', osm: ['way/1'], options: true }, { id: 'plain' }])

const entity = (tags: Record<string, string>): EntityInfo =>
  ({ id: 'w1', type: 'way', tags, readOnly: false }) as unknown as EntityInfo

describe('TaskContent', () => {
  it('shows the title, the description, the diff and an Apply button for the option', () => {
    const store = openedStore(file)
    const out = render(
      <TaskContent
        store={store}
        index={0}
        editor={editor}
        entity={entity({ highway: 'service', note: 'x' })}
        hasRefs
      />,
    )
    expect(out).toContain('data-testid="tasks-content-with-option"')
    expect(out).toContain('Task with-option')
    expect(out).toContain('<strong>this</strong>')
    expect(out).toContain('data-testid="tasks-apply-fix"')
    expect(out).toContain('+ surface=asphalt')
    expect(out).toContain('− note=x')
    for (const status of ['done', 'ignored', 'skipped', 'open']) {
      expect(out).toContain(`data-testid="tasks-status-${status}"`)
    }
  })

  it('names the feature an option changes beside its label: the selected one as "this way"', () => {
    const store = openedStore(file)
    const out = render(
      <TaskContent
        store={store}
        index={0}
        editor={editor}
        entity={entity({ highway: 'service' })}
        hasRefs
        select={() => {}}
      />,
    )
    expect(out).toContain('data-testid="tasks-feature-w1"')
    expect(out).toContain('data-selected="true"')
    expect(out).toContain('this way')
  })

  it('shows Shift+A on the Apply button of each option that can be applied, repeated for the later ones', () => {
    const two = makeFile([{ id: 'two', osm: ['way/1'], options: true }])
    two.features[0]!.properties.options!.push({ id: 'lit', label: 'Lit', set: { lit: 'yes' } })
    const out = render(
      <TaskContent
        store={openedStore(two)}
        index={0}
        editor={editor}
        entity={entity({ highway: 'service' })}
        hasRefs
        onNext={() => {}}
        hasNext
      />,
    )
    const keys = [...out.matchAll(/data-testid="tasks-key"[^>]*>([^<]*)</g)].map(
      (match) => match[1],
    )
    // as the platform the test runs on writes them: ⇧A on a Mac, Shift+A elsewhere
    const apply = formatShortcut('Shift+A', isApplePlatform())
    const next = formatShortcut('Shift+N', isApplePlatform())
    expect(keys).toEqual([apply, `2×${apply}`, next])
    expect(out).toContain('aria-keyshortcuts="Shift+A"')
    expect(out).toContain('aria-keyshortcuts="Shift+N"')
  })

  it('gives no Shift+A to an option that is applied already', () => {
    const out = render(
      <TaskContent
        store={openedStore(file)}
        index={0}
        editor={editor}
        entity={entity({ surface: 'asphalt' })}
        hasRefs
      />,
    )
    expect(out).not.toContain('data-testid="tasks-key"')
  })

  it('says "Already applied" instead of the button when the tags are there', () => {
    const store = openedStore(file)
    const out = render(
      <TaskContent
        store={store}
        index={0}
        editor={editor}
        entity={entity({ surface: 'asphalt' })}
        hasRefs
      />,
    )
    expect(out).toContain('data-testid="tasks-applied-fix"')
    expect(out).not.toContain('data-testid="tasks-apply-fix"')
  })

  it('shows the options without Apply when there is no feature', () => {
    const out = render(<TaskContent store={openedStore(file)} index={0} editor={editor} hasRefs />)
    expect(out).toContain('data-testid="tasks-option-fix"')
    expect(out).not.toContain('tasks-apply-fix')
  })

  it('shows Mapillary links as links', () => {
    const withImage = makeFile([{ id: 'm' }])
    withImage.features[0]!.properties.mapillary = ['123456']
    const out = render(
      <TaskContent store={openedStore(withImage)} index={0} editor={editor} hasRefs={false} />,
    )
    expect(out).toContain('href="https://www.mapillary.com/app/?pKey=123456"')
    expect(out).toContain('rel="noopener noreferrer"')
    expect(out).not.toContain('<img')
  })

  it('folds many photos behind a button with their number, so the title keeps its room', () => {
    const links = (photos: number) => {
      const many = makeFile([{ id: 'm' }])
      many.features[0]!.properties.mapillary = Array.from({ length: photos }, (_, i) => `${i + 1}`)
      const out = render(
        <TaskContent store={openedStore(many)} index={0} editor={editor} hasRefs={false} />,
      )
      return { out, shown: out.split('mapillary.com/app').length - 1 }
    }
    expect(links(20).shown).toBe(3)
    expect(links(20).out).toContain('+17')
    expect(links(4).shown).toBe(4)
    expect(links(4).out).not.toContain('tasks-links-more')
  })
})

describe('TasksView', () => {
  const View = (store: ReturnType<typeof createTasksStore>) => createTasksView(store, {})
  const props = {
    editor,
    select: () => {},
    selected: [] as string[],
    highlight: () => {},
    readOnly: () => false,
    display: 'normal' as const,
    setDisplay: () => {},
  }

  it('shows the empty state without a list', () => {
    const Tasks = View(renderable(createTasksStore()))
    const out = render(<Tasks {...props} />)
    expect(out).toContain('data-testid="tasks-view"')
    expect(out).toContain('No task list loaded')
  })

  it('shows the counts, the rows and the current task without a feature', () => {
    const store = openedStore(file)
    store.getState().actions.setStatus(1, 'done')
    const Tasks = View(store)
    const out = render(<Tasks {...props} />)
    expect(out).toContain('data-testid="tasks-row-with-option"')
    expect(out).toContain('data-testid="tasks-row-plain"')
    expect(out).toMatch(/data-testid="tasks-count-open"[^>]*>1</)
    expect(out).toMatch(/data-testid="tasks-count-done"[^>]*>1</)
    // the current task (the first open one) names an OSM element that is not selected: shown here, options without Apply
    expect(out).toContain('data-testid="tasks-current"')
    expect(out).not.toContain('tasks-apply-fix')
  })

  it('keeps the current task beside the list when its feature is selected too', () => {
    const Tasks = View(openedStore(file))
    const out = render(<Tasks {...props} selected={['w1']} />)
    expect(out).toContain('data-testid="tasks-current"')
    expect(out).toContain('data-testid="tasks-next"')
    expect(out).toContain('data-testid="tasks-show"')
  })

  it('marks the row of the current task with aria-current and the strong highlight only', () => {
    const Tasks = View(openedStore(file))
    const out = render(<Tasks {...props} />)
    const row = (id: string) =>
      out.match(new RegExp(`<button[^>]*data-testid="tasks-row-${id}"[^>]*>`))?.[0] ?? ''
    expect(row('with-option')).toContain('aria-current="true"')
    expect(row('with-option')).toContain('bg-blue-100')
    expect(row('plain')).not.toContain('aria-current')
    expect(row('plain')).not.toContain('bg-blue-100')
  })

  it('draws at most 200 rows and offers Show more', () => {
    const many = makeFile(Array.from({ length: 450 }, (_, i) => ({ id: `t${i}` })))
    const Tasks = View(openedStore(many))
    const out = render(<Tasks {...props} />)
    expect(out.match(/data-testid="tasks-row-/g)).toHaveLength(200)
    expect(out).toContain('data-testid="tasks-show-more"')
    expect(out).toContain('250 left')
  })

  it('lists the errors of a file that could not be read', () => {
    const store = renderable(createTasksStore())
    store.getState().actions.fail({
      fileName: 'bad.geojson',
      errors: [
        {
          path: 'features[0].properties.osm[0]',
          message: 'an OSM reference must look like way/123',
        },
      ],
    })
    const Tasks = View(store)
    const out = render(<Tasks {...props} />)
    expect(out).toContain('data-testid="tasks-error"')
    expect(out).toContain('bad.geojson is not a valid task file')
    expect(out).toContain('features[0].properties.osm[0]')
  })
})

describe('TaskContent: a feature that is not in OSM', () => {
  const props = { website: 'https://www.openstreetmap.org', onRetry: () => {} }
  it('says it was deleted, by whom and when, links its history and offers to ignore the task', () => {
    const store = openedStore(file)
    const out = render(
      <TaskContent
        store={store}
        index={0}
        editor={editor}
        hasRefs
        {...props}
        absent={[
          {
            id: 'w1',
            absence: {
              kind: 'deleted',
              user: 'mock-remapper',
              timestamp: '2026-12-10T09:14:00Z',
              changeset: 170000001,
              version: 2,
            },
          },
        ]}
      />,
    )
    expect(out).toContain('This feature was deleted in OpenStreetMap.')
    expect(out).toContain('Deleted by mock-remapper on')
    expect(out).toContain('href="https://www.openstreetmap.org/way/1/history"')
    expect(out).toContain('href="https://www.openstreetmap.org/changeset/170000001"')
    expect(out).toContain('data-testid="tasks-absence-ignore"')
    // no "select the feature on the map": there is none to select
    expect(out).not.toContain('Select the feature on the map')
  })

  it('has its own text for an id that is not in OSM, and "Try again" after an error', () => {
    const store = openedStore(file)
    const notFound = render(
      <TaskContent
        store={store}
        index={0}
        editor={editor}
        hasRefs
        {...props}
        absent={[{ id: 'w1', absence: { kind: 'not-found' } }]}
      />,
    )
    expect(notFound).toContain('This feature does not exist in OpenStreetMap.')
    expect(notFound).toContain('data-testid="tasks-absence-ignore"')
    const failed = render(
      <TaskContent
        store={store}
        index={0}
        editor={editor}
        hasRefs
        {...props}
        absent={[{ id: 'w1', absence: { kind: 'failed', reason: 'OSM API answered 503' } }]}
      />,
    )
    expect(failed).toContain('The feature could not be loaded: OSM API answered 503')
    expect(failed).toContain('data-testid="tasks-absence-retry-w1"')
    expect(failed).not.toContain('data-testid="tasks-absence-ignore"')
  })
})

describe('TaskSection: the hint in the inspector', () => {
  const tasksFile = makeFile([
    { id: 'now', osm: ['way/1'] },
    { id: 'other', osm: ['way/2', 'way/3'] },
    { id: 'third', osm: ['way/3'] },
  ])
  const way = (id: string) => ({ ...entity({}), id }) as EntityInfo
  const hint = (store: ReturnType<typeof createTasksStore>, ...ids: string[]) => {
    const Section = createTaskSection(store)
    const all = ids.map(way)
    return render(
      <Section
        entity={all[0]!}
        entities={all.length > 1 ? all : undefined}
        editor={editor}
        select={() => {}}
      />,
    )
  }

  it('says whether the feature is of the current task or another one, with title and status', () => {
    const store = openedStore(tasksFile)
    store.getState().actions.setStatus(1, 'done')
    expect(hint(store, 'w1')).toContain('Belongs to the current task')
    const other = hint(store, 'w2')
    expect(other).toContain('Belongs to a task')
    expect(other).toContain('Task other')
    expect(other).toContain('Done')
    expect(other).toContain('data-testid="tasks-hint-open-other"')
    expect(hint(store, 'w3')).toContain('Belongs to 2 tasks')
  })

  it('names each task once for several features, and is empty without a task or a list', () => {
    const store = openedStore(tasksFile)
    const several = hint(store, 'w1', 'w2', 'w3', 'w9')
    expect(several.match(/data-testid="tasks-hint-open-/g)).toHaveLength(3)
    expect(several).toContain('Tasks of the selection: 3')
    expect(hint(store, 'w9')).toBe('')
    expect(hint(store, 'w8', 'w9')).toBe('')
    expect(hint(renderable(createTasksStore()), 'w1')).toBe('')
  })
})
