const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch only the mobile app, workspace packages it imports, and root node_modules
// (where pnpm stores linked packages under .pnpm). Avoid watching .turbo, postgres, or .next.
config.watchFolders = [
  projectRoot,
  path.resolve(monorepoRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'packages/shared'),
  path.resolve(monorepoRoot, 'packages/api-client'),
];

// Ignore ephemeral pnpm pacquet-stage/tmp directories inside root node_modules
const existingBlockList = config.resolver.blockList
  ? Array.isArray(config.resolver.blockList)
    ? config.resolver.blockList
    : [config.resolver.blockList]
  : [];
config.resolver.blockList = [
  ...existingBlockList,
  /.*_pacquet-stage_.*/,
  /.*[/\\]\.pnpm-task-run-state[^/\\]*.*/,
  /.*[/\\]\.pnpm-debug\.log.*/,
  /node_modules[/\\]\.pnpm[/\\].*\.tmp.*/,
  /.*[/\\]\.turbo[/\\].*/,
];

// Ensure Metro resolves packages in both local and workspace root node_modules
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];
config.resolver.unstable_enableSymlinks = true;

// @expo/metro-runtime@4.0.1 imports 'web-streams-polyfill/ponyfill/es6' (v3 path),
// while @livekit/react-native pulls in web-streams-polyfill@4.x where '.' is the ponyfill.
const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'web-streams-polyfill/ponyfill/es6') {
    return context.resolveRequest(context, 'web-streams-polyfill', platform);
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
