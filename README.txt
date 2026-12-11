Three.js + Rapier Game Maker

Serve this folder over HTTP (not file://). The game canvas is mounted inside <div id="game">.
Assets: guy.glb, male2.glb, and building.glb (the newly supplied building model).
The character and building palette buttons render previews from their actual GLB files.
Editor: Move / Rotate / Scale tool buttons; click objects to select; edit properties on right.
Play: WASD, Space, Y. Mobile: joystick, Jump, Attack.
The walking motion is procedurally applied to available skeleton bones; the reference GIF is included.
Zero-health characters are replaced by an articulated Rapier rigid-body ragdoll connected with spherical joints.
