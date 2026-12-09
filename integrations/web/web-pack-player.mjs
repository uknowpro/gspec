// Re-exports the shared GSpec web player so this folder works in place inside the repository.
// `node integrations/web/build-catalog.mjs --runtime` copies the real runtime file here into a game's folder.
export * from '../../runtime/web-pack-player.mjs';
