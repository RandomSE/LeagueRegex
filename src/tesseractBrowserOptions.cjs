function pagesPrefix() {
  const base = typeof __PAGES_BASE__ === "string" ? __PAGES_BASE__ : "/";
  return base.endsWith("/") ? base.slice(0, -1) : base;
}

module.exports = {
  workerBlobURL: true,
  logger() {},
  workerPath: `${pagesPrefix()}/tesseract/worker.min.js`,
};
