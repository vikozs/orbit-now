// Lost WebGL context: a device (usually a phone) can take the graphics memory away from the 3D view at any time.
// three.js recovers by itself when the browser gives it back. If that does not happen within 2 s on a visible
// page, offer a reload.
export function watchContext(renderer, parent, text, button) {
  // with a lost context three r171 reads the shader log, which is then null, and the error stops the whole view
  renderer.debug.checkShaderErrors = false;
  let box = null, timer = 0;
  const clear = () => { clearTimeout(timer); box?.remove(); box = null; };
  const arm = () => {
    clearTimeout(timer);
    if (document.visibilityState === "visible" && !box && renderer.getContext().isContextLost()) timer = setTimeout(show, 2000);
  };
  const show = () => {
    if (document.visibilityState !== "visible") return; // counted again when the visitor comes back
    box = document.createElement("div");
    box.className = "gl-lost";
    box.setAttribute("role", "alert");
    const p = document.createElement("p"), b = document.createElement("button");
    p.textContent = text;
    b.type = "button"; b.textContent = button; b.onclick = () => location.reload();
    box.append(p, b);
    parent.appendChild(box);
  };
  renderer.domElement.addEventListener("webglcontextlost", arm);
  renderer.domElement.addEventListener("webglcontextrestored", clear);
  document.addEventListener("visibilitychange", arm);
}
