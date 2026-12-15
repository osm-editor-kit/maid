import { describe, expect, test } from 'bun:test'
import { createUrlParams } from '@osm-editor-kit/maid-core'
import { fromIdUrl, migrateIdHash, toIdUrl } from './id-url'
import { shellUrlParamNames, urlLang } from './params'

test('osm.org edit link', () => {
  const { params, dropped } = fromIdUrl(
    'https://www.openstreetmap.org/edit?editor=id#map=19/52.52280/13.40230',
  )
  expect(params.get('map')).toBe('19/52.5228/13.4023')
  expect(params.has('editor')).toBe(false)
  expect(dropped).toEqual([])
})

test('selection, changeset texts and carried parameters', () => {
  const { params } = fromIdUrl(
    'https://ideditor.netlify.app/#disable_features=boundaries&hashtags=%23radnetz&id=w123,n4&map=17.25/52.5/13.4',
  )
  expect(params.get('id')).toBe('w123,n4')
  expect(params.get('hashtags')).toBe('#radnetz')
  expect(params.get('filters')).toBe('boundaries:hidden')
})

test("iD's hidden features are Maid's hidden filters, and only those go back to iD", () => {
  expect(toIdUrl('?filters=boundaries:hidden,buildings:readonly')).toBe(
    'https://www.openstreetmap.org/edit?editor=id#disable_features=boundaries',
  )
  expect(toIdUrl('?filters=buildings:readonly')).toBe(
    'https://www.openstreetmap.org/edit?editor=id',
  )
})

test('the fork "iD Radnetz Berlin": read-only features join the hidden ones, and the way table is left out', () => {
  const { params, dropped } = fromIdUrl(
    '#disable_features=water,power&readonly_features=buildings,rail&way_table=true&map=17/1/2',
  )
  expect(params.get('filters')).toBe('buildings:readonly,rail:readonly,water:hidden,power:hidden')
  expect(dropped.map((d) => d.name)).toEqual(['way_table'])
  expect(fromIdUrl('#readonly_features=rail').params.get('filters')).toBe('rail:readonly')
  // hidden wins for a feature in both, whatever comes first; a name given twice keeps its first value
  for (const hash of [
    '#disable_features=rail&readonly_features=rail',
    '#readonly_features=rail&disable_features=rail&disable_features=water',
  ])
    expect(fromIdUrl(hash).params.get('filters')).toBe('rail:readonly,rail:hidden')
  // a query parameter still wins over both
  expect(
    fromIdUrl('?filters=rail:hidden#disable_features=water&readonly_features=rail').params.get(
      'filters',
    ),
  ).toBe('rail:hidden')
})

test('dropped and unknown parameters are reported, not passed on', () => {
  const { params, dropped } = fromIdUrl('#map=17/1/2&walkthrough=true&whatever=1')
  expect([...params.keys()]).toEqual(['map'])
  expect(dropped.map((d) => d.name)).toEqual(['walkthrough', 'whatever'])
})

test('a query parameter wins over the hash, other query parameters stay', () => {
  const { params } = fromIdUrl('http://localhost:5173/?scene=dense&map=18/3/4#map=17/1/2')
  expect(params.get('map')).toBe('18/3/4')
  expect(params.get('scene')).toBe('dense')
})

test('broken map value', () => {
  expect(fromIdUrl('#map=abc').dropped[0]).toEqual({ name: 'map', why: 'could not be read' })
})

test('open in iD', () => {
  expect(toIdUrl('?map=17.00/52.5228/13.4023&id=w123&scene=dense')).toBe(
    'https://www.openstreetmap.org/edit?editor=id#map=17.00/52.5228/13.4023&id=w123',
  )
  expect(toIdUrl('')).toBe('https://www.openstreetmap.org/edit?editor=id')
})

test('round trip keeps what both editors understand', () => {
  const id = 'https://www.openstreetmap.org/edit?editor=id#map=17/52.5/13.4&id=w1&hashtags=%23x'
  expect(toIdUrl(`?${fromIdUrl(id).params.toString()}`)).toBe(id)
})

describe('a parameter a module declared with an iD name', () => {
  // the registry gives the handle, as a module does with api.urlParam
  const { handle } = createUrlParams(shellUrlParamNames()).declare(
    {
      name: 'brightness',
      parser: { parse: (v) => (Number.isFinite(Number(v)) ? v : null), serialize: (v) => v },
      iD: {
        name: 'brightness',
        // iD writes a fraction, Maid a percentage
        fromId: (v) => String(Number(v) * 100),
        toId: (v) => String(Number(v) / 100),
      },
    },
    'imagery',
  )
  const declared = [handle]

  test('an iD link gives the module parameter, converted', () => {
    const { params, dropped } = fromIdUrl('#map=17/1/2&brightness=0.5', declared)
    expect(params.get('brightness')).toBe('50')
    expect(dropped).toEqual([])
  })

  test('the module parameter goes back to iD in iD notation', () => {
    expect(toIdUrl('?map=17/1/2&brightness=50', undefined, declared)).toBe(
      'https://www.openstreetmap.org/edit?editor=id#map=17/1/2&brightness=0.5',
    )
  })

  test('without the declaration the iD name is unknown, as before', () => {
    expect(fromIdUrl('#brightness=0.5').dropped).toEqual([
      { name: 'brightness', why: 'unknown to Maid' },
    ])
    expect(toIdUrl('?brightness=50')).toBe('https://www.openstreetmap.org/edit?editor=id')
  })

  test('a declared iD name that a shell row already uses is refused', () => {
    const clash = createUrlParams().declare(
      {
        name: 'my_map',
        parser: { parse: (v) => v, serialize: (v) => v },
        iD: { name: 'map' },
      },
      'imagery',
    )
    expect(() => fromIdUrl('#map=1/2/3', [clash.handle])).toThrow(
      'iD parameter "map" (URL parameter "my_map") is already mapped to "map"',
    )
  })

  test('an alias a shell row already uses is refused too', () => {
    const clash = createUrlParams().declare(
      {
        name: 'my_background',
        parser: { parse: (v) => v, serialize: (v) => v },
        iD: { name: 'background', aliases: ['id'] },
      },
      'imagery',
    )
    expect(() => fromIdUrl('#map=1/2/3', [clash.handle])).toThrow(
      'iD parameter "id" (URL parameter "my_background") is already mapped to "id"',
    )
  })

  test('a declared iD name that Maid drops is refused', () => {
    const clash = createUrlParams().declare(
      {
        name: 'tour',
        parser: { parse: (v) => v, serialize: (v) => v },
        iD: { name: 'walkthrough' },
      },
      'help',
    )
    expect(() => toIdUrl('?map=1/2/3', undefined, [clash.handle])).toThrow('dropped by Maid')
  })
})

describe('the imagery parameters: bg (iD background, alias layer) and overlays', () => {
  // the handles the module declares (imagery/index.ts); the values are strings, and overlays' none is an empty iD value
  const plain = { parse: (v: string) => v, serialize: (v: string) => v }
  const registry = createUrlParams(shellUrlParamNames())
  const background = registry.declare(
    { name: 'bg', parser: plain, iD: { name: 'background', aliases: ['layer'] } },
    'imagery',
  ).handle
  const overlays = registry.declare(
    {
      name: 'overlays',
      parser: plain,
      iD: { name: 'overlays', toId: (v) => (v === 'none' ? '' : v) },
    },
    'imagery',
  ).handle
  const declared = [background, overlays]

  test('iD background is read as bg, and a template keeps its characters', () => {
    const { params, dropped } = fromIdUrl(
      '#map=17/1/2&background=custom:https://tiles.example.org/{z}/{x}/{y}.png?key=a b',
      declared,
    )
    expect(params.get('bg')).toBe('custom:https://tiles.example.org/{z}/{x}/{y}.png?key=a b')
    expect(dropped).toEqual([])
  })

  test('iD layer is read as bg when background is not given', () => {
    expect(fromIdUrl('#layer=Bing', declared).params.get('bg')).toBe('Bing')
  })

  test('background wins over layer, and the layer is reported', () => {
    const { params, dropped } = fromIdUrl('#layer=Bing&background=none', declared)
    expect(params.get('bg')).toBe('none')
    expect(dropped).toEqual([{ name: 'layer', why: 'background is given too' }])
  })

  test('without the declaration, background and layer are unknown to Maid', () => {
    expect(fromIdUrl('#background=Bing&layer=Bing').dropped).toEqual([
      { name: 'background', why: 'unknown to Maid' },
      { name: 'layer', why: 'unknown to Maid' },
    ])
  })

  test('the link is written with iD names, and none is left out of overlays', () => {
    expect(toIdUrl('?map=17/1/2&bg=Bing&overlays=none', undefined, declared)).toBe(
      'https://www.openstreetmap.org/edit?editor=id#map=17/1/2&background=Bing',
    )
    expect(toIdUrl('?bg=Bing&overlays=a,b', undefined, declared)).toBe(
      'https://www.openstreetmap.org/edit?editor=id#background=Bing&overlays=a,b',
    )
  })

  /** A history that records the URLs it is given, and a location of an address */
  function recorder() {
    const urls: string[] = []
    const history = {
      state: null,
      replaceState: (_state: unknown, _title: string, url: string) => urls.push(url),
    }
    const at = (href: string) => {
      const url = new URL(href)
      return { href, pathname: url.pathname, hash: url.hash } as Location
    }
    return { urls, history: history as unknown as History, at }
  }

  test('the first pass keeps what no rule knows yet, and the second pass converts it', () => {
    const { urls, history, at } = recorder()
    const template = 'custom:https://a.example/{z}/{x}/{y}.png'
    const start = `https://maid.example/?scene=small#map=17/1/2&background=${encodeURIComponent(template)}&overlays=a,b`
    migrateIdHash(at(start), history)
    // map is Maid's now; background and overlays wait in the hash, as the module's names are not declared yet
    expect(urls).toEqual([
      '/?scene=small&map=17/1/2#background=custom%3Ahttps%3A%2F%2Fa.example%2F%7Bz%7D%2F%7Bx%7D%2F%7By%7D.png&overlays=a%2Cb',
    ])
    migrateIdHash(at(`https://maid.example${urls[0]}`), history, declared, { final: true })
    expect(urls[1]).toBe(
      '/?scene=small&map=17/1/2&bg=custom%3Ahttps%3A//a.example/%7Bz%7D/%7Bx%7D/%7By%7D.png&overlays=a,b',
    )
  })

  test('the final pass drops what is still unknown, and reports it', () => {
    const { urls, history, at } = recorder()
    migrateIdHash(at('https://maid.example/#map=1/2/3&whatever=1'), history, [], { final: true })
    expect(urls).toEqual(['/?map=1/2/3'])
  })

  test('a hash with nothing of Maid in it is left alone by the first pass', () => {
    const { urls, history, at } = recorder()
    migrateIdHash(at('https://maid.example/#background=Bing'), history)
    expect(urls).toEqual([])
  })
})

describe('iD links: the language and the GPX file', () => {
  test('locale is the language of the link, by its base language, and the first one Maid has wins', () => {
    expect(fromIdUrl('#locale=de-DE').params.get('lang')).toBe('de')
    expect(fromIdUrl('#locale=fr_FR').params.get('lang')).toBe('fr')
    expect(fromIdUrl('#locale=pt-BR,es-MX,de').params.get('lang')).toBe('es')
    expect(fromIdUrl('#locale=EN').params.get('lang')).toBe('en')
  })

  test('a locale Maid does not have is left out, and a lang in the address stays', () => {
    const { params, dropped } = fromIdUrl('#locale=pt-BR')
    expect(params.has('lang')).toBe(false)
    expect(dropped).toEqual([{ name: 'locale', why: 'could not be read' }])
    expect(fromIdUrl('?lang=fr#locale=de-DE').params.get('lang')).toBe('fr')
  })

  test("the hand-over reads through the shell's language parameter", () => {
    expect(urlLang(`?${fromIdUrl('#locale=de-DE').params.toString()}`)).toBe('de')
  })

  test("Maid writes its language as iD's locale, and the round trip keeps it", () => {
    expect(toIdUrl('?lang=de')).toBe('https://www.openstreetmap.org/edit?editor=id#locale=de')
    const id = 'https://www.openstreetmap.org/edit?editor=id#locale=fr'
    expect(toIdUrl(`?${fromIdUrl(id).params.toString()}`)).toBe(id)
  })

  test("iD's gpx is the data layers' data, by the module's declaration", () => {
    const registry = createUrlParams(shellUrlParamNames())
    const data = registry.declare(
      {
        name: 'data',
        parser: { parse: (v: string) => v, serialize: (v: string) => v },
        iD: { name: 'gpx' },
      },
      'data-layers',
    ).handle
    const { params, dropped } = fromIdUrl('#gpx=https://example.org/track.gpx&map=17/1/2', [data])
    expect(params.get('data')).toBe('https://example.org/track.gpx')
    expect(dropped).toEqual([])
    expect(shellUrlParamNames()).not.toContain('gpx')
  })
})

test('the open relation is Maid only: the iD link keeps the selected member', () => {
  expect(toIdUrl('?id=w44824013&relation=r2064835')).toBe(
    'https://www.openstreetmap.org/edit?editor=id#id=w44824013',
  )
})
