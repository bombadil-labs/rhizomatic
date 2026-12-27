# Changes

## 0.13.0-next.3 · Generation 2 alpha

- CLI reads now fail when the store is missing. Applications can opt in
  with `localStore(path, { create: false })`. Imports can still create a store.

## 0.13.0-next.2 · Generation 2 alpha

- `compare --after-config` verifies the second export with its own trust
  settings. A missing issuer observation now has a diagnostic.

## 0.13.0-next.1 · Generation 2 alpha

- `explain` follows rows supplied as relation arguments through imported
  programs. `compare` uses the same links to identify additions and
  withdrawals. Existing replay files work without re-export.

## 0.13.0-next.0 · Generation 2 alpha

The working version of Rhizomatic now uses generation 2, profile `preview.1`.
The TypeScript alpha uses the npm tag `rhizomatic@next` and requires Node.js 24.

### Breaking changes

- In the TypeScript package, import support comparison, report
  encoding and verification from `rhizomatic/telemetry`. This includes
  `compareSupport`, `decodeSupport`, `verifySupport` and the associated
  types and accessors. Observations and portable results stay in
  `rhizomatic/result`. Existing files and CLI commands still work.
- Generation 1 is retired. Keep existing data, keys, stores and software
  together if you need to read them. Consult the
  [archived release history](https://github.com/bombadil-labs/rhizomatic/blob/alg1-final/CHANGELOG.md)
  for the older packages. Start generation 2 with a new local store.
  There is no compatible upgrade or automatic conversion.
- For users of the development branch, the package now keeps nine wire
  constants internal. These are `ASSERTION_DOMAIN`, `SIGNATURE_DOMAIN`,
  `FILE_DOMAIN`, `MEMBER_DOMAINS`, `REQUEST_DOMAIN`, `EVIDENCE_MEDIA`,
  `OBSERVATION_ROLE`, `RECEIPT_ROLE` and `MIME`. Use the package readers
  and writers for those formats. The wire bytes are unchanged.

### Available now

- Publish signed assertions and program declarations, run a program by pin
  over local SQLite containers and query records by key.
- Check a received file offline, compare which evidence supports an answer
  and run a different policy on the same material.
- Try the [offline example](README.md#try-it-offline) or follow the
  [TypeScript guide](typescript/README.md) to build a first store.
