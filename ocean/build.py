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
    replace("public/manifest.webmanifest", "#ffffff", "#edf3fc")
    replace("src/i18n/zh.ts", "每次对话，从一句话开始。", "愿你的长夏永不凋零")
    replace("src/i18n/en.ts", "Every conversation starts with a word.", "But thy eternal summer shall not fade.")
    replace("src/index.html", 'content="WHITE"', 'content="WHITE Ocean"')
    shutil.copytree(root / "ocean/icons", stage / "public/icons", dirs_exist_ok=True)
    for size, old in [(180, "apple-touch-icon"), (192, "icon-192"), (512, "icon-512")]:
        for target in ("public/sw.js", "src/index.html" if size == 180 else "public/manifest.webmanifest"):
            replace(target, f"icons/{old}.png", f"icons/ocean-{size}.png")
    replace("src/index.html", "icons/icon-192.png", "icons/ocean-192.png")
    replace("public/sw.js", "PREFIX + 'v1'", "PREFIX + 'v2'")
    replace("src/components/session/Welcome.tsx", "ref={ref} className={styles.container}", 'ref={ref} data-ocean-home="" className={styles.container}')
    replace("src/components/session/Welcome.tsx", '<div className={styles.greeting}>', '<div className="ocean-edition" aria-hidden="true">Ocean</div><div className={styles.greeting}>')
    # Keep the modal stack, focus and Escape handling for settings and its nested dialogs.
    for page in ("historySearch/HistorySearchPage", "about/AboutPage"):
        replace(f"src/components/{page}.tsx", "ref={pageRef}", 'ref={pageRef} data-ocean-page=""')
    modal = "src/components/base/Modal.tsx"
    replace(modal, "import clsx", "import { useEdgeSwipeBack } from '../historySearch/useEdgeSwipeBack.js'\nimport clsx")
    replace(modal, "  motion = 'pop',", "  motion = 'pop',\n  edgeDisabled = false,")
    replace(modal, "motion?: 'pop' | 'sheet'", "motion?: 'pop' | 'sheet' | 'ocean'\n  edgeDisabled?: boolean")
    replace(modal, "  useExitGhost(overlayRef)", """  const ocean = motion === 'ocean'
  useExitGhost(overlayRef)
  useEdgeSwipeBack(overlayRef, ocean && !edgeDisabled, () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }, () => {
    overlayRef.current?.setAttribute('data-no-exit', '')
    onCloseRef.current()
  })""")
    replace(modal, 'data-motion="fade"', """data-motion={ocean ? undefined : 'fade'}
      data-ocean-settings={ocean ? '' : undefined}""")
    replace(modal, "icon={<IconCloseOutline16 />}", """icon={ocean ? (
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <path d="M11 3.5 5.5 9l5.5 5.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : <IconCloseOutline16 />}""")
    replace(modal, "aria-label={t('close')}", "aria-label={t(ocean ? 'historySearchBack' : 'close')}")
    settings = "src/components/settings/SettingsDialog.tsx"
    replace(settings, 'motion="sheet"', 'motion="ocean" edgeDisabled={historyDelete.busy}')
    replace(settings, "event.touches.length !== 1 ||", "event.touches.length !== 1 || event.touches[0].clientX <= 28 ||")
    replace("src/components/sider/Sider.tsx", "closeMobileSider()\n            openSettings('general')", "openSettings('general')")
    header = "src/components/session/MobileHeader.tsx"
    replace(header, "{onContext ? (", '<div className="ocean-tools">{onContext ? (')
    replace(header, "</>", "</div></>")
    replace("src/components/session/SessionView.tsx", "ref={inputRef}", 'data-ocean-footer="" ref={inputRef}')
    messages = "src/components/messages/MessageList.tsx"
    for part in ("container", "scroll", "column"):
        hook = "list" if part == "container" else part
        attr = "className={styles." + part + "}"
        replace(messages, attr, f'data-ocean-{hook}="" ' + attr)
    replace(messages, "offset - el.clientHeight * 0.18", "offset - Math.max(80, el.clientHeight * 0.18)")
    with (stage / "src/app/white.css").open("a", encoding="utf-8") as out:
        out.write("\n" + (root / "ocean/theme.css").read_text(encoding="utf-8"))
        out.write("\n" + (root / "ocean/chrome.css").read_text(encoding="utf-8"))
    subprocess.run(["node", root / "node_modules/@rspack/cli/bin/rspack.js", "build", "-c", "rspack.config.ts"],
                   env={**os.environ, "NODE_ENV": "production"}, cwd=stage, check=True)
    shutil.copytree(stage / "dist", root / "dist/ocean", dirs_exist_ok=True)
