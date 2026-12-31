import { test } from "node:test";
import assert from "node:assert/strict";
import { guardRender } from "../web/gl-lost.js";

function fake(render) {
  const state = { lost: false, drawn: 0 };
  const renderer = { getContext: () => ({ isContextLost: () => state.lost }), render: (...a) => { state.drawn++; render?.(state, ...a); } };
  guardRender(renderer);
  return { state, renderer };
}

test("lost context: the render is skipped and resumes afterwards", () => {
  const { state, renderer } = fake();
  renderer.render("scene", "camera");
  state.lost = true;
  renderer.render("scene", "camera");
  assert.equal(state.drawn, 1);
  state.lost = false;
  renderer.render("scene", "camera");
  assert.equal(state.drawn, 2);
});

test("context lost in the middle of a render: the loop goes on", () => {
  const { renderer } = fake((s) => { s.lost = true; throw new TypeError("shaderSource"); });
  assert.doesNotThrow(() => renderer.render());
});

test("other render errors are not hidden", () => {
  const { renderer } = fake(() => { throw new Error("x"); });
  assert.throws(() => renderer.render(), /x/);
});
