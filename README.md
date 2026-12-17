# InkFold Studio

A standalone copy of InkFold Studio v15: photograph manga pages, separate ink from paper, draw, color and letter on layers, then assemble and export chapters. This version includes the freehand cut-and-move selection and swipe-to-delete layers plus adjustable border weight and oval and box speech bubbles. The editor is plain HTML, CSS, and JavaScript. No ChatGPT account, API key, backend, or npm dependencies are needed.

## Run on Windows or macOS

1. Extract the ZIP. Open the `inkfold-studio` folder (the one with `package.json`) in VS Code or Google Antigravity.
2. Install [Node.js LTS](https://nodejs.org/en/download) if you don't already have Node.js 22 or newer. Reopen the editor/terminal after installing it.
3. In the editor's terminal, run:

   ```sh
   npm run dev
   ```

4. Open <http://127.0.0.1:5173/> in your browser. Refresh after editing files. Press Ctrl+C in the terminal to stop.
   If the port is busy, use `npm run dev -- --port 5174`. On Windows, if PowerShell blocks `npm.ps1`, use `npm.cmd run dev`.

## Edit and publish

- `dist/index.html`: editor layout and controls
- `dist/studio.css`: styles, including the phone layout
- `dist/studio.js`: scanning, drawing, layers, project saves, and export
- `dist/fonts/`: bundled fonts and their licenses
- `npm run build`: checks JavaScript syntax; the app is already built and the publish folder is `dist`

To make a new public link, sign in to [Netlify Drop](https://app.netlify.com/drop) and drag in the **dist folder**, not the ZIP or the whole project. Open the new URL from your phone or desktop. You can also serve `dist` at the root of any HTTPS static host. No production build command is required. Use HTTPS for camera access outside local preview.

## Bring your drawings with you

The ZIP contains the app, not your drawings. In the **old** site on the browser/device with your work, open **Export → Editable project • JSON**. On the new site or local preview, choose **Export → Open project backup** and select your file. The backup opens as a separate chapter. Editable backups can include original scans, so keep them private.

Projects are stored in the current browser, not synced across devices or addresses. Keep your JSON backups somewhere safe. Don't put them in the public `dist` folder or a public repository.

## v13 workflow

- Start with **Scan a page**, **Camera**, or a separate **Try a sample** workspace. Import a batch of photos and crop each in order. Use **Keep pencil**, **Clean ink**, optional blue-line suppression, and **Compare** (left = aligned photo, right = cleaned page). The binding-curve slider is manual, not automatic dewarping. For JPG/PNG imports, InkFold saves the original file in the project. Working images are capped at 5,000 pixels per side and 12 MP. **Export → Original scan file** retrieves the source.
- Use **Fit**, **+ / −**, **100%**, and **Hand**. On desktop, hold Space to pan or use Ctrl/Cmd + wheel over the artboard to zoom. On touch devices, enable Hand to pan/pinch. Set custom width and height for a new blank canvas; PNG export can resize any existing canvas without reworking its layers.
- **Fill → Use color layer under ink** puts color below the scanned ink. Gap and tolerance controls help on open line work. Edit panel borders after creation; drag the selected panel's corners to resize or inside to move. Optional snapping and clipping apply when you choose them. Phone-width Text settings show a live crop of the lettering on the art.
- **Export → Whole chapter • PNG ZIP** downloads numbered PNGs in reading order. **Clean ink SVG** traces lightly smoothed monochrome contours; it isn't AI tracing or pencil vectorization. Chapter Print/PDF uses the browser print dialog.
- **Save recovery point** and **Recover saved work** are local to the browser. Up to three recovery points are kept subject to available browser storage. Transfer safely to another device by downloading and opening an editable JSON backup. No automatic sync or server-side art storage.

## v14 improvements

- **Add your first page** offers Camera and Choose photos. Blank page, practice, and recovery are separate. Export appears after a chapter opens.
- Selecting a drawing tool exits Hand mode. The bar above the art shows the active tool, layer and any active panel clip. The desktop inspector does not move the canvas; on phone-width screens it is a bottom sheet with **Done**.
- For a multi-photo import, crop and clean page one, then choose **Use this cleanup for the batch**. The remaining photos keep their sources and appear in Chapter with **Check crop** badges. Alternatively, crop them one at a time.
- **Chapters** keeps distinct local projects, each with its own recovery history. The previous single chapter is migrated on open. **Open backup** restores a copy instead of replacing the current chapter. Backups are still the cross-device transfer path.

## v15 visual update

The folded-corner mark, charcoal-and-coral palette and responsive drawing desk now use a single icon family. On desktop, tools are left, zoom and Hand are in the middle, and undo/settings/layers are right. Chapter uses larger, uncropped thumbnails; secondary actions such as Backup and New chapter are under **More**. The welcome comparison is the same Night Bus sample processed in InkFold, not a change to the user's work. Projects, local storage, and export formats remain compatible with v14.


## Reuse a background or separately scanned character

1. Open the source project and its page. Choose **Draw → Layers → Copy page** (or **Chapter → More → Copy current page**). **Whole page** takes a snapshot of the visible artwork. **Scan ink only** copies the cleaned scanned ink without the paper.
2. Switch projects in the same tab and open the destination page. In **Layers**, select where to insert and choose **Paste as layer**. Move the new layer beneath any characters it should sit behind. Use **Move / resize image** to adjust the placement.
3. For a panel-shaped crop, put the frame on a separate layer. Select the image layer and choose the frame under **Clip layer to panel**. You can move the image independently, reshape the frame or remove the mask. Use PNG or Print / PDF to export the layered composition; clean ink SVG remains a scan-only export.

Copied pages do not share edits with the source or with each other. This clipboard lasts until you reload the tab; pasted layers are saved in the destination project and included in its editable backup.
