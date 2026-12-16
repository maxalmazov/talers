/* Bundles web/*.ts into the two scripts the page loads: js/app.js on the phone, js/pc.js on a computer. */
import * as esbuild from "esbuild";

const common = {
  bundle: true,
  format: "iife",
  target: "chrome90",
  charset: "utf8",
  legalComments: "none",
  logLevel: "warning",
};
await Promise.all([
  esbuild.build({ ...common, entryPoints: ["web/app.ts"], outfile: "assets/js/app.js" }),
  esbuild.build({ ...common, entryPoints: ["web/pc.ts"], outfile: "assets/js/pc.js" }),
]);
