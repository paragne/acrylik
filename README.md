# acrylik

Turn a photo into paintable outlines, a step-by-step layer plan and mixing recipes for 16 common acrylic colors.

acrylik runs entirely in your browser. Your photos never leave your device: there is no account, no upload and no tracking.

**Status:** early development. Paint mixing works, and a photo can be turned into smooth, numbered shapes with a mix for each. You can correct the depth, merge, split and simplify or add detail, with undo. Printable outlines and the step-by-step layer plan are not built yet.

## Planned for version 1

- Clean, printable outlines at true canvas size
- A layer plan from background to highlights, with an explanation of each step
- Recipes of one to three tubes for every shape, with rough parts and amounts
- Works offline and installs to your home screen

Recipes are a starting point, not an exact color match. Portraits are not supported.

## Development

Needs Node.js 24 or newer.

```
npm ci
npm run dev
npm test
npm run build
npm run check:browser   # after a build; needs Chromium, set CHROMIUM if it is not /usr/bin/chromium
```

The tests check the outline limits on the four photos in `test/fixtures/` and run 200 random edits on each, so they take several minutes.

## License

[MIT](LICENSE)

Licenses and credits for third-party work are in [third-party-notices.txt](public/third-party-notices.txt).
