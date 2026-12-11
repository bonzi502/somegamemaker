Three.js + Rapier Game Maker

Run from a local static web server (ES modules and GLB assets require HTTP, not file://).
For example, use VS Code Live Server or any static hosting service. No npm install is required.

Controls:
- Editor: click an object, T translate, R rotate, Shift+S scale; gizmo handles can also be dragged.
- Play: WASD, Space jump, Y attack. Mobile uses joystick + Jump + Attack.
- NPC behavior: wander, follow player, chase other teams.

Assets:
- assets/guy.glb and assets/male2.glb are the supplied character models.
- assets/walk-reference.gif is the supplied walking reference. The models contain a rig but no embedded animation clip, so the project procedurally animates the leg and arm bones to approximate the walking cycle.

Ragdoll note: on zero health, the character is replaced by an articulated set of Rapier capsule rigid bodies connected by spherical joints (bone-segment physics). This is a physical ragdoll skeleton, not a mesh-only fall animation.
