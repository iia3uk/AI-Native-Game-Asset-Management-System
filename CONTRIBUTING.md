# Contribute to Asset Viewer

1. Install Node.js 22.16 or later and run `npm ci`. Run `npm run desktop` for the Electron app or `npm start` for the local browser app.
2. Review the relevant module and its existing tests. Use `node scripts/generate-fixtures.mjs <scratch-directory>` for sample assets you can share. [Architecture](docs/ARCHITECTURE.md) · [Development status](docs/STATUS.md)
3. Run `npm run check` and `npm test`. For changes to the desktop workflow, verify the affected screen or packaged build. For Defold changes, test the generated resources with Bob. [Build and verification](docs/BUILD.md) · [Defold demo](docs/DEFOLD.md#reproduce-the-windows-demo)
4. Open a focused pull request using the template. Include the scenario you verified, the results and any optional checks that were skipped.

Use the [issue templates](https://github.com/iia3uk/AI-Native-Game-Asset-Management-System/issues/new/choose) for bugs and feature requests. Include the app version, operating system, steps and expected result. Share synthetic files and redact local paths and credentials. Send vulnerabilities through the private reporting workflow. [Security policy](SECURITY.md)

MIT is a proposed project license. The repository owner must approve licensing before a license is added or third-party contributions are distributed under it.
