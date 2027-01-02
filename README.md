# ChalkSlab

ChalkSlab is a self-hosted whiteboard for quick notes and visual research across devices. Create multiple boards and sync text notes, drawings, and photos between devices.

## Run locally

With [Bun](https://bun.com/) installed, run these commands from the project directory.

```sh
bun install --frozen-lockfile
bun run start
```

Open [ChalkSlab](http://127.0.0.1:3000/), click **New board**, and edit **Untitled board** in the header to name it. Double-click or double-tap to create or edit a note. Press Enter for a new line and Escape or tap outside to finish. Drag a note with **Select** or **Text** to move it. To return to your boards, select **ChalkSlab** in the header or the back arrow on small screens.

Choose **Pen**, **Line**, **Arrow**, or **Shaded rectangle** to draw. The toolbar expands with the current color and stroke width controls. Click or tap the current color to open the palette. The tool stays active until you switch tools or press Escape.

Choose **Select** and click or tap a drawing or note to change its color. The toolbar also lets you adjust stroke width for drawings or text size for notes. Choosing a new rectangle color changes its outline and shading together.

Drag either endpoint of a selected line or arrow to change its length and direction. Drag a corner of a selected rectangle, pen stroke, or note to resize it. Drag the item itself to move it.

Paste an image onto the canvas or choose **Add photos** to pick one or more JPEG, PNG, or WebP files. With **Select**, drag a photo to move it or drag a corner to resize it proportionally. Use **Text** to write on top of a photo. Erasing an annotation leaves the photo intact. To remove the photo, select it and choose **Delete photo** or press Delete.

With the board focused, press **Ctrl+Z** or **Command+Z** to restore the last photo you deleted at its previous size and position, even after the deletion syncs. Repeat to restore earlier photos. This history stays in the current tab until you reload or leave the board. While editing a note or title, the shortcut undoes typing.

Moving and resizing a photo syncs its position and size without uploading the file again. ChalkSlab stores the exact bytes the browser supplies, including any embedded location or camera metadata. The clipboard or device picker may convert an image before handing it to ChalkSlab.

Anyone who can reach the server can retrieve photos. ChalkSlab removes a file from SQLite after 30 consecutive days without a board item referencing it. The clock starts at upload for abandoned files or when the last item using a photo is removed. Reusing the photo cancels the countdown.

The server checks for expired photos at startup and every hour, even on boards nobody opens. Older databases have no removal dates, so unused photos get a full 30 days from the first startup with cleanup enabled.

Tap or drag **Eraser** across drawings or text notes to remove whole items when you lift your finger or release the mouse. Press Escape during a drag to cancel it. On touchscreens, use one finger for the active tool and two to pan or pinch to zoom.

The server listens on `127.0.0.1:3000` by default. Set `PORT` or `CHALKSLAB_HOST` to change the listener. Boards live in `data/chalkslab.sqlite` relative to the working directory, or at the path in `CHALKSLAB_DB`. Keep the data directory when restarting.

ChalkSlab uses San Francisco where available and serves [Inter](https://rsms.me/inter/) locally as a fallback. The [Inter license](src/client/fonts/Inter-LICENSE.txt) is also available at `/licenses/inter.txt` on the running server.

For another device, share the service through a trusted private network or reverse proxy and open the board’s URL using that host. Anyone who can reach the server can read and edit every board. If a save fails, keep the tab open until the status returns to **Saved**. Closing or reloading can lose pending edits.

## Milestone 1 — Multiple boards and two-device text sync

Start a to-do list on a laptop, open the same board on a phone, and add a line. The laptop should show the change without a refresh. Notes on other boards should stay untouched.

### Implementation plan

- [x] **Set up the server.** Use strict TypeScript and one Bun process to serve the web app and sync API. Listen on localhost by default. Store boards, text items, and their revisions in SQLite.
- [x] **Build the dashboard.** At `/`, show recent boards and a prominent **New board** button. Let users create and reopen multiple boards. Give each board a stable link that opens it directly.
- [x] **Edit multiline notes.** Use Canvas 2D and native browser controls. Double-click empty space or double-tap in selection mode to start typing. Enter adds a line. Escape keeps the text and finishes editing.
- [x] **Sync in both directions.** Every five seconds, send the last known board revision and pending changes. Fetch newer items even when the local device is idle. Transfer only changed items during routine sync.
- [x] **Protect pending edits.** Keep edits to different notes. If both devices change the same note, show both versions and let the user choose or combine them. Retry failed saves while the tab stays open and warn before leaving with unsaved work.

### Manual acceptance checks

Use a desktop and a touchscreen device connected to the same host through Tailscale or a reverse proxy.

1. Create two boards from the dashboard. Write a list with a blank line on the first board. Reopen both from the dashboard and verify that only the first contains the list.
2. Open the first board’s direct link on the touchscreen and add a line. Drag the list with one finger using **Select**. Once the desktop shows the change, edit the list there and drag it with **Text**. Each device should see the other’s saved text and position on its next successful sync without reloading.
3. Edit different notes at the same time and confirm that both changes survive. Then edit the same note on both devices before either syncs. Combine the two versions and confirm that both devices show the result.
4. Disconnect one device, edit a note, and check the warning when trying to leave. Stay on the page, reconnect, and verify that the pending edit reaches the other device.
5. After syncing, restart the server and reopen both boards. Verify that the links still work and the saved text and blank lines are intact.

### Photo checks

1. Paste a reference photo on the desktop. On a touchscreen, use **Add photos** to pick several more. Check that both devices display the same photos after syncing.
2. Move a photo and drag a corner on each device. Check the proportions, try **Zoom to fit**, and confirm that moving or resizing sends no additional photo uploads.
3. Draw an arrow and write a sizing note over a photo. Erase the arrow and check that the photo and note remain. Use **Select** and **Delete photo** to remove a different photo. After it disappears on both devices, press **Ctrl+Z** or **Command+Z** in the tab that deleted it. Check that both devices show it again at the same position and size.
4. Move the same photo on both devices before either syncs. Choose a version and confirm that both devices agree. Restart the server and check that the saved board still displays the photos and annotations.

## Remaining roadmap

- [x] Add photo pasting, moving, and resizing for visual research.
- [x] Add infinite canvas navigation with panning, zooming, pinch-to-zoom, and zoom to fit.
- [x] Add a freehand pen, eraser, straight lines, arrows, and shaded rectangles.
- [ ] Add code blocks and multiple fonts.
- [ ] Support 30-day board Trash, on-demand database backups, and backups before upgrades.
- [ ] Automate standalone builds and draft releases for Linux, macOS, and Windows on x64 and ARM64.
- [ ] Add web-based updates, rollback, and manual startup and upgrade checks across versions.
- [ ] Add native Tailscale integration.
