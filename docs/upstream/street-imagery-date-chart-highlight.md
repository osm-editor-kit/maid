# Draft: the date chart shows the share of the chosen photo type

For `@osm-editor-kit/street-imagery-react`, `PhotoDateRangeFilter` (`packages/street-imagery-react/src/filters/PhotoDateRangeFilter.tsx` in osm-editor-kit/street-imagery). Draft only until Tobias says the package may be changed.

## What Tobias wants (2026-12-02)

With the photo filter on "Flat" or "360°", the "Taken" chart shows how many of the photos per bar match it: the matching part of each bar strong, the rest subdued, so he sees where to expect photos of that type. With "All", the chart stays as it is.

## Why the package

Maid passes only `capturedAt` (the times of all photos in view). The bars are drawn inside the package from those times; Maid cannot split a bar. The photos Maid holds know their type (`NormalizedPhoto.isPano`), so the data is there, the chart just has no input for it.

## Proposed change

A new optional prop:

```ts
/**
 * Capture times (ms) of a part of `capturedAt`, for example the photos of the chosen type. Each bar then shows
 * this part strong at its foot and the rest subdued. Without it every bar is one colour, as before.
 */
highlightCapturedAt?: Iterable<number | null | undefined>
```

In the component:

```tsx
const highlightBins = highlightCapturedAt ? dateSliderBins(highlightCapturedAt, scale, BINS) : null;
```

Each bar becomes a column of two parts. The bar keeps its height (log of the total, as now). The strong part at its foot takes the share `highlight / count` of that height, so a bar with half its photos matching is half strong:

```tsx
const height =
  count === 0 ? 0 : Math.max(2, (Math.log1p(count) / Math.log1p(maxCount)) * CHART_HEIGHT_PX);
const part = highlightBins?.[index] ?? count;
return (
  <div
    className={`flex flex-1 flex-col justify-end overflow-hidden rounded-t-[1px] ${
      highlightBins
        ? inRange
          ? "bg-slate-300"
          : "bg-slate-200"
        : inRange
          ? "bg-slate-500"
          : "bg-slate-300"
    }`}
    style={{ height }}
    title={
      count > 0
        ? highlightBins
          ? text.photoCountOf(part, count)
          : text.photoCount(count)
        : undefined
    }
  >
    {highlightBins && part > 0 && (
      <div
        className={inRange ? "bg-slate-600" : "bg-slate-400"}
        // at least 1 px, so a single matching photo in a full bar still shows as a line
        style={{ height: Math.max(1, (part / count) * height) }}
      />
    )}
  </div>
);
```

- Four tones with a highlight: in range strong `slate-600`, in range rest `slate-300`, out of range strong `slate-400`, out of range rest `slate-200`. Without a highlight the two tones of today.
- The 1 px minimum is the "small neutral line" Tobias asked for as a start: a bar with few matching photos still shows a line at its foot.
- Hatching for the rest instead of a lighter tone would be a `repeating-linear-gradient` on the outer bar; left out to start.

A new text in `i18n/messages.ts`, in every language of the package:

```ts
photoCountOf: (part: number, count: number) => string;
// en: `${part.toLocaleString('en')} of ${count.toLocaleString('en')} photos`
// de: `${part.toLocaleString('de')} von ${count.toLocaleString('de')} Fotos`
```

A test next to the existing ones: with `highlightCapturedAt` a subset, the inner part's height is the share of the bar; without it the markup is unchanged.

Then a release (minor: a new optional prop).

## Maid side, after the release

In `packages/module-street-imagery/src/panel.tsx`, `DateChoice` passes the photos of the chosen kind when the kind is not "all":

```tsx
highlightCapturedAt={
  kind === 'all' ? undefined : photos.filter((photo) => photo.isPano === (kind === 'pano')).map((photo) => photo.capturedAt)
}
```

and `street-imagery.css` gets dark-mode tones for `bg-slate-600`, `bg-slate-400` and `bg-slate-200` inside `.maid-street-imagery`.
