import fs from "node:fs/promises";
import path from "node:path";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

/**
 * Start Build Process
 */
(async () => {
  try {
    const rootDir = path.resolve(__dirname, "..");
    const distDir = path.join(rootDir, "dist");

    console.log("🧹 Cleaning dist directory...");
    await fs.rm(distDir, { recursive: true, force: true });

    console.log("⚙️  Compiling TypeScript (tsc)...");
    const { stdout, stderr } = await execAsync("npx tsc", { cwd: rootDir });
    if (stdout) console.log(stdout);
    if (stderr) console.warn(stderr);

    // Copy static assets if they exist
    const publicDir = path.join(rootDir, "src", "public");
    if (await exists(publicDir)) {
      console.log("📁 Copying static public assets...");
      await fs.cp(publicDir, path.join(distDir, "public"), { recursive: true });
    }

    console.log("---------------------------------------------");
    console.log(" Build completed successfully! Built files list:");
    await printBuildFiles(distDir, distDir);
    console.log("---------------------------------------------");
  } catch (err) {
    console.error("❌ Build failed:", err);
    process.exit(1);
  }
})();

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function printBuildFiles(dir: string, baseDir: string): Promise<void> {
  if (!(await exists(dir))) return;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await printBuildFiles(fullPath, baseDir);
    } else {
      const relPath = path.relative(baseDir, fullPath).replace(/\\/g, "/");
      console.log(`  Built: dist/${relPath}`);
    }
  }
}
