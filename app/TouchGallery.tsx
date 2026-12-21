import {
  useCallback,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type TouchEvent,
} from "react";

type Point = { x: number; y: number };
type Start = Point & { time: number };
const point = (touch: React.Touch) => ({ x: touch.clientX, y: touch.clientY });
const begin = (touch: React.Touch, time: number) => ({
  ...point(touch),
  time,
});
function gestureAxis(dx: number, dy: number) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return null;
  return Math.abs(dx) * 1.15 >= Math.abs(dy) ? "x" : "y";
}

// Native panel listeners run before React's delegated gallery handlers.
const backEvents = new WeakSet<Event>();
const edgeWidth = 32;

export function usePullDismiss(close: () => void) {
  const finish = useRef(close);
  useLayoutEffect(() => {
    finish.current = close;
  });
  return useCallback((panel: HTMLElement | null) => {
    if (!panel) return;
    const photo = panel instanceof HTMLDialogElement;
    const admin = panel.hasAttribute("data-admin-scroll");
    const shade = photo ? panel : panel.parentElement!;
    let start: Start | null = null;
    let pulling = false;
    let back = false;
    let edge = false;
    let onPhoto = false;
    let atTop = false;
    let direction: "x" | "y" | null = null;
    let closing = false;
    let timer: number | undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    function paint(
      y: number,
      scale: number,
      opacity: number,
      radius: number,
      dim: number,
      duration: number,
      easing = "cubic-bezier(.32,.08,.24,1)",
    ) {
      const timing =
        duration && !reduced.matches ? duration + "ms " + easing : "0ms";
      panel!.style.transition = ["transform", "opacity", "border-radius"]
        .map((k) => k + " " + timing)
        .join(",");
      panel!.style.transform = y
        ? `translate3d(0,${y}px,0) scale(${scale})`
        : "";
      panel!.style.opacity = String(opacity);
      panel!.style.borderRadius = radius ? radius + "px" : "";
      if (!photo && !admin) {
        shade.style.transition = "background-color " + timing;
        shade.style.backgroundColor = "rgba(0,0,0," + dim + ")";
      }
    }
    function cancel() {
      start = null;
      if ((pulling || back) && !closing) paint(0, 1, 1, 0, 0.9, 340);
      pulling = false;
      back = false;
    }
    function down(e: globalThis.TouchEvent) {
      cancel();
      const target = e.target as Element;
      if (
        closing ||
        e.touches.length !== 1 ||
        target.closest("video") ||
        (admin && target.closest("[draggable=true],.photos,[data-no-swipe]")) ||
        target.closest("dialog") !== (photo ? panel : null)
      )
        return;
      const scroller = admin ? panel : target.closest("[data-product-scroll]");
      direction = null;
      onPhoto = !!target.closest("[data-swipe-photo]");
      atTop = photo || !scroller || scroller.scrollTop <= 1;
      const t = e.touches[0];
      edge = t.clientX <= edgeWidth;
      if (admin && target.closest("input,select,textarea")) {
        if (t.clientX > 20) return;
        atTop = false;
      }
      if (!atTop && !onPhoto && !edge) return;
      start = { x: t.clientX, y: t.clientY, time: e.timeStamp };
    }
    function move(e: globalThis.TouchEvent) {
      if (!start || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!direction) {
        direction = gestureAxis(dx, dy);
        back = edge && direction === "x" && dx > 0;
      }
      if (back) {
        if (e.cancelable) e.preventDefault();
        backEvents.add(e);
        const x = Math.max(0, dx);
        paint(
          0,
          1,
          1,
          Math.min(22, x / 4),
          0.9 * Math.max(0, 1 - x / panel!.clientWidth),
          0,
        );
        panel!.style.transform = `translate3d(${x}px,0,0)`;
        return;
      }
      if (!direction) return;
      // The non-passive listener owns scrolling for the entire horizontal gesture.
      if (direction === "x") {
        if (onPhoto && e.cancelable) e.preventDefault();
        return;
      }
      if (!pulling) {
        if (!atTop || dy <= 0) {
          start = null;
          return;
        }
        pulling = true;
      }
      if (e.cancelable) e.preventDefault();
      const distance = Math.max(0, dy);
      const progress = Math.min(1, distance / (panel!.clientHeight * 0.55));
      paint(
        distance * 0.69,
        1 - progress * 0.36,
        1 - progress * 0.15,
        progress * 42,
        0.9 - progress * 0.78,
        0,
      );
      if (
        distance * 0.69 >=
        (window.visualViewport?.height ?? window.innerHeight) * 0.25
      ) {
        dismiss(
          distance * 0.69,
          distance / Math.max(1, e.timeStamp - start.time),
        );
      }
    }
    function dismiss(distance: number, speed: number) {
      closing = true;
      start = null;
      pulling = false;
      const height = window.visualViewport?.height ?? window.innerHeight;
      const remaining = Math.max(0, 1 - distance / (height * 0.25));
      const duration = reduced.matches ? 0 : Math.round(155 + 115 * remaining);
      const end = Math.max(height * 0.65, distance + height * 0.22);
      // One continuous curve. Match the drag velocity at release and accelerate to the exit.
      const slope = Math.min(
        1,
        Math.max(0.35, (speed * 0.69 * duration) / (end - distance)),
      );
      const easing = `cubic-bezier(.333,${slope / 3},.667,${(1 + slope) / 3})`;
      paint(end, 0.14, 0, 56, 0, duration, easing);
      complete(duration);
    }
    function complete(duration: number) {
      timer = window.setTimeout(
        () => {
          closing = false;
          finish.current();
          if (photo || admin) paint(0, 1, 1, 0, 0.9, 0);
        },
        duration ? duration + 16 : 0,
      );
    }
    function up(e: globalThis.TouchEvent) {
      if (start && back && !e.touches.length) {
        backEvents.add(e);
        const dx = e.changedTouches[0].clientX - start.x;
        const velocity = dx / Math.max(1, e.timeStamp - start.time);
        const width = panel!.clientWidth;
        if (dx < width * 0.3 && (dx < 48 || velocity < 0.48)) {
          cancel();
          return;
        }
        closing = true;
        start = null;
        back = false;
        const duration = reduced.matches
          ? 0
          : Math.max(120, Math.round(300 * (1 - dx / width)));
        paint(0, 1, 1, 22, 0, duration, "cubic-bezier(.25,.55,.4,1)");
        panel!.style.transform = "translate3d(105vw,0,0)";
        complete(duration);
        return;
      }
      if (!start || e.touches.length || !pulling) {
        cancel();
        return;
      }
      const dy = e.changedTouches[0].clientY - start.y;
      const speed = dy / Math.max(1, e.timeStamp - start.time);
      if (
        dy < Math.min(165, panel!.clientHeight * 0.22) &&
        (dy < 88 || speed < 0.5)
      ) {
        cancel();
        return;
      }
      dismiss(dy * 0.69, speed);
    }
    panel.addEventListener("touchstart", down, { passive: true });
    panel.addEventListener("touchmove", move, { passive: false });
    panel.addEventListener("touchend", up);
    panel.addEventListener("touchcancel", cancel);
    return () => {
      clearTimeout(timer);
      if (admin) paint(0, 1, 1, 0, 0.9, 0);
      panel.removeEventListener("touchstart", down);
      panel.removeEventListener("touchmove", move);
      panel.removeEventListener("touchend", up);
      panel.removeEventListener("touchcancel", cancel);
    };
  }, []);
}
const normal = { x: 0, y: 0, scale: 1 };
function clamp(n: number, max: number) {
  return Math.max(-max, Math.min(max, n));
}
function constrain(view: typeof normal, box: HTMLElement) {
  const scale = Math.max(1, Math.min(5, view.scale));
  const img = box.querySelector<HTMLImageElement>("[data-current]");
  const ratio =
    img?.naturalWidth && img.naturalHeight
      ? img.naturalWidth / img.naturalHeight
      : box.clientWidth / box.clientHeight;
  const w = Math.min(box.clientWidth, box.clientHeight * ratio);
  const h = w / ratio;
  return {
    scale,
    x: clamp(view.x, Math.max(0, (w * scale - box.clientWidth) / 2)),
    y: clamp(view.y, Math.max(0, (h * scale - box.clientHeight) / 2)),
  };
}

function FullIcon({ exit = false }: { exit?: boolean }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
    >
      <path
        d={
          exit
            ? "M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6"
            : "M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6"
        }
      />
    </svg>
  );
}

export function Gallery({
  images,
  active,
  choose,
  name,
}: {
  images: string[];
  active: string;
  choose: (url: string) => void;
  name: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const index = Math.max(0, images.indexOf(active));
  const [view, setView] = useState(normal);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const lastTouch = useRef(-1000);
  const start = useRef<Start | null>(null);
  const lastTap = useRef<Start | null>(null);
  const pinch = useRef<{
    distance: number;
    origin: Point;
    view: typeof normal;
  } | null>(null);
  const initial = useRef(normal);
  const axis = useRef<"x" | "y" | null>(null);
  const [full, setFull] = useState(false);

  useEffect(() => {
    const box = strip.current;
    const thumb = box?.children[index] as HTMLElement | undefined;
    if (box && thumb)
      box.scrollLeft =
        thumb.offsetLeft - (box.clientWidth - thumb.clientWidth) / 2;
  }, [index]);
  function open() {
    if (!dialog.current?.open) dialog.current?.showModal();
    setFull(true);
  }
  function reset() {
    setView(normal);
    setOffset(0);
    setDragging(false);
    lastTap.current = null;
    start.current = null;
    pinch.current = null;
  }
  function close() {
    dialog.current?.close();
    setFull(false);
    reset();
  }
  const attachDismiss = usePullDismiss(close);
  const attachDialog = useCallback(
    (node: HTMLDialogElement | null) => {
      dialog.current = node;
      return attachDismiss(node);
    },
    [attachDismiss],
  );
  function zoom(at: Point, box: HTMLElement) {
    if (view.scale > 1) {
      setView(normal);
      return;
    }
    const rect = box.getBoundingClientRect();
    const x = (at.x - rect.left) / rect.width - 0.5,
      y = (at.y - rect.top) / rect.height - 0.5;
    open();
    const screen = dialog.current!;
    setView(
      constrain(
        {
          scale: 2.5,
          x: -1.5 * x * screen.clientWidth,
          y: -1.5 * y * screen.clientHeight,
        },
        screen,
      ),
    );
  }
  function pair(e: TouchEvent) {
    const a = point(e.touches[0]),
      b = point(e.touches[1]);
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      origin: {
        x: (a.x + b.x) / 2 - rect.left - rect.width / 2,
        y: (a.y + b.y) / 2 - rect.top - rect.height / 2,
      },
    };
  }
  function down(e: TouchEvent<HTMLDivElement>) {
    axis.current = null;
    if (e.touches.length >= 2) {
      lastTap.current = null;
      start.current = null;
      setOffset(0);
      pinch.current = { ...pair(e), view };
      open();
      setDragging(true);
      return;
    }
    initial.current = view;
    start.current = begin(e.touches[0], e.timeStamp);
  }
  function move(e: TouchEvent<HTMLDivElement>) {
    if (backEvents.has(e.nativeEvent)) return;
    const base = pinch.current;
    if (base && e.touches.length >= 2) {
      const now = pair(e);
      const scale = Math.max(
        1,
        Math.min(5, (base.view.scale * now.distance) / base.distance),
      );
      const k = scale / base.view.scale;
      setView(
        constrain(
          {
            scale,
            x: now.origin.x - (base.origin.x - base.view.x) * k,
            y: now.origin.y - (base.origin.y - base.view.y) * k,
          },
          dialog.current!,
        ),
      );
      return;
    }
    if (!start.current || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.current.x,
      dy = e.touches[0].clientY - start.current.y;
    axis.current ??= gestureAxis(dx, dy);
    if (!axis.current) return;
    setDragging(true);
    if (initial.current.scale > 1) {
      setView(
        constrain(
          {
            ...initial.current,
            x: initial.current.x + dx,
            y: initial.current.y + dy,
          },
          dialog.current!,
        ),
      );
    } else if (axis.current === "x") {
      const edge =
        (index === 0 && dx > 0) || (index === images.length - 1 && dx < 0);
      setOffset(clamp(dx * (edge ? 0.18 : 1), e.currentTarget.clientWidth));
    }
  }
  function cancel() {
    start.current = null;
    pinch.current = null;
    setDragging(false);
    setOffset(0);
  }
  function up(e: TouchEvent<HTMLDivElement>) {
    lastTouch.current = e.timeStamp;
    const first = start.current;
    cancel();
    if (backEvents.has(e.nativeEvent) || !first || e.touches.length) return;
    const end = point(e.changedTouches[0]);
    const dx = end.x - first.x,
      dt = e.timeStamp - first.time;

    if (Math.hypot(dx, end.y - first.y) < 10 && dt < 260 && !axis.current) {
      const tap = lastTap.current;
      if (
        tap &&
        first.time - tap.time < 330 &&
        Math.hypot(first.x - tap.x, first.y - tap.y) < 38
      ) {
        lastTap.current = null;
        zoom(end, e.currentTarget);
      } else lastTap.current = first;
      return;
    }
    lastTap.current = null;
    if (initial.current.scale > 1 || axis.current !== "x") return;
    const next = index + (dx < 0 ? 1 : -1);
    if (
      images[next] &&
      Math.abs(dx) >
        Math.min(e.currentTarget.clientWidth * 0.14, 15 + dt * 0.15)
    )
      choose(images[next]);
  }
  function surface(screen: boolean) {
    const current = screen ? view : normal;
    const slide = screen === full ? offset : 0;
    return (
      <div
        className="relative h-full w-full select-none overflow-hidden"
        data-swipe-photo
        style={{ touchAction: screen ? "none" : "pan-y" }}
        onTouchStart={down}
        onTouchMove={move}
        onTouchEnd={up}
        onTouchCancel={cancel}
        onDoubleClick={(e) => {
          if (e.timeStamp - lastTouch.current > 500)
            zoom({ x: e.clientX, y: e.clientY }, e.currentTarget);
        }}
      >
        <div
          className="flex h-full w-full motion-reduce:!transition-none"
          style={{
            transform: `translate3d(calc(${-100 * index}% + ${slide}px),0,0)`,
            transition: dragging
              ? "none"
              : "transform 385ms cubic-bezier(.28,.1,.25,1)",
          }}
        >
          {images.map((url, i) => (
            <div className="h-full w-full shrink-0 overflow-hidden" key={url}>
              <img
                draggable={false}
                src={url}
                alt={name}
                aria-hidden={i !== index}
                data-current={i === index ? "true" : undefined}
                className="pointer-events-none h-full w-full object-contain motion-reduce:!transition-none"
                style={
                  i === index
                    ? {
                        transform: `translate3d(${current.x}px,${current.y}px,0) scale(${current.scale})`,
                        transition: dragging
                          ? "none"
                          : "transform 180ms ease-out",
                      }
                    : undefined
                }
              />
            </div>
          ))}
        </div>
      </div>
    );
  }
  function controls(screen: boolean) {
    return (
      <>
        {images.length > 1 && (
          <div className="absolute bottom-1.5 left-1/2 flex h-6 -translate-x-1/2 items-center rounded-full bg-black/50 text-[10px] leading-none whitespace-nowrap text-white tabular-nums">
            <button
              disabled={!index}
              className="relative grid size-6 place-items-center after:absolute after:bottom-[-6px] after:h-11 after:w-11 disabled:opacity-30"
              aria-label="Өмнөх зураг"
              onClick={() => {
                reset();
                choose(images[index - 1]);
              }}
            >
              ←
            </button>
            <span aria-live="polite">
              {index + 1} / {images.length}
            </span>
            <button
              disabled={index === images.length - 1}
              className="relative grid size-6 place-items-center after:absolute after:bottom-[-6px] after:h-11 after:w-11 disabled:opacity-30"
              aria-label="Дараах зураг"
              onClick={() => {
                reset();
                choose(images[index + 1]);
              }}
            >
              →
            </button>
          </div>
        )}
        <button
          aria-label={
            screen ? "Бүтэн дэлгэцээс гарах" : "Бүтэн дэлгэцээр харах"
          }
          className="absolute bottom-2 right-3 grid size-11 place-items-center rounded-full bg-black/45 text-white"
          onClick={screen ? close : open}
        >
          <FullIcon exit={screen} />
        </button>
      </>
    );
  }
  return (
    <>
      <div className="relative m-3 h-[42dvh] min-h-[270px] max-h-[430px] overflow-hidden rounded-[2rem_3rem_2rem_2.5rem] bg-white sm:h-[48dvh] sm:max-h-[520px] md:h-[min(65vh,660px)] md:max-h-none">
        {surface(false)}
        {controls(false)}
      </div>
      {images.length > 1 && (
        <div
          ref={strip}
          className="relative flex gap-2 overflow-x-auto overscroll-x-contain p-3"
        >
          {images.map((url, i) => (
            <button
              key={url}
              onClick={() => choose(url)}
              aria-label={"Зураг " + (i + 1)}
              aria-pressed={active === url}
              className={
                "h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-white " +
                (active === url
                  ? "border-[#d7bd8d]"
                  : "border-transparent opacity-65")
              }
            >
              <img src={url} alt="" className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
      )}
      <dialog
        ref={attachDialog}
        onCancel={close}
        aria-label="Томруулсан зураг"
        className="m-auto h-dvh max-h-dvh w-screen max-w-full overflow-hidden bg-black text-white backdrop:bg-transparent"
      >
        {surface(true)}
        <div className="absolute inset-x-0 bottom-[env(safe-area-inset-bottom)]">
          {controls(true)}
        </div>
        <button
          className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] size-11 rounded-full bg-black/50 text-2xl"
          aria-label="Зургийг хаах"
          onClick={close}
        >
          ×
        </button>
      </dialog>
    </>
  );
}
