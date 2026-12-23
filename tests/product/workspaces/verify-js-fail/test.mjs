import test from "node:test";
import { add } from "./add.mjs";

test("adds", () => {
  if (add(1, 1) !== 2) throw new Error("observed failure");
});
