"""Build Ocean separately, leaving the normal bundle and source tree intact."""
from pathlib import Path
from tempfile import TemporaryDirectory
import shutil
import subprocess
import os

root = Path(__file__).resolve().parents[1]
with TemporaryDirectory(dir=root, prefix="ocean-build-") as work:
    stage = Path(work)
    for name in ("src", "public"):
        shutil.copytree(root / name, stage / name)
    for name in ("package.json", "rspack.config.ts", "tsconfig.json", "LICENSE"):
        shutil.copy2(root / name, stage / name)

    # Keep browser preferences, API keys, chat database and offline caches separate.
    for path in [*stage.glob("src/**/*.ts"), *stage.glob("src/**/*.tsx"),
                 stage / "src/index.html", stage / "public/sw.js"]:
        text = path.read_text(encoding="utf-8")
        if "gmwhite" in text:
            path.write_text(text.replace("gmwhite", "gmocean"), encoding="utf-8")

    def replace(name, old, new):
        path = stage / name
        text = path.read_text(encoding="utf-8")
        if old not in text:
            raise ValueError(f"Missing Ocean hook in {name}: {old}")
        path.write_text(text.replace(old, new), encoding="utf-8")

    replace("src/index.html", "<title>WHITE</title>", "<title>GM WHITE · Ocean</title>")
    replace("src/index.html", "</head>", "<style>" + (root / "ocean/splash.css").read_text(encoding="utf-8") + "</style></head>")
    replace("public/manifest.webmanifest", '"WHITE"', '"WHITE Ocean"')
    replace("public/manifest.webmanifest", "#ffffff", "#eaf3f5")
    replace("src/components/session/Welcome.tsx", "ref={ref} className={styles.container}", 'ref={ref} data-ocean-home="" className={styles.container}')
    replace("src/components/session/Welcome.tsx", '<div className={styles.greeting}>', '<div className="ocean-edition" aria-hidden="true">Ocean</div><div className={styles.greeting}>')
    with (stage / "src/app/white.css").open("a", encoding="utf-8") as out:
        out.write("\n" + (root / "ocean/theme.css").read_text(encoding="utf-8"))
    subprocess.run(["node", root / "node_modules/@rspack/cli/bin/rspack.js", "build", "-c", "rspack.config.ts"],
                   env={**os.environ, "NODE_ENV": "production"}, cwd=stage, check=True)
    shutil.copytree(stage / "dist", root / "dist/ocean", dirs_exist_ok=True)
