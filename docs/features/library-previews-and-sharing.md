# Library previews and incoming sharing

Development version 1.9.7.

## Library viewers

The web and native library viewers provide fullscreen previews,
inline renaming and text editing. Code previews use non-executing
syntax highlighting.

Native specialized library previews use pushed file navigation
routes. Photo and video libraries retain their media viewer.

## PDF previews

Web PDF media uses a same-origin framing exception in the
dedicated identity proxy. Other responses retain the default
anti-framing policy.

Mobile PDF previews download authenticated media into temporary
private cache storage. PDFKit and PdfRenderer render one page
at a time. Documents are limited to 128 MiB, with a maximum
target rendered dimension of 2000 pixels.

External download remains available as a fallback. Rasterized
mobile previews do not provide selectable PDF text.

## Incoming sharing

Expo Sharing supplies incoming file payloads. The account
dashboard presents a destination picker before starting the
existing chunked upload protocol.

The picker excludes app containers and protected folders.
Library compatibility is estimated client-side, with server
validation remaining authoritative.

The initial integration supports one file per operation.
iOS extension signing and App Group support require validation.

## App-container mutations

Account dashboard users may rename and delete eligible existing
files, but cannot create or overwrite application-owned files,
create application folders, or modify file contents.

Authorized application operations and developer database-record
management are separate from these dashboard permissions.

## Verification

Standalone automated tests, native runtime testing and historical
code reviews were deferred in this batch.

Finder operation correctness and sideloaded sharing compatibility
remain outstanding.

See docs/ACTIVE_TASKS.md for deferred work and deployment evidence.


## iOS share extension batch imports

The extension accepts up to 20 files, including photo and video selections,
subject to the existing 512 MB per-file preparation limit and account quota.
Files can supply security-scoped URLs and Photos can supply temporary media
representations. The extension prepares local copies before showing the
destination picker. Library destinations display icons matching their types.

Uploads proceed in selection order with the current file number and confirmed
bytes shown. A retry resumes the exact incomplete upload. Files already
committed remain in the destination if a later file fails. Cancelling discards
only pending local copies and the incomplete transfer. The host app and
extension still require the same authorized App Group and an active scoped
upload credential. The expanded share-sheet activation rules and Swift code
ship in a native build.

## GLB previews

With the Expo development server on port 8137, run `node scripts/check-offline-viewers.mjs --model` from `apps/dashboard`. The disposable Chrome profile saves an animated GLB, checks material opacity and compares the rendered projections after drag, wheel zoom, animation and reset. The disconnected pass rejects unexpected network reads. Omit `--model` to check spreadsheets and offline edit replay. These checks cover browser input, not a physical touchscreen.

The dashboard uses the same model viewer for saved previews and online files. Both file services call renderModel. Joint transforms follow the [glTF skinning model](https://github.khronos.org/glTF-Tutorials/gltfTutorial/gltfTutorial_020_Skins.html) with one set of four influences per vertex, up to 256 joints per skin and the first supported animation clip. The service samples up to eight embedded PNG or JPEG base color maps. It decodes at most 4,194,304 pixels per map, scales to 256 pixels and samples the UV coordinates within a 900-triangle preview. Textures are approximate and the original stays intact. External images are never requested. Unsupported geometry, multiple weight sets and morph targets require opening the original. Animation is available up to 900 source triangles. Saved renderings still have the 1 MiB offline limit.

Regression coverage in services/api/glb-library.test.mjs includes parent transforms, inverse bind matrices, invalid cycles and weights, embedded texture sampling, animated frame alignment and external image exclusion.

## Interactive previews on testing

Drag to orbit a model, use Shift-drag or Pan to move it, and pinch or scroll to zoom. Vector previews support zoom, pan and reset. The shared viewer projects triangles from the bounded model preview. Package cards show the supplied icon, name, author and description before available build and platform fields.

SlideDeck uses a swipeable stage, fixed-size thumbnails and a floating page counter. The PPTX reader resolves positions from layouts and masters, theme colors and supported embedded images. Complex effects and legacy slides may still fall back to simpler layouts. The viewer does not run presentation scripts. Library type icons now cover models, presentations, spreadsheets, packages and vectors. Fullscreen music limits artwork and title sizes independently of the lyrics toggle.

### DOCX and ODT reading

Document previews extract paragraph text, tabs and line breaks through the existing bounded Office package readers. The account and app file routes use the same reader. Keep downloaded saves the preview for offline use. Older saved files may need to be downloaded again to include it. Unsupported packages fall back to archive inspection. This is read-only text, without page layout, embedded objects or document editing. The reader stops at 5,000 paragraphs.

### Slide layout and list artwork

Account and app library views share the bounded Office reader. PowerPoint group transforms include the child origin and extent. Tables use their declared column widths, row heights and supported merges. OpenDocument pages use available master dimensions, positioned text, fills and safe embedded images. See the [OpenDocument 1.3 schema](https://docs.oasis-open.org/office/OpenDocument/v1.3/os/part3-schema/OpenDocument-v1.3-os-part3-schema.html) and [DrawingML group transforms](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.drawing.transformgroup). Rotation, transitions, charts, font substitution and exact typography are outside this renderer. Unpositioned documents retain the text fallback.

List artwork uses the rendered first page where available. Application packages use the same icon reader as the detail card, with available labels as a fallback. Thumbnails keep the 16 MiB source cap, the account and folder visibility checks, the two-request service limit and a 128-pixel JPEG output. Each slide may request four local PNG or JPEG assets of at most 1 MiB and 16 million input pixels each. The server regenerates each raster and never follows external links. Speaker notes remain separate.

### Editing Office previews without replacing the source

In an account spreadsheet or presentation library, **Edit a copy** opens a grid or a slide text and notes editor. The original workbook or presentation remains available to download. The editor gathers every preview page, checks worksheet names and page order, and refuses truncated grids. You can switch pages before saving. CSV, TSV and Markdown slides keep their existing editors.

The dashboard generates a new OpenDocument file with a different name. The ODS copy contains displayed cell values as text, including anything beginning with an equals sign. It does not evaluate formulas or reproduce formatting. The ODP copy uses supported slide positions, colors, text, re-encoded preview images and speaker notes. The original keeps full-resolution media, themes, animations, charts, unsupported objects and macros. The copy represents the preview. It is not a lossless conversion.

The writer in `apps/dashboard/src/office-copy.ts` creates a fresh package using fflate. It never unpacks input or reads another origin. It checks page counts, coordinates, image sources, XML and total payload limits before upload. The editor uses the library's existing quota-checked transfer. A saved ordinary library can queue an encrypted upload offline. Protected contents are unavailable offline. App containers and single-file previews do not route writes through this editor. Only a completed upload or a successful local queue write clears the editor on Save.

In a full checkout, run `node apps/dashboard/scripts/check-office-roundtrip.mjs` to reopen synthetic ODS and ODP copies with the API reader. The dashboard's offline viewer browser check also edits a workbook across sheets with the network disconnected and verifies one copy on reconnect.

### Legacy Office compatibility

The Excel 97–2003 reader applies supported number formats to saved numeric cells and formula results, including the workbook date system. It never evaluates a formula. Oversized values make the preview incomplete and prevent an incomplete spreadsheet copy. Binary PowerPoint reads the newest outline, anchored text boxes, simple solid fills and ellipses. If there is text it cannot position, the reader retains the text view. Notes must refer to the current slide. Master placeholders, grouped shapes and embedded objects can still differ from the original.

When LibreOffice and pdftotext are already available, run `node apps/dashboard/scripts/check-office-roundtrip.mjs --libreoffice` to check the rendered copies and the converted XLS and PPT using a temporary profile and synthetic fixtures.

### Binary presentation notes

A PowerPoint preview follows the selected slide's current notes reference and checks the slide identifier. Explicit speaker notes take precedence. LibreOffice may put the note text in a single positioned text box on that page. The viewer can use this box when there is no notes placeholder. It excludes unrelated notes pages, placeholders and ambiguous sets of text boxes. OpenDocument copies identify the notes frame and its slide thumbnail. Run `node apps/dashboard/scripts/check-office-roundtrip.mjs --libreoffice` with the existing LibreOffice and PDF tools to check both converted slides, multilingual notes and the workbook.
