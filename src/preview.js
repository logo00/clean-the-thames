// Small turning preview of your mudlark for the start screen's character chooser.
import * as THREE from 'three';
import { buildPlayer } from './player.js';

export function createLookPreview(canvas) {
  let renderer = null, scene, camera, figure, raf = 0;
  function setup(look) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth || 150, canvas.clientHeight || 200, false);
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#ffffff', '#6b6152', 1.7));
    const key = new THREE.DirectionalLight('#fff3dd', 2.2);
    key.position.set(1.5, 3, 2.5);
    scene.add(key);
    camera = new THREE.PerspectiveCamera(26, (canvas.clientWidth || 150) / (canvas.clientHeight || 200), 0.1, 20);
    camera.position.set(0, 1.15, 3.4);
    camera.lookAt(0, 0.98, 0);
    figure = buildPlayer(scene, look);
  }
  function loop() {
    raf = requestAnimationFrame(loop);
    figure.root.rotation.y += 0.012;
    renderer.render(scene, camera);
  }
  return {
    show(look) {
      try {
        if (!renderer) setup(look);
        else figure.setLook(look);
        if (!raf) loop();
      } catch { /* no WebGL for the preview: the chooser still works */ }
    },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
}
