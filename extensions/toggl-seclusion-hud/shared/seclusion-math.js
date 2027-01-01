/* Facade uniting seclusion-math-core, seclusion-buff-copy, and seclusion-stitch (MV3 + Node). */
(function (root) {
  const isCommonJs = typeof module !== 'undefined' && module.exports && typeof require === 'function';
  const core = isCommonJs ? require('./seclusion-math-core.js') : root && root.SeclusionHudCore;
  const buffCopy = isCommonJs ? require('./seclusion-buff-copy.js') : root && root.SeclusionHudBuffCopy;
  const stitch = isCommonJs ? require('./seclusion-stitch.js') : root && root.SeclusionHudStitch;

  const api = {
    ...(core || {}),
    ...(buffCopy || {}),
    ...(stitch || {}),
  };

  if (isCommonJs) module.exports = api;
  if (root) root.SeclusionHudMath = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
