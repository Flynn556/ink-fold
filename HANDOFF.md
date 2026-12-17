# InkFold Studio v15 — developer handoff

**Starter prompt:** Read `HANDOFF.md` and `README.md`, then inspect the app. Run it and check the workflow below before making my next change. Keep the layout and interactions unless I ask to change them.

## What it’s for

InkFold helps people who draw manga on paper turn a phone photo into a finished chapter. The scan should preserve the artist’s own line weight, hatching, and pencil tones. Keep cleanup adjustable rather than redrawing the artwork.

## Design decisions to preserve

- **Keep the artwork roomy.** Scan, Draw, and Chapter are separate modes. On desktop, put the Drawing Desk heading above the Photoshop-like dock, then the artboard; don’t crowd the canvas with controls. Keep the existing canvas-first phone layout and its collapsible Tools & Layers drawer.
- **Show settings for the active tool only.** Text opens its own panel, with an explicit **Add text** button, editable lettering, and font choices. Keep the oval and box speech bubbles, the caption box, and the border weight and tail length controls. No prompt on tapping the canvas. Pen and Eraser show brush settings; Fill shows its own color controls.
- **Every layer should be editable.** Blank pages start with Background. Scanned pages separate Background (paper and tones) from Drawn Ink, with new layers above. The circles only toggle visibility. Swipe left or use **⋯** to reveal Delete. Keep Undo and Redo.
- **Select means a FlipaClip-style lasso.** Draw a freehand loop, then drag inside it to cut and move just what was circled on the active layer, even through a connected stroke. It becomes a movable Cutout layer. Don’t replace this with a box selector or a temporary mask.
- **Chapter works like a timeline of pages.** Keep the ability to add, open, and reorder pages. Preserve PNG, clean-ink SVG, chapter PDF/print, and editable JSON export and import.

## Current scope and setup

- `dist/index.html`, `dist/studio.css`, and `dist/studio.js` are the editable source; the fonts ship with the app. Node.js 22+ and `npm run dev` start the preview; no dependencies or backend. Use HTTPS on a deployed site for phone camera capture. Deploy only `dist/`.
- There’s a capture guide and manual four-corner straightening. Automatic camera angle lock was an idea, not a shipped feature.
- Drafts stay in the browser for the current site address and do not sync automatically. Use a JSON backup to move a chapter to another address or device. Never include artwork backups in a public deployment.

## Quick regression check

1. Load Night Bus to check the editor layout. Then import a photo of a notebook drawing, set its corners, and adjust cleanup. Check that faint lines still survive.
2. On Drawn Ink, lasso across a connected stroke and move the selection. Check that the remainder stays put and Undo/Redo restores the right state.
3. Add and edit text, change the Fill color, then hide, delete, and undo deletion of a layer.
4. Add and reorder two pages in Chapter. Export an editable JSON backup and reopen it in a fresh browser profile; confirm the layers, edits, and page order. Check the phone-width layout as well as desktop.

## v9 controls

- Eraser size and 0–100% edge hardness are independent of Pen settings. New eraser strokes go up to 512 px and use feathering, not reduced global opacity. Older eraser strokes still render with their original settings.
- Blank pages can be created at several native resolutions up to 4K (3,840 px on the long edge). PNG exports can rescale any page without changing the original or cropping it. Rescaling a scan doesn't recover missing detail.

## v10 cursor

The Eraser cursor previews the size in canvas pixels scaled to the displayed page. It is an on-screen overlay only.

## Manga panels

New panels, pen strokes, fills, and lettering go on the selected visible layer; existing objects stay on their layers. Panel **Draw** creates shapes and reshapes individual corners. **Move** repositions or scales the frame with a rectangular box; it does not move existing artwork. **Clip drawing to this panel** only applies to new strokes and fills.

## Reusing backgrounds

Copy the current page (whole page or transparent scan ink) and paste into another chapter as an independent image layer. The clipboard stays in the same tab. Move or resize the image without altering the source. **Clip layer to panel** is a separate persistent mask for regular drawing layers: the target frame must be on another layer, reshaping the frame changes the mask, and hiding the frame's layer does not disable the mask. If the frame is deleted, the linked layer stays masked until a different frame is chosen or clipping is removed. Undo and editable backups retain the link and image positioning; full-art exports bake the mask, never the editing guides.

## Paper-first workflow (v13)

See the README v13 workflow before changing the browser-local storage keys, paint order, capture queue, or viewport. Regression-check a 2-photo batch, separate sample workspace, color below ink, zoom/pan without changing draw coordinates, one resized panel with clipping, phone live lettering preview, ordered chapter ZIP, and JSON recovery. Keep pre-v13 project backups readable.

## v14 regression checks

Verify that Hand turns off when choosing a drawing tool; canvas coordinates do not shift opening Text/Layers; phone lettering shows the page and a bottom sheet; batch import pauses to approve photo one and carries cleanup into flagged crops; migrated and new chapters reopen separately with their own recovery histories.

## v15 visual QA

Check the three toolbar groups at desktop width, the six tool buttons and fixed lettering sheet at phone width, full-page contact-sheet thumbnails, and side-by-side welcome samples. Visual accents and panels surround the art but don't alter exported colors.
