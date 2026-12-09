// Offline support: cache the game shell and the 3D engine, update in the background.
const CACHE = "efp-3.1.0";
const SHELL = ["./", "index.html", "vendor/three.min.js", "vendor/three.module.js", "vendor/jsm/loaders/GLTFLoader.js", "vendor/jsm/utils/SkeletonUtils.js", "vendor/jsm/utils/BufferGeometryUtils.js", "vendor/jsm/postprocessing/EffectComposer.js", "vendor/jsm/postprocessing/RenderPass.js", "vendor/jsm/postprocessing/UnrealBloomPass.js", "vendor/jsm/postprocessing/OutputPass.js", "vendor/jsm/postprocessing/Pass.js", "vendor/jsm/postprocessing/ShaderPass.js", "vendor/jsm/postprocessing/MaskPass.js", "vendor/jsm/shaders/CopyShader.js", "vendor/jsm/shaders/LuminosityHighPassShader.js", "vendor/jsm/shaders/OutputShader.js", "assets/footballer.glb", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(res => { if (res.ok && new URL(e.request.url).origin === location.origin){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});
