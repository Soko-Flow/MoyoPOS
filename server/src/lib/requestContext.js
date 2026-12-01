const { AsyncLocalStorage } = require("node:async_hooks");

const storage = new AsyncLocalStorage();

module.exports = {
  run: (store, fn) => storage.run(store, fn),
  get: () => storage.getStore(),
};
