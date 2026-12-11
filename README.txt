GitHub Pages deployment

1. Upload the CONTENTS of this folder to your GitHub Pages repository (index.html must be at the published root).
2. Keep the assets folder next to index.html.
3. In GitHub: Settings > Pages > deploy from your selected branch/folder.
4. Open the published https URL, not the repository source-code page.

The Three.js renderer initializes independently from Rapier. If Rapier's CDN is unavailable, the editor still renders and displays a physics-offline message. Play mode requires Rapier.
The render canvas is mounted inside <div id="game">.
The model palette previews use the supplied GLB assets, including assets/building.glb.
