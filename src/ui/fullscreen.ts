// Installed iPhone app: always use the whole screen.
//
// iOS can open a home screen app one status bar too short, leaving a bar at the
// bottom, until the page is as tall as the screen (WebKit bug 301108). The
// stylesheet's --app-h makes the page that tall from the start. This handles the
// other case: coming back to the app, iOS sometimes hands the page a shorter
// screen again. Hiding and showing the page once makes it measure again.
// (Worked out in another project of mine, Sunday Line.)

const SETTLE_MS = 150;
const SLACK_PX = 4;

/** The screen's full height, from the stylesheet. */
function fullHeight(): number {
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;width:0;height:var(--app-h)";
  document.body.append(probe);
  const h = probe.offsetHeight;
  probe.remove();
  return h;
}

function remeasure(): void {
  const body = document.body;
  const before = body.style.display;
  body.style.display = "none";
  void body.offsetHeight;
  body.style.display = before;
  void body.offsetHeight;
  window.scrollTo(0, 0);
}

const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");

export function keepFullScreen(): void {
  if ((navigator as Navigator & { standalone?: boolean }).standalone !== true) return;

  // Tallest height seen at each width, so turning the phone never counts as too short.
  const tallest = new Map<number, number>();
  const note = () => {
    const w = window.innerWidth;
    tallest.set(w, Math.max(tallest.get(w) ?? fullHeight(), window.innerHeight));
  };
  note();

  let timer = 0;
  const check = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (document.visibilityState !== "visible" || typing()) return;
      if (window.innerHeight < (tallest.get(window.innerWidth) ?? 0) - SLACK_PX) remeasure();
      note();
    }, SETTLE_MS);
  };
  window.addEventListener("resize", note);
  window.addEventListener("pageshow", check);
  document.addEventListener("visibilitychange", check);
  document.addEventListener("focusout", check);
  check();
}
