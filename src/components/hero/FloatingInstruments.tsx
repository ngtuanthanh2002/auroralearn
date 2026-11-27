"use client";

import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { useEffect, type ComponentType, type CSSProperties, type RefObject } from "react";
import { cn } from "@/lib/cn";
import {
  BeamedNotes,
  Cassette,
  Drum,
  Guitar,
  Headphones,
  Maracas,
  Metronome,
  Microphone,
  Synth,
  Vinyl,
} from "@/components/instruments/Instruments";

interface Item {
  id: string;
  label: string;
  Comp: ComponentType<{ className?: string }>;
  /** vị trí + kích thước (class tĩnh để Tailwind quét được) */
  className: string;
  rotate: number;
  depth: number;
  float: number;
  duration: number;
  delay: number;
}

const ITEMS: Item[] = [
  { id: "headphones", label: "Tai nghe", Comp: Headphones, className: "-left-6 top-[12%] w-24 sm:left-[4%] sm:top-[17%] md:w-36 xl:w-40", rotate: -14, depth: 0.8, float: 14, duration: 6, delay: 0.3 },
  { id: "guitar", label: "Guitar điện", Comp: Guitar, className: "hidden md:block left-[9%] top-[31%] w-20 xl:w-[5.5rem]", rotate: -26, depth: 1.1, float: 18, duration: 7.5, delay: 0.45 },
  { id: "drum", label: "Trống snare", Comp: Drum, className: "-left-6 bottom-30 w-24 sm:left-[3%] sm:bottom-[19%] sm:w-28 md:w-40 xl:w-44", rotate: 8, depth: 0.6, float: 10, duration: 6.5, delay: 0.6 },
  { id: "notes", label: "Nốt nhạc", Comp: BeamedNotes, className: "hidden sm:block left-[24%] top-[16%] w-12 md:w-16", rotate: -10, depth: 1.4, float: 20, duration: 5, delay: 0.5 },
  { id: "maracas", label: "Maracas", Comp: Maracas, className: "hidden lg:block left-[19%] bottom-[22%] w-24", rotate: 12, depth: 0.9, float: 16, duration: 5.6, delay: 0.75 },
  { id: "cassette", label: "Băng cassette", Comp: Cassette, className: "hidden md:block right-[20%] top-[13%] w-32 xl:w-36", rotate: 12, depth: 0.7, float: 12, duration: 6.8, delay: 0.4 },
  { id: "vinyl", label: "Đĩa than", Comp: Vinyl, className: "-right-8 top-[10%] w-28 sm:right-[3%] sm:top-[19%] md:w-40 xl:w-44", rotate: 0, depth: 0.5, float: 12, duration: 7, delay: 0.35 },
  { id: "metronome", label: "Máy gõ nhịp", Comp: Metronome, className: "hidden md:block right-[10%] top-[44%] w-20 xl:w-24", rotate: 6, depth: 1, float: 14, duration: 6.2, delay: 0.55 },
  { id: "synth", label: "Đàn synth", Comp: Synth, className: "-right-8 bottom-31 w-36 sm:right-[3%] sm:bottom-[22%] sm:w-40 md:w-52 xl:w-60", rotate: -8, depth: 0.7, float: 10, duration: 7.2, delay: 0.7 },
  { id: "mic", label: "Micro", Comp: Microphone, className: "hidden lg:block right-[24%] bottom-[23%] w-14", rotate: 20, depth: 1.3, float: 18, duration: 5.4, delay: 0.85 },
];

function FloatingItem({
  item,
  mx,
  my,
  scrollProgress,
  constraints,
  reduce,
}: {
  item: Item;
  mx: MotionValue<number>;
  my: MotionValue<number>;
  scrollProgress: MotionValue<number>;
  constraints: RefObject<HTMLElement | null>;
  reduce: boolean;
}) {
  const px = useTransform(mx, (v) => (reduce ? 0 : v * item.depth * 36));
  const pyMouse = useTransform(my, (v) => (reduce ? 0 : v * item.depth * 26));
  const pyScroll = useTransform(scrollProgress, [0, 1], [0, reduce ? 0 : -item.depth * 260]);
  const py = useTransform(() => pyMouse.get() + pyScroll.get());

  return (
    <motion.div className={cn("absolute z-0 opacity-70 will-change-transform sm:z-20 sm:opacity-100", item.className)} style={{ x: px, y: py }}>
      <motion.div
        drag
        dragConstraints={constraints}
        dragElastic={0.18}
        dragTransition={{ bounceStiffness: 260, bounceDamping: 18, power: 0.25 }}
        whileHover={{ scale: 1.07 }}
        whileDrag={{ scale: 1.14, rotate: item.rotate + 10, zIndex: 60 }}
        initial={reduce ? false : { opacity: 0, scale: 0.3, rotate: item.rotate - 40 }}
        animate={{ opacity: 1, scale: 1, rotate: item.rotate }}
        transition={{ type: "spring", stiffness: 110, damping: 13, delay: item.delay }}
        // Màn cảm ứng: vuốt dọc vẫn cuộn trang, vuốt ngang để hất đồ chơi (ghi đè touch-action: none mà Motion gắn inline)
        className="relative isolate cursor-grab touch-none active:cursor-grabbing pointer-coarse:touch-pan-y!"
        title={`${item.label}: kéo thử đi!`}
      >
        {/* quầng sáng tĩnh thay cho drop-shadow (filter trên vật thể chuyển động rất tốn) */}
        <div aria-hidden className="pointer-events-none absolute -inset-[18%] -z-10 rounded-full bg-[radial-gradient(closest-side,rgba(79,123,255,0.28),transparent)]" />
        {/* nhấp nhô bằng CSS (compositor), không chiếm main thread */}
        <div
          className={reduce ? undefined : "bob"}
          style={
            {
              "--bob-y": `${item.float}px`,
              "--bob-dur": `${item.duration}s`,
              "--bob-delay": `${item.delay}s`,
            } as CSSProperties
          }
        >
          <item.Comp className="pointer-events-none h-auto w-full select-none" />
        </div>
      </motion.div>
    </motion.div>
  );
}

/** Nhạc cụ bay lơ lửng: kéo thả được, lệch theo chuột và theo cuộn trang. */
export function FloatingInstruments({ containerRef }: { containerRef: RefObject<HTMLElement | null> }) {
  const reduce = useReducedMotion() ?? false;
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const mx = useSpring(rawX, { stiffness: 50, damping: 18 });
  const my = useSpring(rawY, { stiffness: 50, damping: 18 });
  const { scrollYProgress } = useScroll({ target: containerRef, offset: ["start start", "end start"] });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || reduce) return;
    // dùng kích thước cửa sổ thay vì getBoundingClientRect để không ép trình duyệt tính layout mỗi lần rê chuột
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      rawX.set((e.clientX / window.innerWidth - 0.5) * 2);
      rawY.set((e.clientY / window.innerHeight - 0.5) * 2);
    };
    el.addEventListener("pointermove", onMove);
    return () => el.removeEventListener("pointermove", onMove);
  }, [containerRef, rawX, rawY, reduce]);

  return (
    <div className="pointer-events-none absolute inset-0 [&>*]:pointer-events-auto">
      {ITEMS.map((item) => (
        <FloatingItem key={item.id} item={item} mx={mx} my={my} scrollProgress={scrollYProgress} constraints={containerRef} reduce={reduce} />
      ))}
    </div>
  );
}
