module.exports = {
  testEnvironment: "node",
  coverageDirectory: "coverage",
  collectCoverageFrom: [
    "app/**/*.js",
    "!app/**/*.test.js",
    "!**/node_modules/**",
  ],
  testMatch: ["**/__tests__/**/*.js", "**/?(*.)+(spec|test).js"],
  // Integration tests require a live PostgreSQL database. Exclude them from the
  // default `npm test` run; execute via `npm run test:session-integration`.
  testPathIgnorePatterns: ["/node_modules/", "\\.integration\\.test\\.js$"],
  verbose: true,
};
