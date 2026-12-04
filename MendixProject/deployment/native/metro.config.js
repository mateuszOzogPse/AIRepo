
const configUtils = require("C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-native/metro-config/dist");
const fs = require("fs");
const path = require("path");

// On Windows, virtual drives (e.g. Z:) can be resolved by fs.realpathSync.native
// to their underlying UNC paths (e.g. //Mac/Home/...). This breaks Metro because
// projectRoot and watchFolders end up on different roots.
function safeRealpathSync(filePath) {
    const real = fs.realpathSync.native(filePath);
    if (process.platform === "win32" && path.parse(real).root !== path.parse(filePath).root) {
        return path.resolve(filePath);
    }
    return real;
}

const projectRoot = safeRealpathSync(__dirname);
const modelerNodeRoot = safeRealpathSync("C:/Program Files/Mendix/11.17.0/modeler/tools/node");

const metroConfig = {
    projectRoot,
    watchFolders: [
        safeRealpathSync("C:/DEV/mendix/AIAppMobile/theme"),
        safeRealpathSync("C:/DEV/mendix/AIAppMobile/javascriptsource"),
        safeRealpathSync("C:/DEV/mendix/AIAppMobile/themesource"),
        safeRealpathSync("C:/DEV/mendix/AIAppMobile/.mendix-cache/modules"),
        modelerNodeRoot,
    ],
    resolver: {
        useWatchman: true,
        platforms: ["ios", "android"],
        sourceExts: ["native.js", "js", "jsx", "ts", "tsx", "cjs", "mjs", "json", "js_commonjs-exports", "js_commonjs-module"],
        extraNodeModules: {
            "@babel/runtime": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@babel/runtime",
            "big.js": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/big.js",
            "react": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react",
            "react-dom": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-dom",
            "react-native-gesture-handler": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-gesture-handler",
            "react-native": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native",
            "mendix-native": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/mendix-native",
            "hermes-compiler": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/hermes-compiler",
            "@react-native-community/cli": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-native-community/cli",
            "@react-native-community/cli-platform-android": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-native-community/cli-platform-android",
            "@react-native-community/cli-platform-ios": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-native-community/cli-platform-ios",
            "react-native-device-info": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-device-info",
            "react-native-material-menu": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-material-menu",
            "@react-navigation/bottom-tabs": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-navigation/bottom-tabs",
            "@react-navigation/core": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-navigation/core",
            "@react-navigation/drawer": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-navigation/drawer",
            "@react-navigation/native": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-navigation/native",
            "@react-navigation/stack": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-navigation/stack",
            "@react-navigation/native-stack": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-navigation/native-stack",
            "react-native-svg": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-svg",
            "react-native-tab-view": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-tab-view",
            "@react-native-vector-icons/common": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-native-vector-icons/common",
            "@d11/react-native-fast-image": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@d11/react-native-fast-image",
            "@shopify/flash-list": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@shopify/flash-list",
            "react-native-screens": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-screens",
            "react-native-localize": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-localize",
            "react-native-reanimated": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-reanimated",
            "react-native-worklets": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-worklets",
            "react-native-safe-area-context": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-safe-area-context",
            "react-native-blob-util": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/react-native-blob-util",
            "@react-native-async-storage/async-storage": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-native-async-storage/async-storage",
            "@react-native-community/datetimepicker": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-native-community/datetimepicker",
            "eventemitter3": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/eventemitter3",
            "@react-native-picker/picker": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-native-picker/picker",
            "deprecated-react-native-prop-types": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/deprecated-react-native-prop-types",
            "@react-native/metro-config": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/@react-native/metro-config",
            "mendix": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/mendix",
            "mx-global": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/mx-global",
            "mx-api": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/mendix/mx-api",
            "mx-api/data": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/mendix/mx-api/data",
            "mx-api/parser": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/mendix/mx-api/parser",
            "mx-api/session": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/mendix/mx-api/session",
            "mx-api/ui": "C:/Program Files/Mendix/11.17.0/modeler/tools/node/node_modules/mendix/mx-api/ui"
        }
    },
    serializer: {
        // The React Native CLI resolves react-native/setup-env from projectRoot, where react-native
        // is not installed, so resolve it from the Studio Pro node_modules instead.
        getModulesRunBeforeMainModule: () => [require.resolve("react-native/setup-env", { paths: [modelerNodeRoot] })],
    },
    server: {
        rewriteRequestUrl(url) {
            // react-native is not installed under projectRoot; it lives in the Studio Pro
            // app bundle (modelerNodeRoot, a watch folder) and is only wired up for module
            // resolution via resolver.extraNodeModules. Metro's serve-time single-asset
            // handler (getAsset) ignores extraNodeModules and does path.resolve(projectRoot,
            // relativePath), which lands on a non-existent path and throws ENOENT (e.g. when
            // LogBox requests close.png). Redirect those asset requests to the real
            // app-bundle location via unstable_path so getAsset resolves the actual file.
            const marker = "/assets/node_modules/react-native/";
            const markerIndex = url.indexOf(marker);
            if (markerIndex !== -1) {
                const rel = url.slice(markerIndex + "/assets/".length); // node_modules/react-native/...
                const abs = path.join(modelerNodeRoot, rel.split("?")[0]); // absolute app-bundle path
                const secondaryQuery = rel.includes("?") ? "&" + rel.split("?")[1] : "";
                return (
                    url.slice(0, markerIndex) +
                    "/assets?unstable_path=" +
                    encodeURIComponent(abs) +
                    secondaryQuery
                );
            }
            return url;
        },
    },
    cacheVersion: "sha.e7e26587",
};

module.exports = configUtils.mergeConfig(configUtils.getDefaultConfig(__dirname), metroConfig);
