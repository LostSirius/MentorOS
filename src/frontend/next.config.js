const path = require("node:path")
const withBundleAnalyzer = require("@next/bundle-analyzer")({
  enabled: process.env.ANALYZE === "true"
})

const withPWA = require("next-pwa")({
  dest: "public",
  disable: process.env.NODE_ENV !== "production",
  // The app router does not load next-pwa's pages-router main.js entry.
  register: false,
  cacheStartUrl: false,
  dynamicStartUrl: false,
  // Precache only app assets. Model lists, private uploads, API results,
  // workspace pages and external requests must never use a stale response.
  runtimeCaching: [],
  buildExcludes: [/app-build-manifest\.json$/],
  publicExcludes: ["!noprecache/**/*", "!readme/**/*", "!supervisor-skills-demo.html"]
})

module.exports = withBundleAnalyzer(
  withPWA({
    reactStrictMode: true,
    // Ship only explicitly imported procedures with server routes. A production
    // server can run outside the source tree. No files are exposed under public/.
    webpack(config, { isServer }) {
      if (isServer) {
        config.module.rules.push({
          test: /\.md$/,
          include: [
            path.resolve(__dirname, "../../docs/distill"),
            path.resolve(__dirname, "../backend/plugins/phd-research/skills")
          ],
          type: "asset/source"
        })
      }
      return config
    },
    images: {
      remotePatterns: [
        {
          protocol: "http",
          hostname: "localhost"
        },
        {
          protocol: "http",
          hostname: "127.0.0.1"
        },
        {
          protocol: "https",
          hostname: "**"
        }
      ]
    },
    experimental: {
      serverComponentsExternalPackages: [
        "sharp",
        "onnxruntime-node",
        "pdf-parse",
        "mammoth"
      ]
    }
  })
)
