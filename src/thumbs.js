// Renders small pictures of finds for the cabinet and find cards, using a separate tiny renderer.
import * as THREE from 'three';
import { findMesh } from './items.js';

let renderer, scene, camera;
const cache = new Map();

function setup() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(160, 160, false);
  renderer.setPixelRatio(1);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#6b6152', 1.6));
  const key = new THREE.DirectionalLight('#fff3dd', 2.2);
  key.position.set(1, 2, 1.5);
  scene.add(key);
  camera = new THREE.PerspectiveCamera(30, 1, 0.001, 10);
}

export function findThumbnail(find) {
  if (cache.has(find.id)) return cache.get(find.id);
  if (!renderer) setup();
  const mesh = findMesh(find, 1);
  mesh.rotation.set(0.5, 0.7, 0);
  scene.add(mesh);
  // frame the object
  const box = new THREE.Box3().setFromObject(mesh);
  const size = box.getSize(new THREE.Vector3()).length();
  const center = box.getCenter(new THREE.Vector3());
  camera.position.copy(center).add(new THREE.Vector3(0, size * 0.9, size * 1.7));
  camera.lookAt(center);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(mesh);
  cache.set(find.id, url);
  return url;
}
