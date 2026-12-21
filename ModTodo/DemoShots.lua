-- Dev builds only (the TOC's do-not-package block; tools/package.js leaves this file out): allows
-- /mtd demo shots, which hides the DEMO markers for screenshots. Players never get a marker-less demo.
local _, ns = ...
ns.demoShotsAllowed = true
