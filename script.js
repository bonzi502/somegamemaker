import * as THREE from 'three';

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ==========================================
// ERROR HANDLING
// ==========================================

window.addEventListener('error', (e) => {
    console.error(e.error || e.message);

    const hint = document.querySelector('#hint');

    if (hint) {
        hint.textContent = 'Editor error: ' + (e.message || 'Unknown error');
    }
});

window.addEventListener('unhandledrejection', (e) => {
    console.error(e.reason);

    const hint = document.querySelector('#hint');

    if (hint) {
        hint.textContent = 'A resource failed to load. Check CDN access and asset paths.';
    }
});

// ==========================================
// BASIC SETUP
// ==========================================

const viewport = document.querySelector('#game');
const status = document.querySelector('#status');

const $ = (selector) => document.querySelector(selector);

const scene = new THREE.Scene();

scene.background = new THREE.Color(0x9aa8bb);
scene.fog = new THREE.Fog(0x9aa8bb, 35, 100);

const camera = new THREE.PerspectiveCamera(
    55,
    1,
    0.1,
    300
);

camera.position.set(10, 9, 13);

const renderer = new THREE.WebGLRenderer({
    antialias: true
});

renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;

viewport.appendChild(renderer.domElement);

const orbit = new OrbitControls(camera, renderer.domElement);

orbit.target.set(0, 1, 0);
orbit.enableDamping = true;

// ==========================================
// LIGHTING
// ==========================================

scene.add(
    new THREE.HemisphereLight(
        0xffffff,
        0x667080,
        2
    )
);

const sun = new THREE.DirectionalLight(0xffffff, 2.3);

sun.position.set(8, 15, 7);
sun.castShadow = true;

scene.add(sun);

// ==========================================
// FLOOR AND GRID
// ==========================================

const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100),
    new THREE.MeshStandardMaterial({
        color: 0x66736d,
        roughness: 1
    })
);

floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;

scene.add(floor);

const grid = new THREE.GridHelper(
    100,
    100,
    0x394b48,
    0x84918a
);

grid.position.y = 0.01;

scene.add(grid);

// ==========================================
// GLOBAL VARIABLES
// ==========================================

let world = null;
let RAPIER = null;

let rapierReady = false;

let objects = [];
let selected = null;

let playing = false;

let player = null;
let playerBody = null;

let clock = new THREE.Clock();

let keys = {};

let joystick = {
    x: 0,
    z: 0
};

let attackCooldown = 0;

const loader = new GLTFLoader();

const models = {};

const teamColors = {
    blue: 0x4d83ff,
    red: 0xf04c58,
    green: 0x46c77a,
    yellow: 0xf0c84c
};

// ==========================================
// RESIZE
// ==========================================

function resize() {
    const w = Math.max(1, viewport.clientWidth);
    const h = Math.max(1, viewport.clientHeight);

    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    renderer.setSize(w, h);
}

new ResizeObserver(resize).observe(viewport);

resize();

// ==========================================
// MAIN RENDER LOOP
// ==========================================

function renderViewport() {
    requestAnimationFrame(renderViewport);

    orbit.update();

    renderer.render(scene, camera);
}

renderViewport();

// ==========================================
// RAPIER PHYSICS
// ==========================================

async function initializePhysics() {
    try {
        const rapierModule = await import(
            'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.17.3/+esm'
        );

        RAPIER = rapierModule.default || rapierModule;

        await RAPIER.init();

        world = new RAPIER.World({
            x: 0,
            y: -9.81,
            z: 0
        });

        world.createCollider(
            RAPIER.ColliderDesc
                .cuboid(50, 0.1, 50)
                .setTranslation(0, -0.1, 0)
        );

        rapierReady = true;

        console.info('Rapier physics initialized');

        if (status) {
            status.textContent = 'EDITOR';
        }

    } catch (err) {
        console.error('Rapier initialization failed:', err);

        if (status) {
            status.textContent = 'EDITOR · PHYSICS OFFLINE';
        }

        const hint = $('#hint');

        if (hint) {
            hint.textContent = `Physics is offline.
Check the Rapier CDN connection to play.`;
        }
    }
}

initializePhysics();

// ==========================================
// MODEL LOADING
// ==========================================

const modelEntries = {
    guy: './assets/guy.glb',
    male2: './assets/male2.glb',
    building: './assets/building.glb'
};

const modelsReady = Promise.all(
    Object.entries(modelEntries).map(async ([name, url]) => {
        try {
            models[name] = await loader.loadAsync(url);

            console.info('Loaded model:', name);

        } catch (error) {
            console.warn('Could not load model:', url, error);
        }
    })
);

// ==========================================
// MODEL PREVIEWS
// ==========================================

function renderModelPreview(kind, canvasId) {
    const gltf = models[kind];
    const canvas = document.getElementById(canvasId);

    if (!gltf || !canvas) return;

    const mini = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true
    });

    mini.setPixelRatio(1);

    mini.setSize(
        canvas.width,
        canvas.height,
        false
    );

    const previewScene = new THREE.Scene();

    previewScene.background = new THREE.Color(0x202a40);

    previewScene.add(
        new THREE.HemisphereLight(
            0xffffff,
            0x667080,
            2
        )
    );

    const light = new THREE.DirectionalLight(0xffffff, 2);

    light.position.set(3, 5, 4);

    previewScene.add(light);

    const model = gltf.scene.clone(true);

    const box = new THREE.Box3().setFromObject(model);

    const size = box.getSize(new THREE.Vector3());

    const center = box.getCenter(new THREE.Vector3());

    model.position.sub(center);

    previewScene.add(model);

    const previewCamera = new THREE.PerspectiveCamera(
        35,
        canvas.width / canvas.height,
        0.01,
        100
    );

    const max = Math.max(
        size.x,
        size.y,
        size.z,
        1
    );

    previewCamera.position.set(
        max * 1.8,
        max * 1.2,
        max * 2.1
    );

    previewCamera.lookAt(0, 0, 0);

    mini.render(previewScene, previewCamera);
}

modelsReady.then(() => {
    renderModelPreview('guy', 'preview-guy');
    renderModelPreview('male2', 'preview-male2');
    renderModelPreview('building', 'preview-building');
});

// ==========================================
// OBJECT CREATION
// ==========================================

function makeBlock(kind) {
    let geometry;

    if (kind === 'wedge') {
        geometry = new THREE.BufferGeometry();

        const vertices = [
            -0.5, 0, -0.5,
             0.5, 0, -0.5,
             0.5, 0,  0.5,
            -0.5, 0,  0.5,
            -0.5, 1, -0.5,
             0.5, 1, -0.5
        ];

        geometry.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(vertices, 3)
        );

        geometry.setIndex([
            0, 2, 1,
            0, 3, 2,
            0, 1, 5,
            0, 5, 4,
            1, 2, 5,
            2, 3, 4,
            2, 4, 5,
            3, 0, 4
        ]);

        geometry.computeVertexNormals();

    } else {
        geometry = new THREE.BoxGeometry(1, 1, 1);
    }

    const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
            color: 0x6b8cff
        })
    );

    mesh.castShadow = true;
    mesh.receiveShadow = true;

    return mesh;
}

function tintModel(root, color) {
    root.traverse((object) => {
        if (!object.isMesh) return;

        object.castShadow = true;
        object.receiveShadow = true;

        if (object.material) {
            object.material = object.material.clone();

            object.material.color?.set(color);
        }
    });
}

// ==========================================
// ADD OBJECT
// ==========================================

function add(kind) {
    let root;

    if (kind === 'block' || kind === 'wedge') {
        root = makeBlock(kind);

    } else if (models[kind]) {
        root = models[kind].scene.clone(true);

        if (kind !== 'building') {
            tintModel(root, teamColors.blue);
        }

        const box = new THREE.Box3().setFromObject(root);

        const size = box.getSize(new THREE.Vector3());

        const center = box.getCenter(new THREE.Vector3());

        const target = kind === 'building' ? 5 : 2.1;

        const fit = target / Math.max(
            size.x,
            size.y,
            size.z,
            0.001
        );

        root.position.x -= center.x;
        root.position.z -= center.z;
        root.position.y -= box.min.y;

        root.scale.setScalar(fit);

    } else {
        root = new THREE.Group();

        const body = new THREE.Mesh(
            new THREE.CapsuleGeometry(0.32, 0.8, 4, 8),
            new THREE.MeshStandardMaterial({
                color: teamColors.blue
            })
        );

        body.position.y = 1;

        root.add(body);
    }

    root.position.set(
        (Math.random() - 0.5) * 5,
        kind === 'block' || kind === 'wedge' ? 0.5 : 0,
        (Math.random() - 0.5) * 5
    );

    scene.add(root);

    const object = {
        id: crypto.randomUUID(),

        kind,

        name:
            kind === 'male2'
                ? 'Male 2'
                : kind === 'building'
                    ? 'Building'
                    : kind[0].toUpperCase() + kind.slice(1),

        root,

        team: 'blue',

        mode: 'npc',

        behavior: 'wander',

        health: 100,

        speed: 2.5,

        dead: false,

        ragdoll: null,

        walkT: Math.random() * 6,

        baseColor:
            kind === 'block' || kind === 'wedge'
                ? 0x6b8cff
                : teamColors.blue
    };

    objects.push(object);

    refreshList();

    select(object);

    return object;
}

// ==========================================
// OBJECT LIST
// ==========================================

function refreshList() {
    const box = $('#objectList');

    box.innerHTML = '';

    objects.forEach((object) => {
        const button = document.createElement('button');

        button.className = 'list-item';

        button.textContent =
            (object.mode === 'player' ? '★ ' : '') +
            object.name;

        button.onclick = () => select(object);

        box.appendChild(button);
    });
}

// ==========================================
// TRANSFORM CONTROLS
// ==========================================

const gizmo = new TransformControls(
    camera,
    renderer.domElement
);

gizmo.addEventListener('dragging-changed', (event) => {
    orbit.enabled = !event.value;
});

gizmo.addEventListener('objectChange', () => {
    syncInputs();
});

scene.add(gizmo.getHelper());

// ==========================================
// OBJECT SELECTION
// ==========================================

function select(object) {
    selected = object;

    gizmo.detach();

    if (object) {
        gizmo.attach(object.root);

        $('#emptyProps').hidden = true;
        $('#props').hidden = false;

        $('#pName').value = object.name;

        $('#basicProps').hidden =
            !['block', 'wedge'].includes(object.kind);

        $('#charProps').hidden =
            !['guy', 'male2'].includes(object.kind);

        $('#pColor').value =
            '#' + object.baseColor.toString(16).padStart(6, '0');

        $('#pTeam').value = object.team;
        $('#pMode').value = object.mode;
        $('#pBehavior').value = object.behavior;
        $('#pHealth').value = object.health;
        $('#pSpeed').value = object.speed;

        syncInputs();

    } else {
        $('#emptyProps').hidden = false;
        $('#props').hidden = true;
    }
}

function syncInputs() {
    if (!selected) return;

    const position = selected.root.position;

    $('#pX').value = position.x.toFixed(2);
    $('#pY').value = position.y.toFixed(2);
    $('#pZ').value = position.z.toFixed(2);

    $('#pRot').value = THREE.MathUtils.radToDeg(
        selected.root.rotation.y
    ).toFixed(0);

    $('#pScale').value = selected.root.scale.x.toFixed(2);
}

// ==========================================
// TEAM COLORS
// ==========================================

function applyTeam(object) {
    object.team = $('#pTeam').value;

    const color = teamColors[object.team];

    object.root.traverse((node) => {
        if (node.isMesh && node.material?.color) {
            node.material = node.material.clone();

            node.material.color.set(color);
        }
    });

    object.baseColor = color;
}

// ==========================================
// PROPERTY EVENTS
// ==========================================

$('#pName').onchange = () => {
    if (!selected) return;

    selected.name = $('#pName').value;

    refreshList();
};

$('#pColor').oninput = () => {
    if (!selected) return;

    selected.baseColor = parseInt(
        $('#pColor').value.slice(1),
        16
    );

    selected.root.traverse((node) => {
        if (node.isMesh && node.material?.color) {
            node.material.color.set(selected.baseColor);
        }
    });
};

$('#pTeam').onchange = () => {
    if (selected) applyTeam(selected);
};

$('#pMode').onchange = () => {
    if (!selected) return;

    selected.mode = $('#pMode').value;

    if (selected.mode === 'player') {
        objects.forEach((object) => {
            if (object !== selected) {
                object.mode = 'npc';
            }
        });

        player = selected;
    }

    refreshList();
};

$('#pBehavior').onchange = () => {
    if (selected) {
        selected.behavior = $('#pBehavior').value;
    }
};

$('#pHealth').onchange = () => {
    if (selected) {
        selected.health = Math.max(
            1,
            Math.min(100, +$('#pHealth').value || 100)
        );
    }
};

$('#pSpeed').onchange = () => {
    if (selected) {
        selected.speed = Math.max(
            0.5,
            Math.min(8, +$('#pSpeed').value || 2.5)
        );
    }
};

// ==========================================
// POSITION / ROTATION / SCALE
// ==========================================

for (const id of ['pX', 'pY', 'pZ', 'pRot', 'pScale']) {
    $('#' + id).onchange = () => {
        if (!selected) return;

        const object = selected;

        const position = object.root.position;

        if (id === 'pX') {
            position.x = +$('#pX').value;
        }

        if (id === 'pY') {
            position.y = +$('#pY').value;
        }

        if (id === 'pZ') {
            position.z = +$('#pZ').value;
        }

        if (id === 'pRot') {
            object.root.rotation.y = THREE.MathUtils.degToRad(
                +$('#pRot').value
            );
        }

        if (id === 'pScale') {
            object.root.scale.setScalar(
                Math.max(0.2, +$('#pScale').value)
            );
        }

        syncInputs();
    };
}

// ==========================================
// DELETE OBJECT
// ==========================================

$('#deleteBtn').onclick = () => {
    if (!selected) return;

    scene.remove(selected.root);

    objects = objects.filter(
        object => object !== selected
    );

    if (player === selected) {
        player = null;
    }

    select(null);

    refreshList();
};

// ==========================================
// TRANSFORM TOOL BUTTONS
// ==========================================

$('#moveTool').onclick = () => {
    gizmo.setMode('translate');
};

$('#rotateTool').onclick = () => {
    gizmo.setMode('rotate');
};

$('#scaleTool').onclick = () => {
    gizmo.setMode('scale');
};

// ==========================================
// PALETTE BUTTONS
// ==========================================

document.querySelectorAll('.object-btn').forEach((button) => {
    button.onclick = () => {
        add(button.dataset.kind);
    };
});

// ==========================================
// SELECT OBJECT WITH MOUSE
// ==========================================

renderer.domElement.addEventListener('pointerdown', (event) => {
    if (playing || gizmo.axis) return;

    const rect = renderer.domElement.getBoundingClientRect();

    const mouse = new THREE.Vector2(
        (event.clientX - rect.left) / rect.width * 2 - 1,
        -(event.clientY - rect.top) / rect.height * 2 + 1
    );

    const raycaster = new THREE.Raycaster();

    raycaster.setFromCamera(mouse, camera);

    const hits = raycaster.intersectObjects(
        objects.map(object => object.root),
        true
    );

    if (!hits.length) return;

    let object3D = hits[0].object;

    const object = objects.find((entry) => {
        let current = object3D;

        while (current) {
            if (current === entry.root) return true;

            current = current.parent;
        }

        return false;
    });

    if (object) {
        select(object);
    }
});

// ==========================================
// KEYBOARD CONTROLS
// ==========================================

window.addEventListener('keydown', (event) => {
    keys[event.key.toLowerCase()] = true;

    if ([' ', 'arrowup', 'arrowdown'].includes(event.key.toLowerCase())) {
        event.preventDefault();
    }

    if (event.key.toLowerCase() === 'r' && !playing) {
        gizmo.setMode('rotate');
    }

    if (event.key.toLowerCase() === 't' && !playing) {
        gizmo.setMode('translate');
    }

    if (event.key.toLowerCase() === 's' && !playing && event.shiftKey) {
        gizmo.setMode('scale');
    }

    if (event.key.toLowerCase() === 'y' && playing) {
        attack();
    }

});

window.addEventListener('keyup', (event) => {
    keys[event.key.toLowerCase()] = false;
});

// ==========================================
// MOBILE JOYSTICK
// ==========================================

const stick = $('#stick');
const knob = $('#stickKnob');

let stickId = null;

stick.addEventListener('pointerdown', (event) => {
    stickId = event.pointerId;

    stick.setPointerCapture(stickId);

    moveStick(event);
});

stick.addEventListener('pointermove', (event) => {
    if (event.pointerId === stickId) {
        moveStick(event);
    }
});

stick.addEventListener('pointerup', () => {
    stickId = null;

    joystick = {
        x: 0,
        z: 0
    };

    knob.style.transform = 'translate(0, 0)';
});

stick.addEventListener('pointercancel', () => {
    stickId = null;

    joystick = {
        x: 0,
        z: 0
    };

    knob.style.transform = 'translate(0, 0)';
});

function moveStick(event) {
    const rect = stick.getBoundingClientRect();

    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);

    const length = Math.hypot(dx, dy);

    const scale = Math.min(
        1,
        48 / (length || 1)
    );

    joystick = {
        x: dx * scale / 48,
        z: dy * scale / 48
    };

    knob.style.transform =
        `translate(${dx * scale}px, ${dy * scale}px)`;
}

// ==========================================
// GAME BUTTONS
// ==========================================

$('#jumpBtn').onclick = () => jump();

$('#attackBtn').onclick = () => attack();

// ==========================================
// JUMP
// ==========================================

function jump() {
    if (!playing || !playerBody || !rapierReady) return;

    const velocity = playerBody.linvel();

    if (Math.abs(velocity.y) < 0.15) {
        playerBody.applyImpulse(
            {
                x: 0,
                y: 5.5,
                z: 0
            },
            true
        );
    }
}

// ==========================================
// ATTACK
// ==========================================

function attack() {
    if (!playing || attackCooldown > 0 || !player) return;

    attackCooldown = 0.55;

    for (const object of objects) {
        if (
            object === player ||
            ['block', 'wedge', 'building'].includes(object.kind) ||
            object.dead
        ) {
            continue;
        }

        if (
            object.root.position.distanceTo(player.root.position) < 2.1
        ) {
            object.health = Math.max(0, object.health - 25);

            if (object.health === 0) {
                kill(object);
            }
        }
    }
}

// ==========================================
// CHARACTER PHYSICS
// ==========================================

function makePlayerBody(object) {
    if (!rapierReady) return;

    if (object.body) {
        world.removeRigidBody(object.body);
    }

    object.body = world.createRigidBody(
        RAPIER.RigidBodyDesc
            .dynamic()
            .setTranslation(
                object.root.position.x,
                Math.max(0.9, object.root.position.y + 1),
                object.root.position.z
            )
            .lockRotations()
    );

    object.collider = world.createCollider(
        RAPIER.ColliderDesc
            .capsule(0.48, 0.34)
            .setFriction(0.8),
        object.body
    );

    if (object === player) {
        playerBody = object.body;
    }
}

// ==========================================
// DEATH
// ==========================================

function kill(object) {
    if (object.dead) return;

    object.dead = true;

    if (object.body) {
        world.removeRigidBody(object.body);

        object.body = null;
    }

    createBoneRagdoll(object);

    if (object === player) {
        playing = false;

        $('#loseScreen').classList.add('show');

        status.textContent = 'DEFEAT';
    }
}

// ==========================================
// BONE-BASED RAGDOLL
// ==========================================

function createBoneRagdoll(object) {
    if (!rapierReady) {
        scene.remove(object.root);
        return;
    }

    const group = new THREE.Group();

    group.position.copy(object.root.position);

    scene.add(group);

    const material = new THREE.MeshStandardMaterial({
        color: teamColors[object.team] || 0x8fa4c8
    });

    const parts = [
        ['torso', [0, 1.25, 0], [0, 1.85, 0], 0.23],
        ['head', [0, 1.9, 0], [0, 2.25, 0], 0.17],

        ['upperL', [-0.25, 1.75, 0], [-0.48, 1.35, 0], 0.105],
        ['lowerL', [-0.48, 1.35, 0], [-0.56, 0.95, 0], 0.085],

        ['upperR', [0.25, 1.75, 0], [0.48, 1.35, 0], 0.105],
        ['lowerR', [0.48, 1.35, 0], [0.56, 0.95, 0], 0.085],

        ['thighL', [-0.13, 1.05, 0], [-0.16, 0.62, 0], 0.13],
        ['shinL', [-0.16, 0.62, 0], [-0.16, 0.18, 0], 0.095],

        ['thighR', [0.13, 1.05, 0], [0.16, 0.62, 0], 0.13],
        ['shinR', [0.16, 0.62, 0], [0.16, 0.18, 0], 0.095]
    ];

    const bodies = {};

    for (const [name, a, b, radius] of parts) {
        const A = new THREE.Vector3(...a);
        const B = new THREE.Vector3(...b);

        const midpoint = A.clone()
            .add(B)
            .multiplyScalar(0.5)
            .add(group.position);

        const length = A.distanceTo(B);

        const mesh = new THREE.Mesh(
            new THREE.CapsuleGeometry(
                radius,
                Math.max(0.02, length - radius * 2),
                4,
                8
            ),
            material
        );

        mesh.position.copy(midpoint);

        mesh.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            B.clone().sub(A).normalize()
        );

        mesh.castShadow = true;

        group.add(mesh);

        const rigidBody = world.createRigidBody(
            RAPIER.RigidBodyDesc
                .dynamic()
                .setTranslation(
                    midpoint.x,
                    midpoint.y,
                    midpoint.z
                )
                .setLinearDamping(0.4)
        );

        world.createCollider(
            RAPIER.ColliderDesc
                .capsule(
                    Math.max(0.03, length / 2 - radius),
                    radius
                )
                .setDensity(1),
            rigidBody
        );

        bodies[name] = {
            rb: rigidBody,
            mesh
        };
    }

    const links = [
        ['torso', 'head', [0, 2.0, 0]],

        ['torso', 'upperL', [-0.25, 1.7, 0]],
        ['upperL', 'lowerL', [-0.48, 1.35, 0]],

        ['torso', 'upperR', [0.25, 1.7, 0]],
        ['upperR', 'lowerR', [0.48, 1.35, 0]],

        ['torso', 'thighL', [-0.13, 1.05, 0]],
        ['thighL', 'shinL', [-0.16, 0.62, 0]],

        ['torso', 'thighR', [0.13, 1.05, 0]],
        ['thighR', 'shinR', [0.16, 0.62, 0]]
    ];

    for (const [a, b, position] of links) {
        const anchor = new THREE.Vector3(...position)
            .add(group.position);

        const localA = anchor.clone()
            .sub(bodies[a].mesh.position);

        const localB = anchor.clone()
            .sub(bodies[b].mesh.position);

        const joint = RAPIER.JointData.spherical(
            {
                x: localA.x,
                y: localA.y,
                z: localA.z
            },
            {
                x: localB.x,
                y: localB.y,
                z: localB.z
            }
        );

        world.createImpulseJoint(
            joint,
            bodies[a].rb,
            bodies[b].rb,
            true
        );
    }

    object.ragdoll = {
        g: group,
        bodies
    };

    scene.remove(object.root);
}

// ==========================================
// UPDATE RAGDOLLS
// ==========================================

function updateRagdolls() {
    for (const object of objects) {
        if (!object.ragdoll) continue;

        for (const part of Object.values(object.ragdoll.bodies)) {
            const position = part.rb.translation();
            const rotation = part.rb.rotation();

            part.mesh.position.set(
                position.x,
                position.y,
                position.z
            );

            part.mesh.quaternion.set(
                rotation.x,
                rotation.y,
                rotation.z,
                rotation.w
            );
        }
    }
}

// ==========================================
// WALKING ANIMATION
// ==========================================

function animateWalk(object, dt, moving) {
    object.walkT += dt * (moving ? 8 : 2);

    const bones = [];

    object.root.traverse((node) => {
        if (node.isSkinnedMesh && node.skeleton) {
            bones.push(...node.skeleton.bones);
        }
    });

    for (const bone of bones) {
        const name = (bone.name || '').toLowerCase();

        if (name.includes('upperleg')) {
            bone.rotation.x =
                Math.sin(object.walkT) *
                (moving ? 0.48 : 0.025) *
                (name.includes('_l') ? -1 : 1);
        }

        if (name.includes('lowerleg')) {
            bone.rotation.x =
                Math.max(0, Math.sin(object.walkT + 0.8)) *
                (moving ? 0.45 : 0.02);
        }

        if (name.includes('upperarm')) {
            bone.rotation.x =
                Math.sin(object.walkT + Math.PI) *
                (moving ? 0.3 : 0.02) *
                (name.includes('_l') ? -1 : 1);
        }
    }
}

// ==========================================
// CHARACTER MOVEMENT
// ==========================================

function moveChar(object, direction, dt) {
    const moving = direction.lengthSq() > 0.01;

    if (moving) {
        direction.normalize();

        object.root.position.addScaledVector(
            direction,
            object.speed * dt
        );

        object.root.rotation.y = Math.atan2(
            direction.x,
            direction.z
        );
    }

    animateWalk(object, dt, moving);
}

// ==========================================
// START GAME
// ==========================================

function startGame() {
    if (!rapierReady) {
        $('#hint').textContent = `Physics is offline.
Reload with an internet connection to play.`;

        return;
    }

    if (!player) {
        player = objects.find(
            object =>
                object.kind === 'guy' ||
                object.kind === 'male2'
        ) || add('guy');

        player.mode = 'player';

        refreshList();
    }

    objects.forEach((object) => {
        if (
            object.kind === 'guy' ||
            object.kind === 'male2'
        ) {
            makePlayerBody(object);
        }
    });

    playerBody = player.body;

    playing = true;

    $('#loseScreen').classList.remove('show');

    status.textContent = 'PLAYING';

    gizmo.detach();

    $('#hint').textContent =
        'WASD / joystick · Space jump · Y / Attack hit nearby opponents';
}

// ==========================================
// STOP GAME
// ==========================================

function stopGame() {
    playing = false;

    status.textContent = 'EDITOR';

    $('#loseScreen').classList.remove('show');

    if (player && player.body) {
        world.removeRigidBody(player.body);

        player.body = null;
    }

    playerBody = null;

    $('#hint').textContent =
        'Select an object • drag to move • T move · R rotate · Shift+S scale';
}

// ==========================================
// GAME BUTTON EVENTS
// ==========================================

$('#playBtn').onclick = startGame;

$('#stopBtn').onclick = stopGame;

$('#retryBtn').onclick = () => {
    for (const object of objects) {
        if (!object.ragdoll) continue;

        for (const part of Object.values(object.ragdoll.bodies)) {
            world.removeRigidBody(part.rb);
        }

        scene.remove(object.ragdoll.g);

        object.ragdoll = null;

        object.root.visible = true;

        scene.add(object.root);

        object.dead = false;

        object.health = 100;
    }

    stopGame();

    startGame();
};

// ==========================================
// MAIN GAME UPDATE
// ==========================================

function frame() {
    requestAnimationFrame(frame);

    const dt = Math.min(clock.getDelta(), 0.04);

    orbit.update();

    if (!playing) return;

    attackCooldown = Math.max(
        0,
        attackCooldown - dt
    );

    // Camera-relative movement

    const forward = new THREE.Vector3(
        -Math.sin(camera.rotation.y),
        0,
        -Math.cos(camera.rotation.y)
    );

    const right = new THREE.Vector3(
        forward.z,
        0,
        -forward.x
    );

    const direction = new THREE.Vector3();

    if (keys.w || keys.arrowup) {
        direction.add(forward);
    }

    if (keys.s || keys.arrowdown) {
        direction.sub(forward);
    }

    if (keys.d || keys.arrowright) {
        direction.add(right);
    }

    if (keys.a || keys.arrowleft) {
        direction.sub(right);
    }

    direction.x += joystick.x;
    direction.z += joystick.z;

    // Player movement

    if (player && !player.dead && playerBody) {
        const velocity = playerBody.linvel();

        if (direction.lengthSq() > 0.01) {
            direction.normalize();

            playerBody.setLinvel(
                {
                    x: direction.x * player.speed,
                    y: velocity.y,
                    z: direction.z * player.speed
                },
                true
            );

            const position = playerBody.translation();

            player.root.position.set(
                position.x,
                position.y - 1,
                position.z
            );

            player.root.rotation.y = Math.atan2(
                direction.x,
                direction.z
            );

            animateWalk(player, dt, true);

        } else {
            playerBody.setLinvel(
                {
                    x: 0,
                    y: velocity.y,
                    z: 0
                },
                true
            );

            const position = playerBody.translation();

            player.root.position.set(
                position.x,
                position.y - 1,
                position.z
            );

            animateWalk(player, dt, false);
        }
    }

    // NPC behavior

    for (const object of objects) {
        if (
            object === player ||
            object.dead ||
            !['guy', 'male2'].includes(object.kind)
        ) {
            continue;
        }

        const direction = new THREE.Vector3();

        if (object.behavior === 'wander') {
            object.walkT += dt;

            if (
                !object.wanderTarget ||
                object.root.position.distanceTo(object.wanderTarget) < 0.6
            ) {
                object.wanderTarget = new THREE.Vector3(
                    (Math.random() - 0.5) * 18,
                    0,
                    (Math.random() - 0.5) * 18
                );
            }

            direction.copy(object.wanderTarget)
                .sub(object.root.position);

        } else if (
            object.behavior === 'follow' &&
            player
        ) {
            direction.copy(player.root.position)
                .sub(object.root.position);

        } else if (
            object.behavior === 'chase' &&
            player &&
            object.team !== player.team
        ) {
            direction.copy(player.root.position)
                .sub(object.root.position);
        }

        if (direction.length() > 1.2 && object.body) {
            direction.normalize();

            object.body.setLinvel(
                {
                    x: direction.x * object.speed,
                    y: object.body.linvel().y,
                    z: direction.z * object.speed
                },
                true
            );

            object.root.rotation.y = Math.atan2(
                direction.x,
                direction.z
            );

            animateWalk(object, dt, true);

        } else if (object.body) {
            object.body.setLinvel(
                {
                    x: 0,
                    y: object.body.linvel().y,
                    z: 0
                },
                true
            );

            animateWalk(object, dt, false);
        }
    }

    // Physics simulation

    if (rapierReady && world) {
        world.step();
    }

    // Sync NPC positions

    for (const object of objects) {
        if (!object.body || object === player) continue;

        const position = object.body.translation();

        object.root.position.set(
            position.x,
            position.y - 1,
            position.z
        );
    }

    // Update ragdolls

    updateRagdolls();
}

// Start game loop

frame();
