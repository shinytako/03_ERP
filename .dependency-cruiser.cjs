/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-cross-module-internals",
      comment: "Un módulo no importa archivos internos de otro módulo; solo su servicio público.",
      severity: "error",
      from: { path: "^src/modules/([^/]+)/" },
      to: {
        path: "^src/modules/([^/]+)/",
        pathNot: ["^src/modules/$1/", "^src/modules/[^/]+/public\\.ts$"],
      },
    },
    {
      name: "modules-only-core-or-public",
      comment: "Un módulo solo importa el núcleo o el servicio público de otro módulo.",
      severity: "error",
      from: { path: "^src/modules/" },
      to: {
        path: "^src/",
        pathNot: ["^src/modules/", "^src/core/"],
      },
    },
    {
      name: "core-does-not-import-modules",
      comment: "El núcleo no importa módulos operativos.",
      severity: "error",
      from: { path: "^src/core/" },
      to: { path: "^src/modules/" },
    },
    {
      name: "no-docs-in-src",
      comment: "El código no importa documentos de gobernanza.",
      severity: "error",
      from: { path: "^src/" },
      to: { path: "^docs/" },
    },
    {
      name: "web-does-not-import-jobs",
      comment: "El proceso web no carga el trabajo de limpieza.",
      severity: "error",
      from: { path: "^src/(app/|proxy\\.ts$|core/)" },
      to: { path: "^src/jobs/" },
    },
    {
      name: "jobs-do-not-import-app",
      comment: "El trabajo de limpieza no entra a Next.js.",
      severity: "error",
      from: { path: "^src/jobs/" },
      to: { path: "^src/app/" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
    },
  },
};
