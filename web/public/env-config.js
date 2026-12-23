// Placeholder for development and the build: it sets nothing, so src/config.js falls
// back to import.meta.env. In production docker/inject-env.mjs overwrites it at startup.
// Without this file the dev server answers the URL with index.html, a syntax error on every page load.
