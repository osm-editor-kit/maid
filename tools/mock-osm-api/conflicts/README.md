# Newer versions for the mock's upload trial

`<scene>.json` holds newer versions of a few elements of `fixtures/<scene>.json.gz`, in the OSM API's JSON, as if
someone had changed them on the server after the map was loaded. The mock serves them under `/u/<scene>` (the upload
trial, `?mockUpload` in the app) to single and multi fetches, while `/map` still gives the fixture: the editor loads the
old version, and the upload meets a conflict. A deleted element is `"visible": false` with the version of its deletion.

These versions are **made up by hand** for the checks, like `history/`, not taken from OSM, and never cut from an
extract.

- `small.json`, for `check-save-conflict`: the toilets `n364123000` v23 (`fee` and `wheelchair` changed), the bench
  `n7599871980` v3 (deleted), the footway `w25397511` v16 (`surface` changed).
