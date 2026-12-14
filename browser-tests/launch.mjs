// Shared browser launch options for the browser checks.
// Default: the supplied Chromium with software WebGL (SwiftShader), as the earlier evidence was recorded.
// W5_REAL_GPU=1: no software flags, so the browser uses its real GPU driver.
// W5_CHROME=/path/to/chrome: use an installed Chrome instead of the supplied Chromium.
export function launchOptions() {
  const options = process.env.W5_REAL_GPU
    ? {}
    : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
  if (process.env.W5_CHROME) options.executablePath = process.env.W5_CHROME;
  return options;
}
