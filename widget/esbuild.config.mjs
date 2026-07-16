import * as esbuild from "esbuild";
import { mkdirSync } from "node:fs";

mkdirSync("widget/dist", { recursive: true });

const watch = process.argv.includes("--watch");

/** @type {import('esbuild').BuildOptions} */
const options = {
  entryPoints: ["widget/src/index.ts"],
  bundle: true,
  outfile: "widget/dist/widget.js",
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  minify: true,
  sourcemap: true,
  legalComments: "none",
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log("Watching widget/src → widget/dist/widget.js");
} else {
  await esbuild.build(options);
  console.log("Built widget/dist/widget.js");
}
