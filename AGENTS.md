# ChalkSlab

ChalkSlab is a self-hosted whiteboard for quick notes and visual research. Managing multiple boards and syncing them across devices are core goals. Use the [README](README.md) as the project roadmap. Its checklist describes planned work.

## Working with the owner

- Make routine implementation decisions independently. Follow existing conventions where they exist.
- Ask before choosing product behavior, committing to an architecture, or taking a risk with user data. Explain the tradeoff and recommend an approach.
- Favor built-in browser and Bun APIs. Get the owner’s approval before adding any third-party runtime dependency, including packages bundled into the browser app.
- Add necessary development-only tools independently. Explain what each tool does and why it was added.
- Keep proposals separate from confirmed decisions. Update this guide when the owner settles an open question.
- Keep the reference app unnamed throughout the project, including code, comments, documentation, and UI. Describe the intended interactions directly and use ChalkSlab’s own branding.

## Core workflows

- The first working milestone covers multiple boards and two-device text sync. Use the [manual acceptance checks](README.md#manual-acceptance-checks) to verify it.
- Open the dashboard at `/` with recent boards and a prominent **New board** button. Open a new board immediately as **Untitled board** with an editable title. Direct board links open the requested board immediately.
- Paste several reference photos onto one board and add sizing notes alongside them. A garden planning board is a representative example.
- Write a to-do list in one text note. Preserve line breaks and blank lines through editing, saving, reopening, and syncing.

## First-release editor

### Canvas and tools

- Provide an infinite canvas with panning, zooming, pinch-to-zoom, and a zoom-to-fit action that brings all board content into view.
- Start new boards with a subtle dotted grid. Follow the device’s light or dark theme by default and provide a manual theme switch.
- Keep both themes black, white, and gray. Reserve brown for primary actions.
- Use the ChalkSlab name without a logo. Set the interface and canvas notes in San Francisco with Inter as the fallback.
- Use one floating toolbar that expands to show styling controls. Show the current color in a compact picker and reveal the palette when opened.
- Include a freehand pen, eraser, straight lines, arrows, and shaded rectangles.
- Erase whole strokes, shapes, and text notes.
- Use Select to resize and recolor placed drawings and text notes. Offer stroke width for drawings and font size for notes.
- Drag either endpoint of a line or arrow to resize it. Drag a corner to resize a rectangle, freehand stroke, or text note.
- Always draw lines, arrows, and rectangles with clean, precise edges.
- Paste photos onto the canvas or use **Add photos** to choose one or more files from the device’s photo library. Move photos with Select and drag a corner to resize proportionally.
- Remove a selected photo with **Delete photo** or the Delete key. Erasing annotations must leave photos intact.
- Use Ctrl+Z or Command+Z to undo photo deletions in the current board tab, most recent first. Restore the original photo, position, and size through normal sync. Keep this action keyboard-only.

### Input and editing

- Give desktop and touch equal priority. Check each core workflow once with a mouse and keyboard and once on a touchscreen.
- Keep the active drawing tool selected after each use until the user switches tools or presses Escape.
- Use one finger for the active tool and two fingers to pan or pinch to zoom.
- Drag a placed text note to move it with either Select or Text. A tap or click with Text still opens the editor.
- Double-click empty space to type directly on the canvas. On touchscreens, double-tap empty space in selection mode. While editing text, Enter inserts a newline and Escape finishes editing and keeps the text.
- Limit first-release shortcuts to standard undo, redo, cut, copy, paste, select all, and delete commands. While typing, apply those commands to the text being edited. Omit single-letter tool shortcuts.

## Distribution and hosting

- Ubuntu Server is the first deployment. Publish six launch builds covering Linux, macOS, and Windows on both x64 and ARM64.
- Ship one [standalone Bun executable](https://bun.com/docs/compiler/executables) per supported OS and CPU architecture. Bundle the server, web assets, and Bun runtime so users only need to download and run one file. Keep the writable database and backups separate from the executable.
- Listen on localhost by default. The host can share the service through Tailscale or a reverse proxy. Native Tailscale integration is a later milestone.

## Access and recovery

- Anyone who can reach the host and has a board link can use the dashboard and view, create, edit, and delete any board. The same users can manage the server, including installing updates and restoring the entire database.
- Move deleted boards to Trash for 30 days. Anyone with board access can restore them during that window. Keep the board contents and referenced photos recoverable throughout that period.
- Remove photo bytes from SQLite after 30 consecutive days without a board item referencing them. Count from upload for abandoned files and from removal of the last reference for previously used photos. Keep photos referenced by boards in Trash.
- Back up the complete SQLite database before each upgrade and on demand. Keep every backup until someone explicitly deletes it. Do not schedule daily backups.

## Releases and updates

- Pushing a version tag such as `v0.1.0` builds all six executables and attaches them to a draft GitHub Release. The owner publishes it manually after the release checks.
- Before publication, manually check startup on Linux, macOS, and Windows. Once a previous release exists, test upgrading from it with sample boards, photos, and a board in Trash. Verify that active boards and photos survive and the trashed board can still be restored.
- Check automatically for published stable releases and show the release notes in the web UI. Wait for a user to click Update, then back up the database, install the update, and restart. Stop the upgrade if the backup fails.
- If startup fails after a database migration, preserve the failed database for diagnosis. Restore both the previous executable and the pre-upgrade database backup before accepting any new edits.

## Architecture

- Use TypeScript throughout. Run one Bun process to serve the web app and sync API, with SQLite on the same host.
- Build the dashboard, toolbar, and settings with native browser APIs and no UI framework.
- Render the board with Canvas 2D. Implement drawing, hit testing, and object selection in ChalkSlab.
- Store each board item with its latest revision in SQLite.
- Store the original photo bytes supplied by the browser, including embedded metadata, in a separate table in the same SQLite database. Board items reference the stored images. A database backup must include both board data and photos.

## First-release sync

- Allow simultaneous editing from multiple devices. Every five seconds, send the last known board revision and any pending item changes. Request changes since that revision even when there are no local edits.
- Exchange only changed items during routine sync. Upload pasted photos separately and reuse the uploaded image when moving or resizing it.
- Preserve edits to different items automatically. For concurrent edits to the same item, show both versions and let the user choose, even if the edits affect different properties. For text notes, also let the user combine the versions.
- Keep individual item deletion records for 30 days, separately from whole-board Trash. If a client’s revision predates the available change history, refresh from the full board while preserving pending local edits.
- If a save fails, keep pending edits in the open tab and retry on the five-second cycle. Warn before leaving while changes remain unsaved. Recovery after closing or reloading the tab is not guaranteed.
- Defer special handling for the rare case where one device deletes an item while another edits it.

## Development

- Use strict TypeScript, small modules, automated formatting, and linting.
- Manually test each new feature using the affected workflows. Report what you checked and any gaps. Keep development checks focused on the change.
- Keep CI minimal for now. Do not build out a large automated test suite or run a full suite on every pull request, release, or deployment. Keep release automation focused on building and packaging.

### Local commands

Run these from the repository root. Verified with Bun 1.4.4.

- `bun install --frozen-lockfile` installs the pinned development tools. TypeScript and Bun’s types provide strict checks. Biome formats and lints the project. The app has no third-party runtime dependencies.
- `bun run dev` watches the server and rebuilds browser assets on refresh. `bun run start` runs without the development watcher. Both default to `http://127.0.0.1:3000/`.
- `CHALKSLAB_DB=/tmp/chalkslab-check.sqlite PORT=34569 bun run start` runs a separate test instance on Linux or macOS. Choose a fresh database path for each manual run. Reuse that path for the restart check.
- `bun run format` applies formatting and safe lint fixes. `bun run check` checks types, formatting, and lint without editing files.
- `bun test` runs focused sync and selection checks with in-memory data. Use the [manual acceptance checks](README.md#manual-acceptance-checks) for the desktop and touch workflows.

## Branches and pull requests

- Start each task on a fresh branch from the latest `main`, including documentation changes. Never commit or push directly to `main`.
- Make small local commits after verifying the work. Ask the owner before pushing unless they have already authorized a push or requested a pull request for that task.
- Open a pull request into `main` for every change. Keep follow-up fixes on the same branch and update the existing pull request.
