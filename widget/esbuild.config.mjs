import * as esbuild from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("widget/dist", { recursive: true });
mkdirSync("public", { recursive: true });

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

function publishToPublic() {
  copyFileSync("widget/dist/widget.js", "public/widget.js");
  try {
    copyFileSync("widget/dist/widget.js.map", "public/widget.js.map");
  } catch {
    // sourcemap optional
  }
  console.log("Copied → public/widget.js (served by Next/Vercel)");
}

if (watch) {
  const ctx = await esbuild.context({
    ...options,
    plugins: [
      {
        name: "copy-to-public",
        setup(build) {
          build.onEnd((result) => {
            if (result.errors.length === 0) publishToPublic();
          });
        },
      },
    ],
  });
  await ctx.watch();
  console.log("Watching widget/src → widget/dist + public/widget.js");
} else {
  await esbuild.build(options);
  console.log("Built widget/dist/widget.js");
  publishToPublic();
}
