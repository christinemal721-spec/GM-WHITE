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

    # Ocean's message editor uses the shared bottom composer. Never patch the stable checkout.
    subprocess.run(["git", "apply", "--no-index", "--directory=" + stage.name,
                    "--ignore-space-change", "ocean/edit.patch"], cwd=root, check=True)
    shutil.copyfile(root / "ocean/useComposerEdit.ts", stage / "src/components/chatInput/useComposerEdit.ts")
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

    replace("src/index.html", 'name="apple-mobile-web-app-status-bar-style" content="default"',
            'name="apple-mobile-web-app-status-bar-style" content="black-translucent"')
    replace("src/index.html", '<meta charset="utf-8" />', '''<meta charset="utf-8" />
    <script>
      if (navigator.standalone === true) document.documentElement.setAttribute('data-ocean-standalone', '')
    </script>''')
    replace("src/app/App.tsx", "ref={frameRef}", 'ref={frameRef} data-ocean-frame=""')
    replace("src/app/App.tsx", "className={styles.loadingView}", 'data-ocean-loading="" className={styles.loadingView}')
    replace("src/components/sider/Sider.tsx", "ref={drawerRef}", 'ref={drawerRef} data-ocean-drawer=""')
    # Rotating with the drawer open can move the layout across the 768px breakpoint.
    replace("src/components/sider/drawerMotion.ts", "  dom = next", """  if (!next && dom) {
    clearTimeout(hideTimer)
    dragging = false
    progress = 0
    const main = dom.drawer.parentElement?.querySelector('main')
    for (const prop of ['transform', 'transition', 'border-radius', 'overflow']) {
      main?.style.removeProperty(prop)
    }
  }
  dom = next""")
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
            replace(target, f"icons/{old}.png", f"icons/ocean-{size}.png?v=ice")
    replace("src/index.html", "icons/icon-192.png", "icons/ocean-192.png?v=ice")
    replace("public/sw.js", "PREFIX + 'v1'", "PREFIX + 'v2'")
    replace("src/components/session/Welcome.tsx", "ref={ref} className={styles.container}", 'ref={ref} data-ocean-home="" className={styles.container}')
    replace("src/components/session/Welcome.tsx", '<div className={styles.greeting}>', '<div className="ocean-edition" aria-hidden="true">Ocean</div><div className={styles.greeting}>')
    welcome = "src/components/session/Welcome.tsx"
    replace(welcome, "import { useState }", "import { useEffect, useState }")
    replace(welcome, "import { useChatStore } from '../../services/chat/store.js'", "")
    replace(welcome, "/** 离开超过这么久才说「你回来了」 */\nconst RETURN_AFTER_MS = 30 * 60 * 1000", """const greetingKey = 'gmocean:last-greeting'
let lastWasTide = false""")
    def between(name, start, end, content):
        text = (stage / name).read_text(encoding="utf-8")
        left = text.index(start)
        right = text.index(end, left)
        replace(name, text[left:right], content)

    between(welcome, "  const sessions =", "  return (\n    <div ref={ref}", """  const [tide] = useState(() => {
    try { return localStorage.getItem(greetingKey) !== 'tide' }
    catch { return !lastWasTide }
  })
  useEffect(() => {
    lastWasTide = tide
    try { localStorage.setItem(greetingKey, tide ? 'tide' : 'back') } catch { /* memory only */ }
  }, [tide])
  const greeting = t(tide ? 'whiteFirstMeet' : 'whiteReturned')

""")
    replace(welcome, "          {since ? <div className={styles.since}>{since}</div> : null}\n", "")
    replace("src/i18n/zh.ts", "whiteFirstMeet: '我在等你。'", "whiteFirstMeet: '潮汐如约而至。'")
    replace("src/i18n/en.ts", "whiteFirstMeet: 'I was waiting for you.'", "whiteFirstMeet: 'The tide arrives as promised.'")
    replace("src/i18n/en.ts", "whiteReturned: 'You came back.'", "whiteReturned: 'Welcome back.'")
    replace("src/i18n/zh.ts", "siderSearch: '搜索'", "siderSearch: '搜索对话内容…'")
    replace("src/i18n/en.ts", "siderSearch: 'Search'", "siderSearch: 'Search conversations…'")

    sider = "src/components/sider/Sider.tsx"
    replace(sider, "  NewChatIcon,\n", "")
    replace(sider, "import { newChat, removeSession", "import { removeSession")
    between(sider, '      <button\n        type="button"\n        className={styles.newChat}', '      <div className={styles.listWrap}', """      <button
        type="button"
        className="ocean-search"
        aria-label={t('historySearchTitle')}
        onClick={(event) => openHistorySearch(event.currentTarget)}
      >
        <IconSearchOutline16 />
        <span>{t('siderSearch')}</span>
      </button>
""")
    between(sider, '        <button\n          type="button"\n          className={styles.settings}\n          aria-label={t(\'historySearchTitle\')}', '        <button type="button" className={styles.settings}', "")
    view = "src/components/session/SessionView.tsx"
    replace(view, "import { IconDataOutline16 }", "import { newChat } from '../../services/chat/store.js'\nimport { IconDataOutline16, IconNewChatOutline20 }")
    replace(view, "            {t('contextManagerButton')}\n          </button>", """            {t('contextManagerButton')}
          </button>
          {!siderCollapsed && (
            <button type="button" className="ocean-new" aria-label={t('newChat')} title={t('newChat')} onClick={newChat}>
              <IconNewChatOutline20 />
            </button>
          )}""")
    # Keep the modal stack, focus and Escape handling for settings and its nested dialogs.
    for page in ("historySearch/HistorySearchPage", "about/AboutPage"):
        replace(f"src/components/{page}.tsx", "ref={pageRef}", 'ref={pageRef} data-ocean-page=""')
    search_state = "src/components/historySearch/historySearchState.ts"
    replace(search_state, "    pageEl.style.transition = 'none'", """    const dock = pageEl.querySelector<HTMLElement>('.ocean-dock')
    if (dock) dock.style.transition = 'none'
    pageEl.style.transition = 'none'""")
    replace(search_state, "    pageEl.style.transition = ''", """    pageEl.style.transition = ''
    if (dock) dock.style.transition = ''""")
    bubble = "src/components/messages/UserMessage.module.css"
    between(bubble, "  border: 1px solid transparent;\n  background:\n    var(--white-bubble-fill)", "  white-space: pre-wrap;", """  border: 0;
  background: var(--white-bubble-fill);
  box-shadow: none;
""")
    replace(bubble, "  padding: 10px 16px;", "  padding: 11px 17px;")
    search = "src/components/historySearch/HistorySearchPage.tsx"
    replace(search, 'ref={pageRef} data-ocean-page=""', """ref={pageRef} data-ocean-search=""
      data-instant={!open && closing === 'instant' ? '' : undefined}""")
    replace(search, "  const headerRef = useRef<HTMLElement>(null)\n", "")
    between(search, "  // 空的时候搜索框", "  useEdgeSwipeBack(", "")
    replace(search, "<header ref={headerRef}", "<header")
    replace(search, "className={clsx(styles.dock, !q && styles.idle)}", 'className="ocean-dock"')
    replace(search, "placeholder={t('searchHistoryPlaceholder')}", "placeholder={t('siderSearch')}")
    between(search, "            <div className={styles.hint}", "          </div>\n        </header>", "")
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
    panel = "src/components/session/ContextPanel.tsx"
    panel_css = "src/components/session/ContextPanel.module.css"
    for lang, label, top in (("zh", "压缩已纳入轮次的前", "回到顶部"),
                             ("en", "Compress the first", "Back to top")):
        old = "压缩最早" if lang == "zh" else "Earliest"
        replace(f"src/i18n/{lang}.ts", f"contextCompressEarliest: '{old}',",
                f"contextCompressEarliest: '{label}',\n  contextBackTop: '{top}',")
    replace("src/i18n/en.ts", "contextCompressRounds: 'rounds'", "contextCompressRounds: 'included rounds'")
    replace(panel, "<div className={styles.headSpacer} />", """<div className={styles.headSpacer} />
          <button type="button" className="ocean-to-top" ref={topRef} hidden
            aria-label={t('contextBackTop')} title={t('contextBackTop')}
            onClick={() => {
              const box = scrollRef.current
              if (!box) return
              const jump = windowed || matchMedia('(prefers-reduced-motion: reduce)').matches
              box.scrollTo({ top: 0, behavior: jump ? 'instant' : 'smooth' })
            }}>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
              strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 3h12M10 17V7m-5 5 5-5 5 5" />
            </svg>
            <span>{t('contextBackTop')}</span>
          </button>""")
    replace(panel, "  const scrollRef =", "  const topRef = useRef<HTMLButtonElement>(null)\n  const scrollRef =")
    replace(panel, "<div ref={scrollRef} className={styles.scroll}>", """<div ref={scrollRef} className={styles.scroll}
          onScroll={(event) => {
            const button = topRef.current
            const hide = event.currentTarget.scrollTop < 100
            if (button && button.hidden !== hide) button.hidden = hide
          }}>""")
    replace(panel, "{t('contextRangeTitle')}</h3>", """{t('contextRangeTitle')}</h3>
                <span className={styles.cardSub}>{t('contextRangeSub')}</span>""")
    # Use the original WHITE gradients only for normal usage, keeping warn/danger untouched.
    replace(panel_css, "var(--white-mid, #8c9eff), var(--white-indigo, #5c6bfe)", "#8c9eff, #5c6bfe")
    replace(panel_css, "var(--white-ice, #bdd8fd), var(--white-mid, #8c9eff)", "#bdd8fd, #8c9eff")
    between(panel_css, ".panel .stepRow {", ".panel .stepper button:disabled", "")
    with (stage / panel_css).open("a", encoding="utf-8") as out:
        out.write("\n" + (root / "ocean/context.css").read_text(encoding="utf-8"))
    header = "src/components/session/MobileHeader.tsx"
    replace(header, "{onContext ? (", '<div className="ocean-tools">{onContext ? (')
    replace(header, "</>", "</div></>")
    replace("src/components/session/SessionView.tsx", "ref={inputRef}", 'data-ocean-footer="" ref={inputRef}')
    messages = "src/components/messages/MessageList.tsx"
    # Deleting rounds may shift the first rendered item. Restore its viewport
    # position within the real scroll range, never pad the column to its old height.
    between(messages, "  // 删除后撑住列表", "  const known =", "")
    between(messages, "    if (el && columnRef.current) {\n      // 删除前", "    if (el) {\n      // 基准选", "")
    between(messages, "      const columnTop = columnRef.current?", "    }\n  }\n\n  const getScrollEl", "")
    between(messages, "  // 列表不突然变短", "  // 删除后把记下", "")
    between(messages, "    // 上方可能补进了更早", "    const delta = node.", "")
    between(messages, "    // 底下撑着删除", "  })\n\n  useEffect(closeSearchPanel", """    followRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < STICKY_THRESHOLD
    setJumpVisible(cutRef.current > 0 || el.scrollHeight - el.scrollTop - el.clientHeight > JUMP_THRESHOLD)
""")
    shutil.copyfile(root / "ocean/sound.ts", stage / "src/utils/sound.ts")
    assistant = "src/components/messages/AssistantMessage.tsx"
    replace(assistant, "import { memo, useEffect }", "import { memo }")
    replace(assistant, "import { startThinkingSound } from '../../utils/sound.js'\n", "")
    between(assistant, "  // 深度思考中：开始时", "  return (", "")
    switch = "src/components/base/Switch.tsx"
    replace(switch, "import { haptic }", "import { playSwitchSound } from '../../utils/sound.js'\nimport { haptic }")
    replace(switch, "      onChange(next)", "      onChange(next)\n      playSwitchSound()")
    replace(settings, "import { playSendSound } from '../../utils/sound.js'\n", "")
    replace(settings, "            if (next) {\n              playSendSound()\n            }\n", "")
    for lang, label in (("zh", "发送消息和切换开关时播放短音"), ("en", "Soft sounds for sending messages and toggling switches")):
        between(f"src/i18n/{lang}.ts", "  settingsSoundEffectsDescription:", "\n",
                f"  settingsSoundEffectsDescription: '{label}',")
    for part in ("container", "scroll", "column"):
        hook = "list" if part == "container" else part
        attr = "className={styles." + part + "}"
        replace(messages, attr, f'data-ocean-{hook}="" ' + attr)
    replace(messages, "offset - el.clientHeight * 0.18", "offset - Math.max((el.closest('[data-conversation]')?.querySelector('[data-chat-header]')?.clientHeight ?? 64) + 16, el.clientHeight * 0.18)")
    with (stage / "src/app/white.css").open("a", encoding="utf-8") as out:
        out.write("\n" + (root / "ocean/theme.css").read_text(encoding="utf-8"))
        out.write("\n" + (root / "ocean/chrome.css").read_text(encoding="utf-8"))
        out.write("\n" + (root / "ocean/composer.css").read_text(encoding="utf-8"))
        out.write("\n" + (root / "ocean/standalone.css").read_text(encoding="utf-8"))
    subprocess.run(["node", root / "node_modules/@rspack/cli/bin/rspack.js", "build", "-c", "rspack.config.ts"],
                   env={**os.environ, "NODE_ENV": "production"}, cwd=stage, check=True)
    shutil.copytree(stage / "dist", root / "dist/ocean", dirs_exist_ok=True)
